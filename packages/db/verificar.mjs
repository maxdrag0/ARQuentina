/*
  Prueba que la base rechaza lo que decimos que rechaza.

  Cada invariante del esquema está escrito como restricción o trigger, y hasta
  que no se ejecuta contra un Postgres de verdad es una afirmación en un
  comentario. Esto la convierte en una prueba.

  Cada caso corre en su propia transacción y se deshace: no deja nada.

  Los triggers diferidos se fuerzan con `set constraints all immediate`, porque
  si no saltarían recién al commit y acá no hay commit.
*/

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const aca = dirname(fileURLToPath(import.meta.url));

function cadenaDeConexion() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  try {
    const env = readFileSync(join(aca, '.env.local'), 'utf8');
    const linea = env.split('\n').find((l) => l.trim().startsWith('DATABASE_URL='));
    if (linea) return linea.slice(linea.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '');
  } catch {
    /* se avisa abajo */
  }
  console.error('Falta la cadena de conexión. Ver packages/db/.env.local.example');
  process.exit(1);
}

const cliente = new pg.Client({ connectionString: cadenaDeConexion() });
await cliente.connect();

let pasaron = 0;
const fallaron = [];

/** Prepara una obra con dos monedas y un usuario, y corre el caso adentro. */
async function conUnaObra(sql) {
  return `
    insert into usuarios (id, clerk_id, nombre, email, telefono, plan, plan_hasta)
      values ('11111111-1111-1111-1111-111111111111', 'ck_test', 'Test',
              'test@arquentina.test', '+5493415550000', 'pago', now() + interval '30 days');
    insert into obras (id, nombre, tipo, direccion, ciudad, pais,
                       moneda_principal, moneda_secundaria, creada_por)
      values ('22222222-2222-2222-2222-222222222222', 'Casa Test', 'refaccion',
              'Mitre 1234', 'Rosario', 'AR', 'ARS', 'USD',
              '11111111-1111-1111-1111-111111111111');
    ${sql}
  `;
}

/** Espera que el SQL reviente. Si pasa, es un agujero en el esquema. */
async function rechaza(nombre, sql, { conObra = true } = {}) {
  const cuerpo = conObra ? await conUnaObra(sql) : sql;
  try {
    await cliente.query('begin');
    await cliente.query(cuerpo);
    await cliente.query('set constraints all immediate');
    await cliente.query('rollback');
    fallaron.push(`${nombre}  ← LA BASE LO ACEPTÓ, y no debería`);
    console.log(`  ✗  ${nombre}`);
  } catch {
    await cliente.query('rollback');
    pasaron++;
    console.log(`  ✓  ${nombre}`);
  }
}

/** Espera que el SQL ande. Opcionalmente chequea un valor. */
async function acepta(nombre, sql, { conObra = true, esperado = null } = {}) {
  const cuerpo = conObra ? await conUnaObra(sql) : sql;
  try {
    await cliente.query('begin');
    const r = await cliente.query(cuerpo);
    await cliente.query('set constraints all immediate');
    if (esperado !== null) {
      /*
        Con varias sentencias en una sola llamada, pg devuelve un arreglo de
        resultados en vez de uno. El select que nos importa es el último.
      */
      const ultimo = Array.isArray(r) ? r[r.length - 1] : r;
      const dio = JSON.stringify(ultimo?.rows ?? []);
      if (dio !== JSON.stringify(esperado)) {
        await cliente.query('rollback');
        fallaron.push(`${nombre}\n       esperaba ${JSON.stringify(esperado)}\n       dio      ${dio}`);
        console.log(`  ✗  ${nombre}`);
        return;
      }
    }
    await cliente.query('rollback');
    pasaron++;
    console.log(`  ✓  ${nombre}`);
  } catch (e) {
    await cliente.query('rollback');
    fallaron.push(`${nombre}  ← la base lo rechazó: ${e.message}`);
    console.log(`  ✗  ${nombre}`);
  }
}

