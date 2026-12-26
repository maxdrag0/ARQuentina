/*
  El libro de movimientos.

  La regla de CLAUDE.md dice que la plata se prueba antes de escribirse. Esto
  es esa prueba: las mismas reglas que la base impone con triggers, acá en
  TypeScript, testeadas sin base de datos.

  Cómo se representa la plata —centavos enteros, por qué, y cómo se entra y se
  sale de ellos— vive en monedas.ts.
*/

import type { Resultado } from './planes';
import {
  DECIMALES_MAXIMOS,
  decimalesDe,
  monedasDeLaObra,
  type Centavos,
  type MonedasDeObra,
  type Pata,
} from './monedas';

const si: Resultado = { ok: true };
const no = (motivo: string, mensaje: string): Resultado => ({ ok: false, motivo, mensaje });

export type TipoMovimiento = 'presupuesto' | 'ingreso' | 'egreso' | 'cambio';

export interface Movimiento {
  id: string;
  tipo: TipoMovimiento;
  fecha: string;
  concepto: string;
  patas: readonly Pata[];
  /** Solo en los cambios. Cuántas unidades de la moneda que entra por una de la que sale. */
  cotizacion?: number;
  anuladoEn?: string | null;
  anuladoPor?: string | null;
  motivoAnulado?: string | null;
}

// ────────────────────────────────────────────────────── validar un movimiento

/** Lo maximo que puede medir el concepto. Lo impone tambien la base. */
export const CONCEPTO_MAXIMO = 300;

export function validarMovimiento(mov: Movimiento, obra: MonedasDeObra): Resultado {
  const { patas, tipo } = mov;

  if (!mov.concepto.trim()) {
    return no('sin_concepto', 'Poné en qué se gastó o de dónde salió la plata.');
  }
  /*
    El mismo tope que impone la base desde la migración 011. Está acá para
    poder decirlo con palabras: sin esto, un concepto largo sale como un error
    de Postgres en la cara de quien lo escribió.
  */
  if (mov.concepto.length > CONCEPTO_MAXIMO) {
    return no(
      'concepto_muy_largo',
      'El concepto es muy largo (' + mov.concepto.length + ' caracteres, el máximo son ' +
        CONCEPTO_MAXIMO + '). Lo que no entra va en el comprobante.',
    );
  }

  if (patas.some((p) => !Number.isInteger(p.monto))) {
    return no('monto_no_entero', 'Los montos van en centavos enteros.');
  }
  if (patas.some((p) => p.monto === 0)) {
    return no('monto_cero', 'Un movimiento de cero no es un movimiento.');
  }

  if (tipo === 'cambio' && !obra.secundaria) {
    return no(
      'obra_de_una_moneda',
      'Esta obra lleva una sola moneda. Para registrar cambios, agregale una segunda.',
    );
  }

  const permitidas = new Set(monedasDeLaObra(obra));
  const intrusa = patas.find((p) => !permitidas.has(p.moneda));
  if (intrusa) {
    return no(
      'moneda_ajena_a_la_obra',
      `La obra no lleva ${intrusa.moneda}. Sus monedas son ${monedasDeLaObra(obra).join(' y ')}.`,
    );
  }

  const monedas = new Set(patas.map((p) => p.moneda));
  if (monedas.size !== patas.length) {
    return no('moneda_repetida', 'Una moneda no puede aparecer dos veces en el mismo movimiento.');
  }

  if (tipo === 'cambio') {
    if (patas.length !== 2) {
      return no('cambio_mal_formado', `Un cambio lleva dos patas, tiene ${patas.length}.`);
    }
    const positivas = patas.filter((p) => p.monto > 0).length;
    if (positivas !== 1) {
      return no(
        'cambio_mal_formado',
        'Un cambio saca de una moneda y mete en la otra: una pata va en negativo y la otra en positivo.',
      );
    }
    if (mov.cotizacion === undefined || mov.cotizacion === null) {
      return no('sin_cotizacion', 'Falta la cotización que usaste.');
    }
    if (!(mov.cotizacion > 0)) {
      return no('cotizacion_invalida', 'La cotización tiene que ser mayor que cero.');
    }
    if (decimalesDe(mov.cotizacion) > DECIMALES_MAXIMOS) {
      return no('demasiados_decimales', `La cotización lleva hasta ${DECIMALES_MAXIMOS} decimales.`);
    }
    return si;
  }

  if (mov.cotizacion !== undefined && mov.cotizacion !== null) {
    return no('cotizacion_de_mas', 'La cotización solo va en los cambios de moneda.');
  }
  if (patas.length !== 1) {
    return no('patas_de_mas', `Un ${tipo} lleva una sola pata, tiene ${patas.length}.`);
  }
  if (tipo === 'egreso' && patas[0]!.monto > 0) {
    return no('signo_al_reves', 'Un egreso saca plata: el monto va en negativo.');
  }
  if (tipo !== 'egreso' && patas[0]!.monto < 0) {
    return no('signo_al_reves', `Un ${tipo} mete plata: el monto va en positivo.`);
  }
  return si;
}

