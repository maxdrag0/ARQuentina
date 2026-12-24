/*
  Las unidades en que se pide un material.

  La pregunta que esto contesta: ¿se puede pedir 1,5?

  Depende de la unidad, no de la cantidad. **Bolsas, chapas y puertas se piden
  enteras** —nadie compra media bolsa de cemento—, pero **2,5 m³ de hormigón y
  12,75 m² de cerámico son compras normales** y son el caso más común de una
  obra.

  Así que cada unidad declara cuántos decimales admite. Cero significa que se
  pide entera.

  ── Decimales ────────────────────────────────────────────────────────────

  La plata lleva siempre dos (ver monedas.ts). Las cantidades llegan a tres,
  porque el riesgo que obliga a los centavos enteros —que el libro no cierre
  contra el resumen del banco— no existe acá: una cantidad de material no se
  suma a ningún libro. Tres resuelve 1,250 tn de hierro sin costar nada.
*/

import type { Resultado } from './planes';
import { decimalesDe } from './monedas';

const si: Resultado = { ok: true };
const no = (motivo: string, mensaje: string): Resultado => ({ ok: false, motivo, mensaje });

/** El tope para una cantidad. La plata tiene el suyo, más bajo, en monedas.ts. */
export const DECIMALES_MAXIMOS_CANTIDAD = 3;

export interface Unidad {
  codigo: string;
  /** Cómo se escribe en la lista. */
  abreviatura: string;
  singular: string;
  plural: string;
  /** Cuántos decimales admite. Cero: se pide entera. */
  decimales: 0 | 1 | 2 | 3;
}

const u = (
  codigo: string,
  abreviatura: string,
  singular: string,
  plural: string,
  decimales: 0 | 1 | 2 | 3,
): Unidad => ({ codigo, abreviatura, singular, plural, decimales });

/*
  Las que se piden enteras. Si alguien escribe 1,5 bolsas, la app avisa en vez
  de mandarle eso al corralón.
*/
const ENTERAS: readonly Unidad[] = [
  u('unidad', 'u', 'unidad', 'unidades', 0),
  u('bolsa', 'bolsa', 'bolsa', 'bolsas', 0),
  u('chapa', 'chapa', 'chapa', 'chapas', 0),
  u('cano', 'caño', 'caño', 'caños', 0),
  u('rollo', 'rollo', 'rollo', 'rollos', 0),
  u('balde', 'balde', 'balde', 'baldes', 0),
  u('lata', 'lata', 'lata', 'latas', 0),
  u('tubo', 'tubo', 'tubo', 'tubos', 0),
  u('barra', 'barra', 'barra', 'barras', 0),
  u('placa', 'placa', 'placa', 'placas', 0),
  u('pieza', 'pieza', 'pieza', 'piezas', 0),
  u('juego', 'juego', 'juego', 'juegos', 0),
  u('par', 'par', 'par', 'pares', 0),
  u('millar', 'millar', 'millar', 'millares', 0),
  u('palet', 'palet', 'palet', 'palets', 0),
  u('bidon', 'bidón', 'bidón', 'bidones', 0),
  u('cartucho', 'cartucho', 'cartucho', 'cartuchos', 0),
  u('viaje', 'viaje', 'viaje', 'viajes', 0),
];

/** Las que se miden. Acá sí van los decimales. */
const MEDIDAS: readonly Unidad[] = [
  u('m', 'm', 'metro', 'metros', 2),
  u('m2', 'm²', 'metro cuadrado', 'metros cuadrados', 2),
  u('m3', 'm³', 'metro cúbico', 'metros cúbicos', 3),
  u('ml', 'ml', 'metro lineal', 'metros lineales', 2),
  u('kg', 'kg', 'kilo', 'kilos', 2),
  u('tn', 'tn', 'tonelada', 'toneladas', 3),
  u('l', 'l', 'litro', 'litros', 2),
  u('hora', 'h', 'hora', 'horas', 2),
  u('dia', 'día', 'día', 'días', 1),
];

export const UNIDADES: readonly Unidad[] = [...ENTERAS, ...MEDIDAS];

