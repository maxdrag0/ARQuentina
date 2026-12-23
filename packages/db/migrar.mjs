/*
  Aplica las migraciones en orden y anota cuáles ya corrieron.

  Sin dependencias raras y sin ORM: lee los .sql de migraciones/, los corre
  dentro de una transacción cada uno, y guarda el nombre en una tabla.

  Una migración aplicada NO se vuelve a correr ni se edita: lo que cambia va en
  una migración nueva.
*/

import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const aca = dirname(fileURLToPath(import.meta.url));
const CARPETA = join(aca, 'migraciones');

function cadenaDeConexion() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  try {
    const env = readFileSync(join(aca, '.env.local'), 'utf8');
    const linea = env.split('\n').find((l) => l.trim().startsWith('DATABASE_URL='));
    if (linea) return linea.slice(linea.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '');
  } catch {
    /* no existe, se avisa abajo */
  }
  console.error(
    'Falta la cadena de conexión.\n\n' +
      '  1. Copiá packages/db/.env.local.example a packages/db/.env.local\n' +
      '  2. Pegá ahí la cadena que te da la consola de Neon\n\n' +
      '.env.local no se sube al repo.',
  );
  process.exit(1);
}

const cliente = new pg.Client({ connectionString: cadenaDeConexion() });
await cliente.connect();

await cliente.query(`
  create table if not exists migraciones_aplicadas (
    nombre      text primary key,
    aplicada_en timestamptz not null default now()
  );
`);

const { rows } = await cliente.query('select nombre from migraciones_aplicadas');
const yaEstan = new Set(rows.map((r) => r.nombre));

const archivos = readdirSync(CARPETA)
  .filter((f) => f.endsWith('.sql'))
  .sort();

let corridas = 0;
for (const archivo of archivos) {
  if (yaEstan.has(archivo)) {
    console.log(`  ·  ${archivo}  (ya estaba)`);
    continue;
  }
  const sql = readFileSync(join(CARPETA, archivo), 'utf8');
  try {
    await cliente.query('begin');
    await cliente.query(sql);
    await cliente.query('insert into migraciones_aplicadas (nombre) values ($1)', [archivo]);
    await cliente.query('commit');
    console.log(`  ✓  ${archivo}`);
    corridas++;
  } catch (e) {
    await cliente.query('rollback');
    console.error(`\n  ✗  ${archivo}\n`);
    console.error(`     ${e.message}`);
    if (e.position) {
      // Mostrar la línea exacta: un error de SQL sin contexto no sirve de nada.
      const hasta = sql.slice(0, Number(e.position));
      const linea = hasta.split('\n').length;
      console.error(`     línea ${linea}: ${sql.split('\n')[linea - 1]?.trim()}`);
    }
    await cliente.end();
    process.exit(1);
  }
}

console.log(corridas === 0 ? '\nNada que aplicar.' : `\n${corridas} migración(es) aplicada(s).`);
await cliente.end();