// ─────────────────────────────────────────────────────────────── anular

export const estaAnulado = (mov: Movimiento): boolean => Boolean(mov.anuladoEn);

/**
 * Un movimiento no se borra. Devuelve una copia anulada; no toca la original.
 */
export function anular(
  mov: Movimiento,
  por: string,
  motivo: string,
  cuando = new Date().toISOString(),
): { ok: true; movimiento: Movimiento } | (Resultado & { ok: false }) {
  if (estaAnulado(mov)) {
    return no('ya_anulado', 'Este movimiento ya estaba anulado.') as Resultado & { ok: false };
  }
  if (!motivo.trim()) {
    return no('sin_motivo', 'Decí por qué lo anulás. Queda a la vista de todos.') as Resultado & {
      ok: false;
    };
  }
  return {
    ok: true,
    movimiento: { ...mov, anuladoEn: cuando, anuladoPor: por, motivoAnulado: motivo.trim() },
  };
}

// ─────────────────────────────────────────────────────────────── saldos

/**
 * El saldo de cada moneda. Los anulados no cuentan.
 *
 * NO devuelve un total combinado y nunca convierte nada: se muestran los
 * saldos uno al lado del otro. Un total mezclado necesitaría una cotización
 * del momento de mirar, y en una obra larga eso es inventar un número.
 */
export function saldos(
  movimientos: readonly Movimiento[],
  obra: MonedasDeObra,
): Record<string, Centavos> {
  const salida: Record<string, Centavos> = {};
  for (const moneda of monedasDeLaObra(obra)) salida[moneda] = 0;
  for (const mov of movimientos) {
    if (estaAnulado(mov)) continue;
    for (const pata of mov.patas) {
      salida[pata.moneda] = (salida[pata.moneda] ?? 0) + pata.monto;
    }
  }
  return salida;
}

export interface TotalesDeMoneda {
  /** Todo lo que entró: presupuesto, aportes y lo que llegó por cambios. */
  entro: Centavos;
  /** Todo lo que salió, en positivo. */
  salio: Centavos;
  saldo: Centavos;
}

export function totales(
  movimientos: readonly Movimiento[],
  obra: MonedasDeObra,
): Record<string, TotalesDeMoneda> {
  const salida: Record<string, TotalesDeMoneda> = {};
  for (const moneda of monedasDeLaObra(obra)) {
    salida[moneda] = { entro: 0, salio: 0, saldo: 0 };
  }
  for (const mov of movimientos) {
    if (estaAnulado(mov)) continue;
    for (const pata of mov.patas) {
      const t = salida[pata.moneda];
      if (!t) continue;
      if (pata.monto > 0) t.entro += pata.monto;
      else t.salio += -pata.monto;
      t.saldo += pata.monto;
    }
  }
  return salida;
}

/**
 * Qué parte de lo que entró ya se gastó, por moneda.
 *
 * Puede pasar de 100: en una obra se paga igual y después entra la plata. La
 * pantalla lo muestra en rojo con la barra entera llena, no lo recorta.
 */
export function porcentajeEjecutado(
  movimientos: readonly Movimiento[],
  obra: MonedasDeObra,
  moneda: string,
): number | null {
  const t = totales(movimientos, obra)[moneda];
  if (!t || t.entro === 0) return null;
  return Math.round((t.salio / t.entro) * 100);
}
