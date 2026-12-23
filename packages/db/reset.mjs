/*
  Borra lo que crearon NUESTRAS migraciones y nada más.

  Deja en pie cualquier tabla ajena (Neon crea `project_config`), así que no
  usa `drop schema public cascade`.

  Esto solo se corre en una rama de desarrollo y solo mientras no haya datos.
*/
import { readFileSync } from 'node:fs';
import pg from 'pg';

const env = readFileSync('.env.local', 'utf8');
const l = env.split('\n').find((x) => x.trim().startsWith('DATABASE_URL='));
const c = new pg.Client({ connectionString: l.slice(l.indexOf('=') + 1).trim() });
await c.connect();

const AJENAS = ['project_config'];

const { rows: conDatos } = await c.query(`
  select count(*)::int as n from (
    select 1 from usuarios union all select 1 from obras union all
    select 1 from movimientos union all select 1 from tareas union all
    select 1 from materiales
  ) t;
`);
if (conDatos[0].n > 0) {
  console.error(`HAY ${conDatos[0].n} FILAS DE DATOS. No borro nada.`);
  await c.end();
  process.exit(1);
}

const { rows: tablas } = await c.query(`
  select tablename from pg_tables where schemaname = 'public';
`);
const aBorrar = tablas.map((t) => t.tablename).filter((t) => !AJENAS.includes(t));

const { rows: vistas } = await c.query(`
  select viewname from pg_views where schemaname = 'public';
`);
const { rows: tipos } = await c.query(`
  select t.typname from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
   where n.nspname = 'public' and t.typtype = 'e';
`);
const { rows: funciones } = await c.query(`
  select p.proname, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     -- Lo que instala una extensión (citext, pgcrypto) no es nuestro.
     and not exists (
       select 1 from pg_depend d
        where d.objid = p.oid and d.deptype = 'e'
     );
`);

await c.query('begin');
for (const v of vistas) await c.query(`drop view if exists ${v.viewname} cascade`);
for (const t of aBorrar) await c.query(`drop table if exists ${t} cascade`);
for (const f of funciones) {
  await c.query(`drop function if exists ${f.proname}(${f.args}) cascade`);
}
for (const t of tipos) await c.query(`drop type if exists ${t.typname} cascade`);
await c.query('commit');

console.log(`Borradas ${aBorrar.length} tablas, ${vistas.length} vistas, ` +
            `${funciones.length} funciones, ${tipos.length} tipos.`);
console.log(`Intactas: ${AJENAS.join(', ')}`);
await c.end();