const MOV = `insert into movimientos (id, obra_id, tipo, fecha, concepto, creado_por)
  values ('33333333-3333-3333-3333-333333333333',
          '22222222-2222-2222-2222-222222222222', $TIPO, '2026-12-01', 'Test',
          '11111111-1111-1111-1111-111111111111')`;
const mov = (tipo, extra = '') =>
  MOV.replace('$TIPO', `'${tipo}'`).replace(
    'creado_por)',
    extra ? `creado_por${extra.campos})` : 'creado_por)',
  );
const pata = (moneda, monto) =>
  `insert into movimiento_patas (movimiento_id, moneda, monto)
     values ('33333333-3333-3333-3333-333333333333', '${moneda}', ${monto});`;

console.log('\n── El libro de movimientos ──\n');

await rechaza('un cambio con una sola pata', `
  insert into movimientos (id, obra_id, tipo, fecha, concepto, cotizacion, creado_por)
    values ('33333333-3333-3333-3333-333333333333', '22222222-2222-2222-2222-222222222222',
            'cambio', '2026-12-16', 'Venta', 1245, '11111111-1111-1111-1111-111111111111');
  ${pata('USD', -2000)}
`);

await rechaza('un cambio con las dos patas del mismo signo', `
  insert into movimientos (id, obra_id, tipo, fecha, concepto, cotizacion, creado_por)
    values ('33333333-3333-3333-3333-333333333333', '22222222-2222-2222-2222-222222222222',
            'cambio', '2026-12-16', 'Venta', 1245, '11111111-1111-1111-1111-111111111111');
  ${pata('USD', -2000)}${pata('ARS', -2490000)}
`);

await acepta('un cambio bien armado', `
  insert into movimientos (id, obra_id, tipo, fecha, concepto, cotizacion, creado_por)
    values ('33333333-3333-3333-3333-333333333333', '22222222-2222-2222-2222-222222222222',
            'cambio', '2026-12-16', 'Venta', 1245, '11111111-1111-1111-1111-111111111111');
  ${pata('USD', -2000)}${pata('ARS', 2490000)}
`);

await rechaza('un egreso en positivo', `${mov('egreso')};${pata('ARS', 385400)}`);
await acepta('un egreso en negativo', `${mov('egreso')};${pata('ARS', -385400)}`);
await rechaza('un presupuesto en negativo', `${mov('presupuesto')};${pata('ARS', -18000000)}`);
await rechaza('un egreso con dos patas', `${mov('egreso')};${pata('ARS', -1000)}${pata('USD', -10)}`);
await rechaza('un egreso sin patas', `${mov('egreso')};`);

await rechaza('una pata en una moneda que la obra no lleva',
  `${mov('egreso')};${pata('EUR', -1000)}`);

await rechaza('la misma moneda dos veces en un movimiento',
  `${mov('egreso')};${pata('ARS', -1000)}${pata('ARS', -500)}`);

await rechaza('una pata en cero', `${mov('egreso')};${pata('ARS', 0)}`);

await rechaza('una cotización en un egreso', `
  insert into movimientos (id, obra_id, tipo, fecha, concepto, cotizacion, creado_por)
    values ('33333333-3333-3333-3333-333333333333', '22222222-2222-2222-2222-222222222222',
            'egreso', '2026-12-01', 'Test', 1245, '11111111-1111-1111-1111-111111111111');
  ${pata('ARS', -1000)}
`);

await rechaza('un cambio sin cotización', `
  insert into movimientos (id, obra_id, tipo, fecha, concepto, creado_por)
    values ('33333333-3333-3333-3333-333333333333', '22222222-2222-2222-2222-222222222222',
            'cambio', '2026-12-16', 'Venta', '11111111-1111-1111-1111-111111111111');
  ${pata('USD', -2000)}${pata('ARS', 2490000)}
`);

await rechaza('una anulación a medias (sin motivo)', `
  ${mov('egreso')};${pata('ARS', -1000)}
  update movimientos set anulado_en = now(), anulado_por = '11111111-1111-1111-1111-111111111111'
   where id = '33333333-3333-3333-3333-333333333333';
`);

