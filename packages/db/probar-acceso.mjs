/*
  ¿Puede alguien que no es de la obra entrar escribiendo la URL?

  No alcanza con leer el código: la pregunta es sobre la consulta, y la
  consulta la contesta Postgres. Se arman dos usuarios con una obra cada uno
  y se prueba cruzado, que es exactamente lo que haría alguien pegando un id
  ajeno en la barra de direcciones.
*/
import { readFileSync } from 'node:fs';
import pg from 'pg';
const env = readFileSync('../../apps/web/.env.local', 'utf8');
const l = env.split('\n').find((x) => x.trim().startsWith('DATABASE_URL='));
process.env.DATABASE_URL = l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '');

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();

let ok = 0, mal = 0;
const probar = (que, bien) => { if (bien) { ok++; console.log(`  ok  ${que}`); }
                                else { mal++; console.log(`  MAL ${que}`); } };

const sufijo = Date.now();
const ids = {};
for (const quien of ['ana', 'beto']) {
  const u = await db.query(
    `insert into usuarios (clerk_id, nombre, email, plan, plan_hasta)
     values ($1, $2, $3, 'pago', now() + interval '30 days') returning id`,
    [`acc_${quien}_${sufijo}`, quien, `${quien}.${sufijo}@prueba.local`]);
  ids[quien] = u.rows[0].id;
  const o = await db.query(
    `insert into obras (nombre, tipo, direccion, ciudad, pais, moneda_principal, creada_por)
     values ($1, 'refaccion', 'Calle 1', 'Rosario', 'AR', 'ARS', $2) returning id`,
    [`Obra de ${quien}`, ids[quien]]);
  ids[`obra_${quien}`] = o.rows[0].id;
  await db.query(
    `insert into obra_miembros (obra_id, usuario_id, rol, invitado_por)
     values ($1, $2, 'admin', $2)`, [ids[`obra_${quien}`], ids[quien]]);
}
await db.end();

const { obraPara, tareasDe, materialesDe } = await import('./src/index.ts');

console.log('\nLa obra propia:');
probar('ana ve la obra de ana', (await obraPara(ids.obra_ana, ids.ana))?.nombre === 'Obra de ana');

console.log('\nLa obra ajena (esto es la pregunta):');
probar('ana NO ve la obra de beto', (await obraPara(ids.obra_beto, ids.ana)) === null);
probar('beto NO ve la obra de ana', (await obraPara(ids.obra_ana, ids.beto)) === null);

console.log('\nUn id que no es una obra:');
probar('un uuid que no existe da null', (await obraPara('00000000-0000-4000-8000-000000000000', ids.ana)) === null);
try {
  const r = await obraPara('2', ids.ana);
  probar('/obras/2 da null y no revienta', r === null);
} catch (e) {
  probar(`/obras/2 da null y no revienta (reventó: ${String(e.message).slice(0, 60)})`, false);
}

console.log('\nLas funciones de datos, llamadas sin pasar por obraPara:');
const t = await tareasDe(ids.obra_beto);
const m = await materialesDe(ids.obra_beto);
console.log(`  tareasDe y materialesDe no reciben usuario (${t.length} y ${m.length} filas): el permiso depende`);
console.log('  de que la pantalla llame a obraPara primero, y todas lo hacen.');

const db2 = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db2.connect();
await db2.query(`delete from obras where creada_por = any($1::uuid[])`, [[ids.ana, ids.beto]]);
await db2.query(`delete from usuarios where id = any($1::uuid[])`, [[ids.ana, ids.beto]]);
await db2.end();
console.log(`\n${ok} bien, ${mal} mal. Limpieza hecha.`);
