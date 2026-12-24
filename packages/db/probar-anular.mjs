/*
  Anular movimientos, contra la base de verdad.

  Lo que hay que probar acá no es que el update corra: es que **la plata
  vuelva**. Esa es la promesa de la pantalla —"anulándolo se revierte lo que
  hizo"— y no la cumple el código, la cumple la vista `saldos_obra`, que deja
  afuera lo anulado. Si alguien algún día le saca ese `where`, los saldos
  empiezan a contar plata que se dio de baja y nada avisa. Por eso cada prueba
  mira el saldo, no la columna.

  Lo segundo es el permiso: anular es la operación más destructiva que tiene la
  app. Vive adentro del `where` con `es_admin_efectivo`, así que un miembro que
  arme el pedido a mano tiene que irse con las manos vacías, y un id de OTRA
  obra pasado junto al obraId propio no tiene que tocar nada.

  Se lee con `pg` directo y no con la capa que se prueba. Todo lo que se crea
  se borra al final, por id y nunca por patrón: la base tiene datos del dueño.
*/

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const aca = dirname(fileURLToPath(import.meta.url));

function cadenaDeConexion() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  for (const ruta of [join(aca, '..', '..', 'apps', 'web', '.env.local'), join(aca, '.env.local')]) {
    try {
      const env = readFileSync(ruta, 'utf8');
      const l = env.split('\n').find((x) => x.trim().startsWith('DATABASE_URL='));
      if (l) return l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '');
    } catch { /* se prueba el siguiente */ }
  }
  console.error('Falta la cadena de conexión. Ver apps/web/.env.local');
  process.exit(1);
}

process.env.DATABASE_URL = cadenaDeConexion();

const MOV = await import('./src/movimientos.ts');

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();

let pasaron = 0;
const fallaron = [];

async function prueba(nombre, fn) {
  let r;
  try {
    r = await fn();
  } catch (e) {
    r = `reventó: ${e.name}: ${e.message}`;
  }
  if (r === true || r === undefined) {
    pasaron++;
    console.log(`  ✓  ${nombre}`);
  } else {
    fallaron.push(`${nombre}\n       ${r}`);
    console.log(`  ✗  ${nombre}`);
  }
}

const unaFila = async (t, p = []) => (await db.query(t, p)).rows[0] ?? null;

/** El saldo que ve la pantalla, que es lo único que importa de todo esto. */
async function saldo(obraId, moneda = 'ARS') {
  const f = await unaFila(
    'select saldo::text from saldos_obra where obra_id = $1 and moneda = $2',
    [obraId, moneda],
  );
  return f ? Number(f.saldo) : 0;
}

const id = (n) => `aaaa0000-0000-4000-8000-00000000anu${n}`.replace('anu', 'a01');
const ADMIN = id(1), MIEMBRO = id(2), OBRA_A = id(3), OBRA_B = id(4);
const MIOS = [ADMIN, MIEMBRO];
const OBRAS = [OBRA_A, OBRA_B];

async function limpiar() {
  await db.query('delete from obras where id = any($1::uuid[])', [OBRAS]);
  await db.query('delete from usuarios where id = any($1::uuid[])', [MIOS]);
}

/*
  Carga un movimiento con la MISMA función que usa la app.

  Escribirlo a mano con dos inserts sueltos no se puede: la base tiene un
  trigger diferido que exige que un movimiento tenga sus patas al cerrar la
  transacción, y cada insert suelto cierra la suya. Eso es exactamente lo que
  queremos que la base haga, así que se usa `crearMovimiento`, que las manda
  juntas.
*/
async function cargar(obraId, concepto, monto, moneda = 'ARS') {
  return MOV.crearMovimiento({
    obraId,
    tipo: monto < 0 ? 'egreso' : 'ingreso',
    fecha: new Date().toISOString().slice(0, 10),
    concepto,
    rubroId: null,
    cotizacion: null,
    comprobante: null,
    patas: [{ moneda, monto: monto.toFixed(2) }],
    creadoPor: ADMIN,
  });
}