await rechaza('el mismo movimiento encolado dos veces', `
  insert into movimientos (id, obra_id, tipo, fecha, concepto, id_cliente, creado_por)
    values ('33333333-3333-3333-3333-333333333333', '22222222-2222-2222-2222-222222222222',
            'egreso', '2026-12-01', 'Test', 'tel-abc-1', '11111111-1111-1111-1111-111111111111');
  ${pata('ARS', -1000)}
  insert into movimientos (id, obra_id, tipo, fecha, concepto, id_cliente, creado_por)
    values ('44444444-4444-4444-4444-444444444444', '22222222-2222-2222-2222-222222222222',
            'egreso', '2026-12-01', 'Test', 'tel-abc-1', '11111111-1111-1111-1111-111111111111');
`);

console.log('\n── Los saldos ──\n');

await acepta('los saldos de la Casa Pérez cierran', `
  insert into movimientos (id, obra_id, tipo, fecha, concepto, creado_por) values
    ('a0000000-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'presupuesto', '2026-12-01', 'Inicial', '11111111-1111-1111-1111-111111111111'),
    ('a0000000-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222', 'presupuesto', '2026-12-01', 'Inicial', '11111111-1111-1111-1111-111111111111'),
    ('a0000000-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222222', 'egreso', '2026-12-05', 'Albañilería', '11111111-1111-1111-1111-111111111111'),
    ('a0000000-0000-0000-0000-000000000004', '22222222-2222-2222-2222-222222222222', 'egreso', '2026-12-12', 'Cerámicos', '11111111-1111-1111-1111-111111111111'),
    ('a0000000-0000-0000-0000-000000000006', '22222222-2222-2222-2222-222222222222', 'egreso', '2026-12-17', 'Honorarios', '11111111-1111-1111-1111-111111111111'),
    ('a0000000-0000-0000-0000-000000000007', '22222222-2222-2222-2222-222222222222', 'ingreso', '2026-12-18', 'Aporte', '11111111-1111-1111-1111-111111111111'),
    ('a0000000-0000-0000-0000-000000000008', '22222222-2222-2222-2222-222222222222', 'egreso', '2026-12-19', 'Arena', '11111111-1111-1111-1111-111111111111');
  insert into movimientos (id, obra_id, tipo, fecha, concepto, cotizacion, creado_por) values
    ('a0000000-0000-0000-0000-000000000005', '22222222-2222-2222-2222-222222222222', 'cambio', '2026-12-16', 'Venta USD', 1245, '11111111-1111-1111-1111-111111111111');
  insert into movimiento_patas (movimiento_id, moneda, monto) values
    ('a0000000-0000-0000-0000-000000000001', 'ARS',  18000000),
    ('a0000000-0000-0000-0000-000000000002', 'USD',     12000),
    ('a0000000-0000-0000-0000-000000000003', 'ARS',  -2400000),
    ('a0000000-0000-0000-0000-000000000004', 'ARS',  -1150000),
    ('a0000000-0000-0000-0000-000000000005', 'USD',     -2000),
    ('a0000000-0000-0000-0000-000000000005', 'ARS',   2490000),
    ('a0000000-0000-0000-0000-000000000006', 'ARS',   -900000),
    ('a0000000-0000-0000-0000-000000000007', 'ARS',   3000000),
    ('a0000000-0000-0000-0000-000000000008', 'ARS',   -385400);
  set constraints all immediate;
  select moneda, saldo::text from saldos_obra
   where obra_id = '22222222-2222-2222-2222-222222222222' order by moneda;
`, { esperado: [{ moneda: 'ARS', saldo: '18654600.00' }, { moneda: 'USD', saldo: '10000.00' }] });

await acepta('un movimiento anulado no cuenta en el saldo', `
  ${mov('egreso')};${pata('ARS', -1000)}
  set constraints all immediate;
  update movimientos set anulado_en = now(),
         anulado_por = '11111111-1111-1111-1111-111111111111', motivo_anulado = 'Doble carga'
   where id = '33333333-3333-3333-3333-333333333333';
  select count(*)::int as filas from saldos_obra
   where obra_id = '22222222-2222-2222-2222-222222222222';
`, { esperado: [{ filas: 0 }] });

