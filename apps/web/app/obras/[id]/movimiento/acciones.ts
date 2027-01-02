'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  aCentavos,
  aDecimalSQL,
  decimalesDe,
  montoEscribible,
  validarMovimiento,
  type Pata,
  type TipoMovimiento,
} from '@arquentina/core';
import { NoEsAdministrador, crearMovimiento, obraPara } from '@arquentina/db';
import { usuarioActual } from '@/lib/sesion';

export interface EstadoDelFormulario {
  error?: string;
  campo?: string;
}

const texto = (datos: FormData, campo: string) => String(datos.get(campo) ?? '').trim();
const malo = (error: string, campo?: string): EstadoDelFormulario => ({ error, campo });

/*
  Un movimiento se arma en centavos enteros y recién al final se pasa a decimal
  para la base. La validación de core es la misma que corre en los tests y la
  que va a usar el bot: una sola definición de qué movimiento es válido.
*/
export async function cargar(
  _previo: EstadoDelFormulario,
  datos: FormData,
): Promise<EstadoDelFormulario> {
  const usuario = await usuarioActual();
  if (!usuario) return malo('Tenés que entrar.');

  const obraId = texto(datos, 'obraId');
  const obra = await obraPara(obraId, usuario.id);
  if (!obra) return malo('No encontramos esta obra.');
  if (!obra.esAdmin) {
    return malo('Solo los administradores de la obra pueden cargar movimientos.');
  }

  const tipo = texto(datos, 'tipo') as TipoMovimiento;
  if (!['egreso', 'ingreso', 'cambio'].includes(tipo)) {
    return malo('Elegí qué tipo de movimiento es.', 'tipo');
  }

  const concepto = texto(datos, 'concepto');
  const fecha = texto(datos, 'fecha');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return malo('Poné una fecha.', 'fecha');

  const rubroId = texto(datos, 'rubroId') || null;
  const comprobante = texto(datos, 'comprobante') || null;

  /*
    De qué presupuesto se descuenta. Solo en los egresos: un ingreso mete plata
    y un cambio de moneda no gasta en nada, así que ninguno de los dos tiene de
    dónde descontar.

    Acá no se chequea si esta persona puede verlo. Lo hace el insert, con
    `ve_presupuesto` en su propio `where`: si no puede, la fila de la imputación
    no entra y el egreso se carga igual, sin marca. Que la plata haya salido es
    verdad de todos modos.
  */
  const presupuestoId = tipo === 'egreso' ? texto(datos, 'presupuestoId') || null : null;

  const monedas = { principal: obra.monedaPrincipal, secundaria: obra.monedaSecundaria };

  let patas: Pata[];
  let cotizacion: number | undefined;

  if (tipo === 'cambio') {
    if (!obra.monedaSecundaria) {
      return malo('Esta obra lleva una sola moneda, no hay nada que cambiar.');
    }

    /*
      Las dos patas se guardan completas. La cotización sugiere el monto que
      entra, pero el que se guarda es el que la persona escribió: si se
      derivara, el redondeo haría que el libro no cierre contra el banco.
    */
    const sale = leerCentavos(datos, 'montoSale', obra.monedaSecundaria);
    if ('error' in sale) return sale;
    const entra = leerCentavos(datos, 'montoEntra', obra.monedaPrincipal);
    if ('error' in entra) return entra;

    const cot = texto(datos, 'cotizacion');
    if (!cot) return malo('Falta la cotización que usaste.', 'cotizacion');
    const cotNumero = Number(cot.replace(/\./g, '').replace(',', '.'));
    if (!Number.isFinite(cotNumero) || cotNumero <= 0) {
      return malo('La cotización tiene que ser un número mayor que cero.', 'cotizacion');
    }
    if (decimalesDe(cotNumero) > 2) {
      return malo('La cotización lleva hasta 2 decimales.', 'cotizacion');
    }
    cotizacion = cotNumero;

    patas = [
      { moneda: obra.monedaSecundaria, monto: -Math.abs(sale.valor) },
      { moneda: obra.monedaPrincipal, monto: Math.abs(entra.valor) },
    ];
  } else {
    const moneda = texto(datos, 'moneda') || obra.monedaPrincipal;
    const monto = leerCentavos(datos, 'monto', moneda);
    if ('error' in monto) return monto;

    // El signo lo pone el tipo, no la persona: un egreso siempre saca.
    const con = Math.abs(monto.valor);
    patas = [{ moneda, monto: tipo === 'egreso' ? -con : con }];
  }

  const vale = validarMovimiento(
    { id: 'nuevo', tipo, fecha, concepto, patas, cotizacion },
    { ...monedas, pais: obra.pais },
  );
  if (!vale.ok) return malo(vale.mensaje, vale.motivo === 'sin_concepto' ? 'concepto' : undefined);

  try {
    await crearMovimiento({
      obraId,
      tipo,
      fecha,
      concepto,
      rubroId,
      cotizacion: cotizacion === undefined ? null : cotizacion.toFixed(2),
      comprobante,
      patas: patas.map((p) => ({ moneda: p.moneda, monto: aDecimalSQL(p.monto, p.moneda) })),
      creadoPor: usuario.id,
      presupuestoId,
    });
  } catch (e) {
    if (e instanceof NoEsAdministrador) return malo(e.message);
    throw e;
  }

  revalidatePath(`/obras/${obraId}`);
  redirect(`/obras/${obraId}`);
}

function leerCentavos(
  datos: FormData,
  campo: string,
  moneda: string,
): { valor: number } | (EstadoDelFormulario & { error: string }) {
  const crudo = texto(datos, campo);
  if (!crudo) return malo('Falta el monto.', campo) as EstadoDelFormulario & { error: string };

  const escribible = montoEscribible(crudo, moneda);
  if (!escribible.ok) {
    return malo(escribible.mensaje, campo) as EstadoDelFormulario & { error: string };
  }

  let centavos: number;
  try {
    centavos = aCentavos(crudo, moneda);
  } catch {
    return malo(`"${crudo}" no es un monto.`, campo) as EstadoDelFormulario & { error: string };
  }
  if (centavos === 0) {
    return malo('Un movimiento de cero no es un movimiento.', campo) as EstadoDelFormulario & {
      error: string;
    };
  }
  return { valor: centavos };
}
