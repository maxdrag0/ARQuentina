/*
  El guardado del teléfono, contra la base de verdad.

  Lo que no se puede probar con vitest: que la columna acepte lo que core
  produce, que el único de verdad frene un número repetido, y que cambiar el
  número vuelva a dejarlo sin verificar. Las tres viven en Postgres.

  Corre sobre usuarios de prueba que se borran al final. Nunca sobre la cuenta
  del dueño.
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

const U = await import('./src/usuarios.ts');
const { leerTelefono } = await import('../core/src/telefono.ts');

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

const UNO = 'aaaa0000-0000-4000-8000-0000000000t1'.replace('t', 'f');
const DOS = 'aaaa0000-0000-4000-8000-0000000000t2'.replace('t', 'f');
const LOS_MIOS = [UNO, DOS];

const limpiar = () => db.query('delete from usuarios where id = any($1::uuid[])', [LOS_MIOS]);

try {
  await limpiar();
  await db.query(
    `insert into usuarios (id, clerk_id, nombre, email, plan, plan_hasta) values
       ($1, 'ck_prueba_tel_uno', 'Uno (prueba)', 'uno.tel@arquentina.test', 'pago', now() + interval '30 days'),
       ($2, 'ck_prueba_tel_dos', 'Dos (prueba)', 'dos.tel@arquentina.test', 'pago', now() + interval '30 days')`,
    LOS_MIOS,
  );

  console.log('\nGuardar el teléfono\n');

  await prueba('la columna acepta lo que produce core', async () => {
    const leido = leerTelefono('0341 15 612-3456', 'AR');
    if (!leido.ok) return `core no lo leyó: ${leido.texto}`;
    const pudo = await U.guardarTelefono(UNO, leido.e164);
    if (!pudo) return 'devolvió false';
    const f = await unaFila('select telefono, telefono_ok from usuarios where id = $1', [UNO]);
    return f.telefono === '+5493416123456' && f.telefono_ok === false
      ? true
      : `quedó ${JSON.stringify(f)}`;
  });

  await prueba('cambiarlo lo deja SIN verificar otra vez', async () => {
    /*
      El agujero que esto cierra: verificar un número propio y después
      cambiarlo por el de otro conservando el sello. El bot le creería al
      número nuevo sin que nadie lo haya probado.
    */
    await db.query(
      `update usuarios set telefono_ok = true, telefono_ok_en = now() where id = $1`,
      [UNO],
    );
    await U.guardarTelefono(UNO, '+5491145678901');
    const f = await unaFila(
      'select telefono, telefono_ok, telefono_ok_en from usuarios where id = $1',
      [UNO],
    );
    if (f.telefono !== '+5491145678901') return `no lo cambió: ${f.telefono}`;
    if (f.telefono_ok !== false) return 'quedó verificado';
    return f.telefono_ok_en === null ? true : 'quedó la fecha de verificación';
  });

  await prueba('el mismo número en otra cuenta no entra', async () => {
    try {
      await U.guardarTelefono(DOS, '+5491145678901');
      return 'lo guardó dos veces: un teléfono dejó de ser una persona';
    } catch (e) {
      if (e.name !== 'TelefonoDeOtro') return `levantó ${e.name}: ${e.message}`;
      const f = await unaFila('select telefono from usuarios where id = $1', [DOS]);
      return f.telefono === null ? true : `el segundo quedó con ${f.telefono}`;
    }
  });

  await prueba('un id mal formado devuelve false, no revienta', async () => {
    const pudo = await U.guardarTelefono('no-es-uuid', '+5491199999999');
    return pudo === false ? true : `devolvió ${pudo}`;
  });

  await prueba('un usuario borrado no puede cargar teléfono', async () => {
    await db.query('update usuarios set borrado_en = now() where id = $1', [DOS]);
    const pudo = await U.guardarTelefono(DOS, '+5493415555555');
    await db.query('update usuarios set borrado_en = null where id = $1', [DOS]);
    return pudo === false ? true : 'lo dejó cargar';
  });
} finally {
  try {
    await limpiar();
    const q = await unaFila('select count(*)::int as n from usuarios where id = any($1::uuid[])', [LOS_MIOS]);
    console.log(`\nLimpieza: ${q.n === 0 ? 'no quedó nada' : `QUEDARON ${q.n} filas`}`);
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
