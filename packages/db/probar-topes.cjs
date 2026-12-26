/*
  ¿Los topes de la migración 011 frenan de verdad?

  Se intenta escribir uno más que el tope en cada columna que escribe la gente
  —tiene que rebotar— y después justo el tope, que tiene que entrar: un tope
  que rompe el uso normal es peor que no tenerlo. Todo adentro de una
  transacción que se deshace, así que no queda nada.
*/
const fs = require('fs');
const { Client } = require('pg');
const url = /^DATABASE_URL=(.*)$/m.exec(fs.readFileSync('../../apps/web/.env.local', 'utf8'))[1]
  .trim().replace(/^["']|["']$/g, '');

const casos = [
  ['tareas.descripcion', 500, (n) =>
    `insert into tareas (obra_id, descripcion, orden, creada_por) values ($1, repeat('a', ${n}), 9991, $2)`],
  ['materiales.descripcion', 500, (n) =>
    `insert into materiales (obra_id, descripcion, orden, creado_por) values ($1, repeat('a', ${n}), 9991, $2)`],
  ['obras.nombre', 120, (n) => `update obras set nombre = repeat('a', ${n}) where id = $1 and $2::uuid is not null`],
  ['obras.direccion', 200, (n) => `update obras set direccion = repeat('a', ${n}) where id = $1 and $2::uuid is not null`],
  ['obras.ciudad', 80, (n) => `update obras set ciudad = repeat('a', ${n}) where id = $1 and $2::uuid is not null`],
  ['movimientos.concepto', 300, (n) =>
    `insert into movimientos (obra_id, tipo, fecha, concepto, creado_por) values ($1, 'egreso', current_date, repeat('a', ${n}), $2)`],
  ['movimientos.comprobante', 60, (n) =>
    `insert into movimientos (obra_id, tipo, fecha, concepto, comprobante, creado_por) values ($1, 'egreso', current_date, 'prueba', repeat('a', ${n}), $2)`],
  ['rubros.nombre', 80, (n) => `insert into rubros (obra_id, nombre, orden) values ($1, repeat('a', ${n}), 9991) returning $2::uuid`],
  ['invitaciones.email', 254, (n) =>
    `insert into invitaciones (obra_id, email, rol, token, invitado_por, vence_en) values ($1, repeat('a', ${n}), 'miembro', md5(random()::text), $2, now() + interval '7 days')`],
  ['soporte_acciones.motivo', 500, (n) =>
    `insert into soporte_acciones (actor_email, accion, objeto_tipo, objeto_id, motivo) values ('x@y.z', 'abrir_obra', 'obra', $1, repeat('a', ${n})) returning $2`],
];

(async () => {
  const c = new Client({ connectionString: url });
  await c.connect();
  const obra = (await c.query('select id from obras limit 1')).rows[0]?.id;
  const quien = (await c.query('select id from usuarios limit 1')).rows[0]?.id;
  if (!obra || !quien) { console.log('faltan datos para probar'); await c.end(); return; }

  let ok = 0, total = 0;
  const intentar = async (sql) => {
    await c.query('begin');
    let error = null;
    try { await c.query(sql, [obra, quien]); } catch (e) { error = e; }
    await c.query('rollback');
    return error;
  };

  for (const [nombre, tope, armar] of casos) {
    total += 2;
    const demas = await intentar(armar(tope + 1));
    if (demas && /violates check constraint/.test(demas.message)) {
      console.log(` ok   ${nombre.padEnd(26)} rechaza ${tope + 1}`); ok++;
    } else if (demas) {
      console.log(` ???  ${nombre.padEnd(26)} falló por otra cosa: ${demas.message.slice(0, 60)}`);
    } else {
      console.log(` MAL  ${nombre.padEnd(26)} aceptó ${tope + 1}`);
    }

    const justo = await intentar(armar(tope));
    if (!justo) { console.log(` ok   ${nombre.padEnd(26)} acepta ${tope}`); ok++; }
    else console.log(` MAL  ${nombre.padEnd(26)} rechazó ${tope}: ${justo.message.slice(0, 70)}`);
  }

  console.log(`\n${ok} de ${total}`);
  await c.end();
  process.exitCode = ok === total ? 0 : 1;
})();