try {
  await limpiar();
  await db.query(
    `insert into usuarios (id, clerk_id, nombre, email, plan, plan_hasta) values
       ($1, 'ck_anular_admin', 'Admin (prueba)', 'admin.anu@arquentina.test', 'pago', now() + interval '30 days'),
       ($2, 'ck_anular_miemb', 'Miembro (prueba)', 'miemb.anu@arquentina.test', 'pago', now() + interval '30 days')`,
    MIOS,
  );
  await db.query(
    `insert into obras (id, nombre, tipo, direccion, ciudad, pais,
                        moneda_principal, moneda_secundaria, creada_por) values
       ($1, 'PRUEBA ANULAR A (borrar)', 'refaccion', 'Prueba 1', 'Rosario', 'AR', 'ARS', 'USD', $3),
       ($2, 'PRUEBA ANULAR B (borrar)', 'refaccion', 'Prueba 2', 'Rosario', 'AR', 'ARS', 'USD', $3)`,
    [OBRA_A, OBRA_B, ADMIN],
  );
  await db.query(
    `insert into obra_miembros (obra_id, usuario_id, rol) values
       ($1, $3, 'admin'), ($1, $4, 'miembro'), ($2, $3, 'admin')`,
    [OBRA_A, OBRA_B, ADMIN, MIEMBRO],
  );

  console.log('\nLa plata vuelve\n');

  await prueba('anular un egreso devuelve exactamente lo que había sacado', async () => {
    await cargar(OBRA_A, 'Presupuesto', 1_000_000);
    const egreso = await cargar(OBRA_A, 'Hormigón', -250_000);

    const conElEgreso = await saldo(OBRA_A);
    if (conElEgreso !== 750_000) return `el saldo con el egreso era ${conElEgreso}, no 750000`;

    const ok = await MOV.anularMovimiento(egreso, OBRA_A, ADMIN, 'Cargado por error');
    if (!ok) return 'devolvió false';

    const despues = await saldo(OBRA_A);
    return despues === 1_000_000 ? true : `el saldo quedó en ${despues}, no en 1000000`;
  });

  await prueba('anular varios devuelve la suma de todos', async () => {
    const a = await cargar(OBRA_A, 'Arena', -30_000);
    const b = await cargar(OBRA_A, 'Cal', -20_000);
    const c = await cargar(OBRA_A, 'Flete', -10_000);

    const antes = await saldo(OBRA_A);
    if (antes !== 940_000) return `el saldo antes era ${antes}, no 940000`;

    const anulados = await MOV.anularMovimientos([a, b, c], OBRA_A, ADMIN, 'Duplicado');
    if (anulados.length !== 3) return `anuló ${anulados.length} de 3`;

    const despues = await saldo(OBRA_A);
    return despues === 1_000_000 ? true : `el saldo quedó en ${despues}, no en 1000000`;
  });

  await prueba('anular no toca la moneda que no era', async () => {
    /*
      Las patas son por moneda. Anular un egreso en pesos no puede mover el
      saldo en dólares: si lo hiciera, el libro de la otra moneda se ensucia
      sin que nadie lo mire.
    */
    const enDolares = await cargar(OBRA_A, 'Seña en dólares', 5_000, 'USD');
    const enPesos = await cargar(OBRA_A, 'Pintura', -40_000);

    await MOV.anularMovimiento(enPesos, OBRA_A, ADMIN, 'Se canceló');

    const usd = await saldo(OBRA_A, 'USD');
    if (usd !== 5_000) return `los dólares quedaron en ${usd}, no en 5000`;

    await MOV.anularMovimiento(enDolares, OBRA_A, ADMIN, 'Limpieza');
    const usdDespues = await saldo(OBRA_A, 'USD');
    return usdDespues === 0 ? true : `los dólares quedaron en ${usdDespues}, no en 0`;
  });

  console.log('\nQuién puede\n');

  await prueba('un miembro no anula, aunque arme el pedido a mano', async () => {
    const m = await cargar(OBRA_A, 'Algo del miembro', -15_000);
    const antes = await saldo(OBRA_A);

    const ok = await MOV.anularMovimiento(m, OBRA_A, MIEMBRO, 'Yo quiero');
    if (ok) return 'LO DEJÓ ANULAR: un miembro puede borrar plata';

    const despues = await saldo(OBRA_A);
    if (despues !== antes) return `el saldo se movió de ${antes} a ${despues}`;

    await MOV.anularMovimiento(m, OBRA_A, ADMIN, 'Limpieza');
    return true;
  });

  await prueba('un movimiento de OTRA obra no se toca con el obraId propio', async () => {
    /*
      El cruce de siempre: el id ajeno viaja en el pedido junto con el obraId
      donde sí soy admin. Sin el `and obra_id =` del where, esto anula plata de
      una obra donde nadie me invitó.
    */
    const ajeno = await cargar(OBRA_B, 'Plata de la obra B', -70_000);
    const antes = await saldo(OBRA_B);

    const ok = await MOV.anularMovimiento(ajeno, OBRA_A, ADMIN, 'A ver si entra');
    if (ok) return 'ANULÓ UN MOVIMIENTO DE OTRA OBRA';

    const despues = await saldo(OBRA_B);
    return despues === antes ? true : `el saldo de la otra obra se movió a ${despues}`;
  });

  await prueba('en lote, el ajeno se cae y los propios entran', async () => {
    const propio = await cargar(OBRA_A, 'Propio', -11_000);
    const ajeno = await cargar(OBRA_B, 'Ajeno', -22_000);
    const antesB = await saldo(OBRA_B);

    const anulados = await MOV.anularMovimientos([propio, ajeno], OBRA_A, ADMIN, 'Mezcla');
    if (anulados.length !== 1) return `anuló ${anulados.length}, esperaba 1`;
    if (anulados[0] !== propio) return 'anuló el que no era';

    const despuesB = await saldo(OBRA_B);
    return despuesB === antesB ? true : `la obra B se movió de ${antesB} a ${despuesB}`;
  });

  console.log('\nLo que no tiene que romperse\n');

  await prueba('anular dos veces no pisa el motivo ni la fecha de la primera', async () => {
    const m = await cargar(OBRA_A, 'Para anular dos veces', -5_000);
    await MOV.anularMovimiento(m, OBRA_A, ADMIN, 'El motivo bueno');
    const primera = await unaFila(
      'select motivo_anulado, anulado_en from movimientos where id = $1', [m],
    );

    const otra = await MOV.anularMovimiento(m, OBRA_A, ADMIN, 'El motivo malo');
    if (otra) return 'dijo que anuló algo que ya estaba anulado';

    const ahora = await unaFila(
      'select motivo_anulado, anulado_en from movimientos where id = $1', [m],
    );
    if (ahora.motivo_anulado !== 'El motivo bueno') return `el motivo quedó "${ahora.motivo_anulado}"`;
    return ahora.anulado_en.getTime() === primera.anulado_en.getTime()
      ? true
      : 'la fecha de anulación cambió';
  });

  await prueba('un id que no es uuid devuelve vacío en vez de reventar', async () => {
    /*
      Postgres no compara un uuid con cualquier texto: levanta un error de
      sintaxis que sube como pantalla rota. Esto ya pasó antes en otra función.
    */
    const uno = await MOV.anularMovimiento('no-es-uuid', OBRA_A, ADMIN, 'x');
    if (uno !== false) return `anularMovimiento devolvió ${uno}`;

    const varios = await MOV.anularMovimientos(['no-es-uuid', '../../etc'], OBRA_A, ADMIN, 'x');
    return varios.length === 0 ? true : `anularMovimientos devolvió ${JSON.stringify(varios)}`;
  });

  await prueba('una lista con basura adentro anula igual los buenos', async () => {
    const bueno = await cargar(OBRA_A, 'Bueno', -3_000);
    const anulados = await MOV.anularMovimientos(
      ['no-es-uuid', bueno, ''], OBRA_A, ADMIN, 'Con basura',
    );
    return anulados.length === 1 && anulados[0] === bueno
      ? true
      : `devolvió ${JSON.stringify(anulados)}`;
  });

  await prueba('el mismo id repetido se anula una sola vez', async () => {
    const m = await cargar(OBRA_A, 'Repetido', -7_000);
    const anulados = await MOV.anularMovimientos([m, m, m], OBRA_A, ADMIN, 'Repetido');
    return anulados.length === 1 ? true : `devolvió ${anulados.length} filas`;
  });

  await prueba('el saldo final es el que debería ser después de todo esto', async () => {
    /*
      El cierre: cargamos y anulamos un montón. Si alguna anulación hubiera
      dejado plata colgada, acá se ve.
    */
    const ars = await saldo(OBRA_A);
    const usd = await saldo(OBRA_A, 'USD');
    return ars === 1_000_000 && usd === 0
      ? true
      : `quedó en ${ars} ARS y ${usd} USD, esperaba 1000000 y 0`;
  });
} finally {
  try {
    await limpiar();
    const q = await unaFila(
      `select (select count(*) from obras where id = any($1::uuid[]))
            + (select count(*) from usuarios where id = any($2::uuid[])) as n`,
      [OBRAS, MIOS],
    );
    console.log(`\nLimpieza: ${Number(q.n) === 0 ? 'no quedó nada' : `QUEDARON ${q.n} filas`}`);
  } catch (e) {
    console.log(`\nLIMPIEZA FALLIDA — hay que borrar a mano: ${e.message}`);
  }
  await db.end();
}

console.log(`\n${'─'.repeat(50)}`);
if (fallaron.length === 0) console.log(`\n  ${pasaron} comprobaciones, todas bien.\n`);
else {
  console.log(`\n  ${pasaron} bien, ${fallaron.length} mal:\n`);
  for (const f of fallaron) console.log(`     ${f}\n`);
}
process.exit(fallaron.length === 0 ? 0 : 1);
