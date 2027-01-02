/*
  Los presupuestos contra la base de verdad.

  Lo que importa acá es el permiso, y el permiso vive adentro del SQL
  (`ve_presupuesto` y `administra_presupuestos`, migración 013). Probarlo en
  TypeScript no diría nada: lo que hay que ver es que la base le niegue la fila
  a quien no corresponde, aunque llame a la función directamente.

  Crea lo suyo, prueba, y borra todo al terminar.
*/
import {
  agregarRenglon,
  anularRenglon,
  cambiarVisibilidad,
  crearMovimiento,
  crearPresupuesto,
  darAcceso,
  eliminarPresupuesto,
  imputar,
  marcasDePresupuesto,
  presupuestoPara,
  presupuestosDe,
  presupuestosParaElegir,
  quitarImputacion,
  resumenDePresupuestos,
  sacarAcceso,
  sql,
} from './src/index.ts';
import { readFileSync } from 'node:fs';

const texto = readFileSync('../../apps/web/.env.local', 'utf8');
process.env.DATABASE_URL = /^DATABASE_URL=(.*)$/m.exec(texto)[1].trim().replace(/^["']|["']$/g, '');

let ok = 0, total = 0;
const probar = (nombre, condicion) => {
  total++;
  if (condicion) { ok++; console.log(` ok   ${nombre}`); }
  else console.log(` MAL  ${nombre}`);
};

const marca = Date.now();
const creados = { usuarios: [], obras: [] };
const HOY = '2027-01-02';

async function usuario(nombre) {
  const f = await sql()`
    insert into usuarios (clerk_id, nombre, email, plan)
    values (${'prueba_' + nombre + '_' + marca}, ${nombre},
            ${`${nombre}.${marca}@prueba.local`}, 'gratis')
    returning id;`;
  creados.usuarios.push(f[0].id);
  return f[0].id;
}

async function obra(dueno) {
  const f = await sql()`
    insert into obras (nombre, tipo, direccion, ciudad, pais,
                       moneda_principal, moneda_secundaria, creada_por)
    values (${'Obra ' + marca}, 'refaccion', 'Calle 1', 'Rosario', 'AR', 'ARS', 'USD', ${dueno})
    returning id;`;
  creados.obras.push(f[0].id);
  await sql()`insert into obra_miembros (obra_id, usuario_id, rol) values (${f[0].id}, ${dueno}, 'admin');`;
  return f[0].id;
}

const sumar = async (obraId, usuarioId, aQuien, rol) =>
  sql()`insert into obra_miembros (obra_id, usuario_id, rol, invitado_por)
        values (${obraId}, ${aQuien}, ${rol}, ${usuarioId});`;

const saldo = async (id) => {
  const f = await sql()`select saldo::text from presupuesto_saldos where presupuesto_id = ${id};`;
  return f[0]?.saldo ?? null;
};

const egreso = async (obraId, quien, monto, moneda, presupuestoId = null) =>
  crearMovimiento({
    obraId, tipo: 'egreso', fecha: HOY, concepto: 'Pago de prueba',
    rubroId: null, cotizacion: null, comprobante: null,
    patas: [{ moneda, monto: String(-monto) }],
    creadoPor: quien, presupuestoId,
  });

try {
  // ana creó la obra. beto administra pero la obra no es suya. cata solo mira.
  const ana = await usuario('ana');
  const beto = await usuario('beto');
  const cata = await usuario('cata');
  const intrusa = await usuario('intrusa');
  const laObra = await obra(ana);
  await sumar(laObra, ana, beto, 'admin');
  await sumar(laObra, ana, cata, 'miembro');

  // ───────────────────────────────────────────────── crear y ver

  const plomeria = await crearPresupuesto({
    obraId: laObra, nombre: 'Plomería', moneda: 'ARS',
    costo: '2000000.00', pagadoAntes: null, fecha: HOY, creadoPor: ana,
  });
  probar('el creador de la obra carga un presupuesto', Boolean(plomeria));
  probar('arranca con el saldo entero', (await saldo(plomeria)) === '2000000.00');

  probar('el creador lo ve', (await presupuestosDe(laObra, ana)).length === 1);
  probar('un ADMIN invitado no lo ve', (await presupuestosDe(laObra, beto)).length === 0);
  probar('un miembro no lo ve', (await presupuestosDe(laObra, cata)).length === 0);
  probar('alguien de afuera no lo ve', (await presupuestosDe(laObra, intrusa)).length === 0);
  probar('pedirlo por id tampoco alcanza', (await presupuestoPara(plomeria, beto)) === null);

  // El admin invitado no puede cargar uno, aunque administre todo lo demás.
  let rechazado = false;
  try {
    await crearPresupuesto({
      obraId: laObra, nombre: 'De beto', moneda: 'ARS',
      costo: '100.00', pagadoAntes: null, fecha: HOY, creadoPor: beto,
    });
  } catch { rechazado = true; }
  probar('un admin invitado NO puede cargar presupuestos', rechazado);
  probar('y no quedó ninguno suelto', (await presupuestosDe(laObra, ana)).length === 1);

  // ─────────────────────────────────────────── lo ya pagado antes

  const honorarios = await crearPresupuesto({
    obraId: laObra, nombre: 'Honorarios', moneda: 'ARS',
    costo: '4000000.00', pagadoAntes: '1000000.00', fecha: HOY, creadoPor: ana,
  });
  probar('lo pagado antes baja el saldo', (await saldo(honorarios)) === '3000000.00');
  const conPagado = await presupuestoPara(honorarios, ana);
  probar('y no toca el costo', conPagado.costo === '4000000.00');
  probar('queda como renglón', conPagado.renglones.length === 2);

  // ──────────────────────────────────────────── adicionales y quitas

  await agregarRenglon({
    presupuestoId: plomeria, obraId: laObra, monto: '300000.00',
    motivo: 'Cambio de grifería', fecha: HOY, creadoPor: ana,
  });
  probar('un adicional sube el saldo', (await saldo(plomeria)) === '2300000.00');

  const noPudoBeto = !(await agregarRenglon({
    presupuestoId: plomeria, obraId: laObra, monto: '999.00',
    motivo: 'de beto', fecha: HOY, creadoPor: beto,
  }));
  probar('un admin invitado no carga adicionales', noPudoBeto);

  await agregarRenglon({
    presupuestoId: plomeria, obraId: laObra, monto: '-100000.00',
    motivo: 'Se sacó el toilette', fecha: HOY, creadoPor: ana,
  });
  probar('una quita baja el saldo', (await saldo(plomeria)) === '2200000.00');

  const conAjustes = await presupuestoPara(plomeria, ana);
  const elAdicional = conAjustes.renglones.find((r) => r.motivo === 'Cambio de grifería');
  await anularRenglon(elAdicional.id, laObra, ana, 'Lo pidió el cliente y después se arrepintió');
  probar('anular un renglón lo saca de la cuenta', (await saldo(plomeria)) === '1900000.00');
  probar('pero el renglón sigue ahí', (await presupuestoPara(plomeria, ana)).renglones.length === 3);

  // ───────────────────────────────────────────────────── accesos

  await darAcceso(plomeria, laObra, beto, ana);
  probar('con acceso dado, beto lo ve', (await presupuestosDe(laObra, beto)).length === 1);
  probar('y sigue sin ver honorarios', !(await presupuestosDe(laObra, beto)).some((p) => p.nombre === 'Honorarios'));
  probar('cata sigue sin ver nada', (await presupuestosDe(laObra, cata)).length === 0);

  const noPudoDarAcceso = !(await darAcceso(honorarios, laObra, cata, beto));
  probar('beto no puede dar acceso a lo que no administra', noPudoDarAcceso);

  const aUnaDeAfuera = !(await darAcceso(plomeria, laObra, intrusa, ana));
  probar('no se le da acceso a alguien que no está en la obra', aUnaDeAfuera);

  await cambiarVisibilidad(plomeria, laObra, ana, true);
  probar('abierto a todos, cata lo ve', (await presupuestosDe(laObra, cata)).length === 1);
  probar('pero la de afuera no', (await presupuestosDe(laObra, intrusa)).length === 0);
  await cambiarVisibilidad(plomeria, laObra, ana, false);
  probar('y se vuelve a cerrar', (await presupuestosDe(laObra, cata)).length === 0);

  await sacarAcceso(plomeria, laObra, beto, ana);
  probar('sacar el acceso lo deja afuera de nuevo', (await presupuestosDe(laObra, beto)).length === 0);

  // ─────────────────────────────────────────────────── imputar

  const pago = await egreso(laObra, ana, 500000, 'ARS', plomeria);
  probar('un egreso imputado descuenta del saldo', (await saldo(plomeria)) === '1400000.00');

  const marcas = await marcasDePresupuesto(laObra, ana);
  probar('el creador ve la marca', marcas.some((m) => m.movimientoId === pago));
  probar('beto no ve la marca', (await marcasDePresupuesto(laObra, beto)).length === 0);
  probar('cata no ve la marca', (await marcasDePresupuesto(laObra, cata)).length === 0);

  await sql()`update movimientos set anulado_en = now(), anulado_por = ${ana},
              motivo_anulado = 'prueba' where id = ${pago};`;
  probar('anular el egreso devuelve el saldo', (await saldo(plomeria)) === '1900000.00');
  /*
    La marca SÍ se queda en el egreso anulado, y es a propósito: la fila va
    tachada en el libro, así que decir de qué presupuesto se había descontado
    cuenta lo que pasó. Sacarla haría que el egreso anulado se viera como si
    nunca hubiera estado imputado.
  */
  probar('la marca se queda en el egreso anulado', (await marcasDePresupuesto(laObra, ana)).some((m) => m.movimientoId === pago));
  const trasAnular = await presupuestoPara(plomeria, ana);
  probar('pero deja de contar como egreso del presupuesto', trasAnular.egresos === 0);

  // Un egreso en la moneda equivocada no entra.
  let monedaMal = false;
  try { await egreso(laObra, ana, 100, 'USD', plomeria); } catch { monedaMal = true; }
  probar('un egreso en otra moneda no se imputa', monedaMal);

  // beto administra pero no ve plomería: su egreso entra sin marca.
  const sinMarca = await egreso(laObra, beto, 1000, 'ARS', plomeria);
  probar('el egreso de beto se carga igual', Boolean(sinMarca));
  probar('pero sin descontar nada', (await saldo(plomeria)) === '1900000.00');

  // Pasarse del saldo no es un error: queda en negativo.
  await egreso(laObra, ana, 2500000, 'ARS', plomeria);
  probar('pasarse deja el saldo en negativo', (await saldo(plomeria)) === '-600000.00');

  const otro = await egreso(laObra, ana, 1000, 'ARS');
  probar('imputar después también anda', await imputar(otro, honorarios, laObra, ana));
  probar('beto no puede quitar una marca que no ve', !(await quitarImputacion(otro, laObra, beto)));
  probar('el creador sí', await quitarImputacion(otro, laObra, ana));

  // ───────────────────────────────────────── resumen y para elegir

  const resumen = await resumenDePresupuestos(laObra, ana);
  probar('el resumen agrupa por moneda', resumen.length === 1 && resumen[0].moneda === 'ARS');
  probar('y cuenta los dos', resumen[0].cuantos === 2);
  probar('a beto le vuelve vacío', (await resumenDePresupuestos(laObra, beto)).length === 0);

  probar('para elegir, el creador tiene los dos', (await presupuestosParaElegir(laObra, ana)).length === 2);
  probar('beto no tiene ninguno', (await presupuestosParaElegir(laObra, beto)).length === 0);
  probar('cata tampoco, ni siendo miembro', (await presupuestosParaElegir(laObra, cata)).length === 0);

  // ──────────────────────────────────────────────────── eliminar

  probar('beto no lo elimina', !(await eliminarPresupuesto(plomeria, laObra, beto)));
  probar('el creador sí', await eliminarPresupuesto(plomeria, laObra, ana));
  probar('y deja de aparecer', (await presupuestosDe(laObra, ana)).length === 1);
} finally {
  for (const id of creados.obras) await sql()`delete from obras where id = ${id};`;
  for (const id of creados.usuarios) await sql()`delete from usuarios where id = ${id};`;
  console.log(`\n  ${ok}/${total}`);
}