/*
  Cómo la escribe la gente. El supraíndice se pasa a número ANTES de limpiar,
  porque si no «m²» quedaría en «m» y se confundiría con metros lineales: pedir
  12 m² de cerámico y que la app entienda 12 metros es un error caro.
*/
export function normalizarUnidad(texto: string): string {
  return texto
    .replace(/²/g, '2')
    .replace(/³/g, '3')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

const PORCODIGO = new Map<string, Unidad>();
for (const unidad of UNIDADES) {
  for (const forma of [unidad.codigo, unidad.abreviatura, unidad.singular, unidad.plural]) {
    PORCODIGO.set(normalizarUnidad(forma), unidad);
  }
}
// Las que se escriben de otra forma.
for (const [escrito, codigo] of [
  ['un', 'unidad'], ['u', 'unidad'], ['uds', 'unidad'], ['c/u', 'unidad'],
  ['mts', 'm'], ['metro', 'm'], ['mt', 'm'],
  ['metros2', 'm2'], ['mtscuadrados', 'm2'],
  ['metros3', 'm3'], ['mtscubicos', 'm3'], ['cubicos', 'm3'],
  ['kgs', 'kg'], ['kilogramo', 'kg'], ['kilogramos', 'kg'],
  ['ton', 'tn'], ['toneladas', 'tn'],
  ['lt', 'l'], ['lts', 'l'], ['litro', 'l'],
  ['hs', 'hora'], ['hr', 'hora'],
  ['jornal', 'dia'], ['jornales', 'dia'],
] as const) {
  const unidad = UNIDADES.find((x) => x.codigo === codigo);
  if (unidad) PORCODIGO.set(normalizarUnidad(escrito), unidad);
}

/** Busca la unidad por cualquiera de sus formas. null si no la conocemos. */
export function buscarUnidad(texto: string | null | undefined): Unidad | null {
  if (!texto?.trim()) return null;
  return PORCODIGO.get(normalizarUnidad(texto)) ?? null;
}

export const sePideEntera = (unidad: Unidad): boolean => unidad.decimales === 0;

/**
 * ¿Esta cantidad se puede pedir en esta unidad?
 *
 * Una unidad que no conocemos no bloquea: puede ser una del corralón del
 * barrio. Se le permiten los tres decimales y listo.
 */
export function validarCantidad(cantidad: number, unidadEscrita?: string | null): Resultado {
  if (!Number.isFinite(cantidad)) {
    return no('cantidad_invalida', 'Eso no es una cantidad.');
  }
  if (!(cantidad > 0)) {
    return no('cantidad_invalida', 'La cantidad tiene que ser mayor que cero.');
  }

  const trae = decimalesDe(cantidad);
  const unidad = buscarUnidad(unidadEscrita);

  if (!unidad) {
    if (trae > DECIMALES_MAXIMOS_CANTIDAD) {
      return no('demasiados_decimales', `Hasta ${DECIMALES_MAXIMOS_CANTIDAD} decimales.`);
    }
    return si;
  }

  if (sePideEntera(unidad) && trae > 0) {
    return no(
      'se_pide_entera',
      `${mayuscula(unidad.plural)} se piden enteras. Redondeá a ${Math.ceil(cantidad)}.`,
    );
  }
  if (trae > unidad.decimales) {
    return no(
      'demasiados_decimales',
      `En ${unidad.plural} se usan hasta ${unidad.decimales} decimales.`,
    );
  }
  return si;
}

const mayuscula = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Para la lista y para el mensaje de WhatsApp: «2,5 m³», «3 bolsas». */
export function escribirCantidad(cantidad: number, unidadEscrita?: string | null, locale = 'es-AR'): string {
  const unidad = buscarUnidad(unidadEscrita);
  const decimales = unidad ? unidad.decimales : DECIMALES_MAXIMOS_CANTIDAD;
  const numero = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimales,
  }).format(cantidad);
  if (!unidad) return unidadEscrita?.trim() ? `${numero} ${unidadEscrita.trim()}` : numero;
  // «3 bolsas» pero «1 bolsa».
  if (sePideEntera(unidad)) {
    return `${numero} ${cantidad === 1 ? unidad.singular : unidad.plural}`;
  }
  return `${numero} ${unidad.abreviatura}`;
}

/*
  ── Leer lo que alguien escribió ─────────────────────────────────────────

  Vivía repetido en dos lados: el formulario de materiales, que avisa mientras
  se escribe, y la acción del servidor, que guarda. Dos copias de la misma
  lectura es una bomba de tiempo —se toca una, se olvida la otra, y la app
  valida un número distinto del que guarda—, y encima el bot de WhatsApp va a
  necesitar exactamente esto cuando llegue.

  Vive acá una vez. La pantalla muestra el resultado antes de guardar, así que
  cómo se leyó nunca es una sorpresa.
*/

/** El tope de la columna numeric(12,3): nueve dígitos enteros y tres decimales. */
export const TOPE_CANTIDAD = 999_999_999;

/*
  Como se escribe en castellano: el punto separa los miles y la coma los
  decimales. Por eso "2.75" es doscientos setenta y cinco, no dos con setenta y
  cinco. Es la misma lectura que hace `decimalesDe`, y tiene que serlo: si una
  leyera distinto de la otra, se validaría un número y se guardaría otro.
*/
export function leerCantidad(crudo: string): number | null {
  const limpio = crudo.trim();
  if (!limpio) return null;
  if (!/^[\d.,]+$/.test(limpio)) return null;
  const numero = Number(limpio.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(numero) ? numero : null;
}

export interface CantidadLeida {
  ok: boolean;
  /** Qué decirle a quien escribe: cómo quedó, o por qué no sirve. */
  texto: string;
  /** El número, solo cuando sirve. Listo para `toFixed` y para la base. */
  numero: number | null;
}

/**
 * Lee una cantidad escrita a mano y dice si entra en la unidad.
 *
 * Devuelve null si no se escribió nada: la cantidad es opcional y un campo
 * vacío no es un error.
 */
export function revisarCantidadEscrita(
  crudo: string,
  unidadEscrita?: string | null,
): CantidadLeida | null {
  const limpio = crudo.trim();
  if (!limpio) return null;

  const numero = leerCantidad(limpio);
  if (numero === null) {
    return { ok: false, texto: `"${limpio}" no es una cantidad.`, numero: null };
  }

  /*
    El tope se revisa antes que la unidad: mil millones de bolsas sin esto
    explota en Postgres con un error de columna, que no le dice nada a nadie.
  */
  if (numero > TOPE_CANTIDAD) {
    return { ok: false, texto: 'Esa cantidad es demasiado grande. Revisala.', numero: null };
  }

  const vale = validarCantidad(numero, unidadEscrita);
  if (!vale.ok) return { ok: false, texto: vale.mensaje, numero: null };

  return { ok: true, texto: `Queda ${escribirCantidad(numero, unidadEscrita)}.`, numero };
}
