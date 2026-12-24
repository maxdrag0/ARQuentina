/*
  Soporte administra la obra que abrió, y solo esa, y solo por una hora.

  Esto no se puede revisar leyendo: el permiso está adentro de una función de
  Postgres (`es_admin_efectivo`) que decide, en el mismo `where` de cada
  insert, si la escritura entra o se descarta en silencio. La única forma de
  saber qué hace es preguntárselo a Postgres.

  Lo que más importa de acá abajo son los casos que tienen que dar NO: una
  apertura de otra obra, una de hace dos horas, y nada en absoluto.
*/
import { readFileSync } from 'node:fs';
import pg from 'pg';
const env = readFileSync('../../apps/web/.env.local', 'utf8');
const l = env.split('\n').find((x) => x.trim().startsWith('DATABASE_URL='));
process.env.DATABASE_URL = l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '');

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();

let ok = 0;
let mal = 0;
const probar = (que, bien) => {
  if (bien) { ok++; console.log(`  ok  ${que}`); }
  else { mal++; console.log(`  MAL ${que}`); }
};

const sufijo = Date.now();
const mailSoporte = `sop.${sufijo}@prueba.local`;
const mailDuenio = `due.${sufijo}@prueba.local`;

/** La misma condición que usa `obraPara` para decidir si devuelve la obra. */
async function entra(obraId, usuarioId) {
  const r = await db.query(
    `select exists (
       select 1 from obras o
       left join obra_miembros m on m.obra_id = o.id and m.usuario_id = $2
        where o.id = $1 and o.archivada_en is null
          and (m.usuario_id is not null or soporte_abrio(o.id, $2::uuid))
     ) as entra`,
    [obraId, usuarioId],
  );
  return r.rows[0].entra;
}

const esAdmin = async (obraId, usuarioId) =>
  (await db.query('select es_admin_efectivo($1::uuid, $2::uuid) as e', [obraId, usuarioId]))
    .rows[0].e;

try {
  /** clerk_id es not null: cada usuario de la app viene de Clerk. */
  const nuevoUsuario = async (nombre, email) =>
    (await db.query(
      `insert into usuarios (clerk_id, nombre, email, plan) values ($1, $2, $3, 'gratis') returning id`,
      [`user_prueba_${email}`, nombre, email],
    )).rows[0].id;

  const soporte = await nuevoUsuario('soporte prueba', mailSoporte);
  const duenio = await nuevoUsuario('dueño prueba', mailDuenio);

  const nueva = async (nombre) => {
    const o = (await db.query(
      `insert into obras (nombre, tipo, direccion, ciudad, pais, moneda_principal, creada_por)
       values ($1, 'refaccion', 'Calle 1', 'Rosario', 'AR', 'ARS', $2) returning id`,
      [nombre, duenio],
    )).rows[0].id;
    await db.query(
      `insert into obra_miembros (obra_id, usuario_id, rol) values ($1, $2, 'admin')`,
      [o, duenio],
    );
    return o;
  };

  const obra = await nueva(`obra A ${sufijo}`);
  const otra = await nueva(`obra B ${sufijo}`);

  console.log('\nSin haber abierto nada');
  probar('soporte no entra a la obra', (await entra(obra, soporte)) === false);
  probar('soporte no es administrador', (await esAdmin(obra, soporte)) === false);

  const abrir = (obraId, hace) =>
    db.query(
      `insert into soporte_acciones (actor_email, accion, objeto_tipo, objeto_id, motivo, creada_en)
       values ($1, 'abrir_obra', 'obra', $2, 'prueba automática', now() - ($3 || ' minutes')::interval)`,
      [mailSoporte, obraId, String(hace)],
    );

  console.log('\nCon el motivo escrito recién');
  await abrir(obra, 0);
  probar('ahora entra', (await entra(obra, soporte)) === true);
  probar('ahora es administrador', (await esAdmin(obra, soporte)) === true);
  probar('la otra obra sigue cerrada', (await entra(otra, soporte)) === false);
  probar('y no es administrador de la otra', (await esAdmin(otra, soporte)) === false);

  console.log('\nLa apertura dura una hora');
  await db.query(`delete from soporte_acciones where actor_email = $1`, [mailSoporte]);
  await abrir(obra, 61);
  probar('con 61 minutos ya no entra', (await entra(obra, soporte)) === false);
  probar('con 61 minutos ya no escribe', (await esAdmin(obra, soporte)) === false);
  await db.query(`delete from soporte_acciones where actor_email = $1`, [mailSoporte]);
  await abrir(obra, 59);
  probar('con 59 minutos todavía entra', (await entra(obra, soporte)) === true);

  console.log('\nLo que no tiene que haber cambiado');
  probar('el dueño sigue entrando', (await entra(obra, duenio)) === true);
  probar('el dueño sigue siendo administrador', (await esAdmin(obra, duenio)) === true);
  const ajeno = await nuevoUsuario('ajeno', `aje.${sufijo}@prueba.local`);
  probar('un desconocido no entra', (await entra(obra, ajeno)) === false);

  /*
    El límite del plan gratis cuenta `obra_miembros` a mano y no pasa por
    `es_admin_efectivo`. Si algún día pasara, soporte gastaría lugares de su
    propio plan cada vez que abre la obra de un cliente.
  */
  const administradas = Number(
    (await db.query('select obras_administradas($1::uuid) as n', [soporte])).rows[0].n,
  );
  probar('abrir obras no le gasta lugares del plan a soporte', administradas === 0);

  // Limpieza: lo que entró acá no tiene por qué quedar.
  await db.query(`delete from soporte_acciones where actor_email = $1`, [mailSoporte]);
  await db.query(`delete from obra_miembros where obra_id = any($1::uuid[])`, [[obra, otra]]);
  await db.query(`delete from obras where id = any($1::uuid[])`, [[obra, otra]]);
  await db.query(`delete from usuarios where id = any($1::uuid[])`, [[soporte, duenio, ajeno]]);

  console.log(`\n${ok} de ${ok + mal}`);
} finally {
  await db.end();
}

process.exit(mal === 0 ? 0 : 1);