console.log('\n── Las obras y las monedas ──\n');

await rechaza('una obra con la misma moneda dos veces', `
  insert into usuarios (id, clerk_id, nombre, email, telefono, plan, plan_hasta)
    values ('11111111-1111-1111-1111-111111111111', 'ck', 'T', 't@t.test', '+5493415550000',
            'pago', now() + interval '30 days');
  insert into obras (nombre, tipo, direccion, ciudad, pais, moneda_principal, moneda_secundaria, creada_por)
    values ('X', 'refaccion', 'A 1', 'Rosario', 'AR', 'ARS', 'ARS',
            '11111111-1111-1111-1111-111111111111');
`, { conObra: false });

await rechaza('un teléfono que no es E.164', `
  insert into usuarios (clerk_id, nombre, email, telefono, plan, plan_hasta)
    values ('ck', 'T', 't@t.test', '341555000', 'pago', now() + interval '30 days');
`, { conObra: false });

await rechaza('el mismo teléfono en dos cuentas', `
  insert into usuarios (clerk_id, nombre, email, telefono, plan, plan_hasta) values
    ('ck1', 'A', 'a@t.test', '+5493415550000', 'pago', now() + interval '30 days'),
    ('ck2', 'B', 'b@t.test', '+5493415550000', 'pago', now() + interval '30 days');
`, { conObra: false });

console.log('\n── Los materiales ──\n');

const material = (cantidad, unidad) => `
  insert into materiales (obra_id, descripcion, cantidad, unidad, creado_por)
    values ('22222222-2222-2222-2222-222222222222', 'Test', ${cantidad},
            ${unidad === null ? 'null' : `'${unidad}'`}, '11111111-1111-1111-1111-111111111111');
`;

await rechaza('1,5 bolsas de cemento', material(1.5, 'bolsa'));
await acepta('3 bolsas de cemento', material(3, 'bolsa'));
await acepta('2,5 m³ de hormigón', material(2.5, 'm3'));
await acepta('2,125 m³ de hormigón', material(2.125, 'm3'));
await rechaza('12,755 m² de cerámico (m² llega a dos)', material(12.755, 'm2'));
await acepta('1,25 tn de hierro', material(1.25, 'tn'));
await acepta('arena sin cantidad', material('null', null));

console.log('\n── Las cuentas ──\n');

await rechaza('una cuenta normal con plan pago y sin vencimiento', `
  insert into usuarios (clerk_id, nombre, email, telefono, tipo_cuenta, plan, plan_hasta)
    values ('ck', 'T', 't@t.test', '+5493415550000', 'normal', 'pago', null);
`, { conObra: false });

await acepta('una cuenta de cortesía sin vencimiento', `
  insert into usuarios (clerk_id, nombre, email, telefono, tipo_cuenta, plan, plan_hasta)
    values ('ck', 'T', 't@t.test', '+5493415550000', 'cortesia', 'pago', null);
`, { conObra: false });

await acepta('plan_efectivo: la cortesía nunca vence', `
  insert into usuarios (id, clerk_id, nombre, email, telefono, tipo_cuenta, plan, plan_hasta)
    values ('11111111-1111-1111-1111-111111111111', 'ck', 'T', 't@t.test', '+5493415550000',
            'cortesia', 'pago', null);
  select plan_efectivo('11111111-1111-1111-1111-111111111111',
                       now() + interval '10 years')::text as plan;
`, { conObra: false, esperado: [{ plan: 'pago' }] });

await acepta('plan_efectivo: una prueba vencida cae a gratis', `
  insert into usuarios (id, clerk_id, nombre, email, telefono, plan, plan_hasta)
    values ('11111111-1111-1111-1111-111111111111', 'ck', 'T', 't@t.test', '+5493415550000',
            'pago', now() + interval '30 days');
  select plan_efectivo('11111111-1111-1111-1111-111111111111',
                       now() + interval '31 days')::text as plan;
`, { conObra: false, esperado: [{ plan: 'gratis' }] });

await acepta('cuentas_que_pagan deja afuera la cortesía y la prueba', `
  insert into usuarios (clerk_id, nombre, email, telefono, tipo_cuenta, plan, plan_hasta) values
    ('ck1', 'Cortesia', 'c@t.test', '+5493415550001', 'cortesia', 'pago', null),
    ('ck2', 'Prueba',   'p@t.test', '+5493415550002', 'normal', 'pago', now() + interval '20 days'),
    ('ck3', 'Gratis',   'g@t.test', '+5493415550003', 'normal', 'gratis', null);
  select count(*)::int as cuantas from cuentas_que_pagan;
`, { conObra: false, esperado: [{ cuantas: 0 }] });

console.log('\n── El teléfono se carga después ──\n');

const usuario = (campos) => `
  insert into usuarios (clerk_id, nombre, email, ${campos.cols})
    values ('ck', 'Juan Pérez', 'j@t.test', ${campos.vals});
`;

/* Clerk ya no pide teléfono: una cuenta recién creada no tiene. */
await acepta('una cuenta sin teléfono', usuario({
  cols: 'plan, plan_hasta', vals: "'pago', now() + interval '30 days'",
}), { conObra: false });

/*
  El único sin not null deja pasar todos los nulos que haga falta. Si no,
  la segunda persona que se registre no podría.
*/
await acepta('dos cuentas sin teléfono', `
  insert into usuarios (clerk_id, nombre, email, plan, plan_hasta) values
    ('ck1', 'Juan Pérez', 'j@t.test', 'pago', now() + interval '30 days'),
    ('ck2', 'Ana Gómez',  'a@t.test', 'pago', now() + interval '30 days');
`, { conObra: false });

/*
  Un teléfono verificado que no existe es un absurdo peligroso: el bot mira
  `telefono_ok` para decidir a quién le cree.
*/
await rechaza('verificado sin teléfono', usuario({
  cols: 'telefono_ok, telefono_ok_en, plan, plan_hasta',
  vals: "true, now(), 'pago', now() + interval '30 days'",
}), { conObra: false });

await rechaza('verificado sin fecha', usuario({
  cols: 'telefono, telefono_ok, plan, plan_hasta',
  vals: "'+5493415550000', true, 'pago', now() + interval '30 days'",
}), { conObra: false });

await rechaza('fecha de verificación sin verificar', usuario({
  cols: 'telefono, telefono_ok_en, plan, plan_hasta',
  vals: "'+5493415550000', now(), 'pago', now() + interval '30 days'",
}), { conObra: false });

await acepta('un teléfono verificado como corresponde', usuario({
  cols: 'telefono, telefono_ok, telefono_ok_en, plan, plan_hasta',
  vals: "'+5493415550000', true, now(), 'pago', now() + interval '30 days'",
}), { conObra: false });

/* Sigue valiendo: un teléfono es una persona. */
await rechaza('el mismo teléfono cargado por dos', `
  insert into usuarios (clerk_id, nombre, email, telefono, plan, plan_hasta) values
    ('ck1', 'Juan Pérez', 'j@t.test', '+5493415550000', 'pago', now() + interval '30 days'),
    ('ck2', 'Ana Gómez',  'a@t.test', '+5493415550000', 'pago', now() + interval '30 days');
`, { conObra: false });

console.log('\n── Los rubros ──\n');

await acepta('vienen los diecisiete base', `
  select count(*)::int as cuantos from rubros where obra_id is null;
`, { conObra: false, esperado: [{ cuantos: 17 }] });

await acepta('vienen las unidades', `
  select count(*)::int as cuantas from unidades;
`, { conObra: false, esperado: [{ cuantas: 27 }] });

console.log(`\n${'─'.repeat(50)}`);
if (fallaron.length === 0) {
  console.log(`\n  ${pasaron} comprobaciones, todas bien.\n`);
} else {
  console.log(`\n  ${pasaron} bien, ${fallaron.length} mal:\n`);
  for (const f of fallaron) console.log(`     ${f}`);
  console.log();
}
await cliente.end();
process.exit(fallaron.length === 0 ? 0 : 1);
