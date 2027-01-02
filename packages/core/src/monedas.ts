/*
  Las monedas de una obra.

  Una obra tiene una moneda principal y, si quiere, una secundaria. No hay
  nada atado a pesos y dólares: eso era una obra argentina, no la app.

  Dos reglas mandan:

  1. Las monedas de la obra se eligen al crearla y NO se cambian después de que
     haya movimientos. Cambiarlas reinterpretaría plata ya registrada.

  2. Los montos se formatean con el país de LA OBRA, no con el del que mira.
     Si Laura abre la obra desde España, $18.654.600 tiene que seguir leyéndose
     como se lee en Argentina. Formatear con el locale del visitante haría
     parecer que los números cambiaron.
*/

import type { Resultado } from './planes';

const si: Resultado = { ok: true };
const no = (motivo: string, mensaje: string): Resultado => ({ ok: false, motivo, mensaje });

export interface Moneda {
  /** ISO 4217. */
  codigo: string;
  nombre: string;
  /** Cuántos decimales usa de verdad. El peso chileno no usa ninguno. */
  decimales: number;
}

export const MONEDAS: Readonly<Record<string, Moneda>> = {
  ARS: { codigo: 'ARS', nombre: 'Peso argentino', decimales: 2 },
  USD: { codigo: 'USD', nombre: 'Dólar estadounidense', decimales: 2 },
  EUR: { codigo: 'EUR', nombre: 'Euro', decimales: 2 },
  UYU: { codigo: 'UYU', nombre: 'Peso uruguayo', decimales: 2 },
  CLP: { codigo: 'CLP', nombre: 'Peso chileno', decimales: 0 },
  PYG: { codigo: 'PYG', nombre: 'Guaraní', decimales: 0 },
  BOB: { codigo: 'BOB', nombre: 'Boliviano', decimales: 2 },
  BRL: { codigo: 'BRL', nombre: 'Real', decimales: 2 },
  PEN: { codigo: 'PEN', nombre: 'Sol', decimales: 2 },
  COP: { codigo: 'COP', nombre: 'Peso colombiano', decimales: 0 },
  MXN: { codigo: 'MXN', nombre: 'Peso mexicano', decimales: 2 },
};

/** Qué moneda se propone según dónde está la obra. */
const MONEDA_POR_PAIS: Readonly<Record<string, string>> = {
  AR: 'ARS', UY: 'UYU', CL: 'CLP', PY: 'PYG', BO: 'BOB', BR: 'BRL',
  PE: 'PEN', CO: 'COP', MX: 'MXN', US: 'USD',
  ES: 'EUR', IT: 'EUR', FR: 'EUR', DE: 'EUR', PT: 'EUR',
};

/** Cómo se escriben los números en cada país. */
const LOCALE_POR_PAIS: Readonly<Record<string, string>> = {
  AR: 'es-AR', UY: 'es-UY', CL: 'es-CL', PY: 'es-PY', BO: 'es-BO',
  BR: 'pt-BR', PE: 'es-PE', CO: 'es-CO', MX: 'es-MX', US: 'en-US',
  ES: 'es-ES', IT: 'it-IT', FR: 'fr-FR', DE: 'de-DE', PT: 'pt-PT',
};

export const PAIS_POR_DEFECTO = 'AR';

export const esMonedaConocida = (codigo: string): boolean => codigo in MONEDAS;

/*
  ── Por qué los montos son enteros ──────────────────────────────────────

  En la base los montos van en `numeric`. El equivalente en JavaScript no es
  `number` con decimales: sumar 0.1 + 0.2 da 0.30000000000000004, y un libro
  de plata que deriva no sirve para nada.

  Acá los montos son enteros en unidades mínimas. Sumar y restar enteros es
  exacto, y un libro no hace otra cosa. La única multiplicación es la
  cotización, y ahí se redondea una vez, a propósito y a la vista.

  Hasta dónde alcanza: el entero seguro de JavaScript llega a 9.007.199.254.740.991
  centavos, que son noventa billones de pesos. Una obra no se acerca.
*/

/**
 * Dos. Ningún número de la app lleva más decimales: ni un monto, ni una
 * cotización, ni una cantidad de material. La única excepción en toda la base
 * son las coordenadas de la obra, que no son un número que alguien lea sino
 * el pin del mapa.
 */
export const DECIMALES_MAXIMOS = 2;

/**
 * Cuántos decimales trae lo que escribió la persona. Acepta `1234.56`,
 * `"1234,56"` y `"1.234,56"`, que es como se escribe acá.
 */
export function decimalesDe(valor: string | number): number {
  const texto =
    typeof valor === 'number'
      ? String(valor)
      : valor.trim().replace(/\./g, '').replace(',', '.');
  const notacion = texto.match(/e-(\d+)$/i);
  if (notacion) return Number(notacion[1]);
  const punto = texto.indexOf('.');
  return punto === -1 ? 0 : texto.length - punto - 1;
}

/**
 * Lo usa el formulario antes de convertir. Se chequea por separado de
 * `aCentavos` a propósito: `aCentavos` redondea, que es lo que hace falta
 * cuando el número lo propuso la IA desde un audio, pero cuando lo escribió
 * una persona hay que avisarle en vez de cambiárselo sin decir nada.
 */
export function montoEscribible(valor: string | number, moneda: string): Resultado {
  const permitidos = Math.min(MONEDAS[moneda]?.decimales ?? DECIMALES_MAXIMOS, DECIMALES_MAXIMOS);
  const trae = decimalesDe(valor);
  if (trae <= permitidos) return si;
  return no(
    'demasiados_decimales',
    permitidos === 0
      ? `El ${MONEDAS[moneda]?.nombre ?? moneda} no lleva decimales.`
      : `Hasta ${permitidos} decimales.`,
  );
}

/** Monto en unidades mínimas. Entero siempre: 1.234,56 pesos son 123456. */
export type Centavos = number;

export interface Pata {
  moneda: string;
  /** Negativo saca plata de la obra, positivo la mete. Nunca cero. */
  monto: Centavos;
}

const factor = (moneda: string): number => 10 ** (MONEDAS[moneda]?.decimales ?? 2);

/**
 * Pasa lo que escribió la persona a centavos. Acepta `1234.56`, `"1234,56"`
 * y `"1.234,56"`, que es como se escribe acá.
 */
export function aCentavos(valor: string | number, moneda: string): Centavos {
  const n =
    typeof valor === 'number'
      ? valor
      : Number(valor.trim().replace(/\./g, '').replace(',', '.'));
  if (!Number.isFinite(n)) {
    throw new Error(`"${valor}" no es un monto.`);
  }
  return Math.round(n * factor(moneda));
}

/** Vuelve a unidades enteras y decimales, para mostrar. */
export const deCentavos = (c: Centavos, moneda: string): number => c / factor(moneda);

/*
  Lo que da la cotización es una SUGERENCIA para la pantalla, no un valor
  derivado. Las dos patas de un cambio se guardan completas, cada una con lo
  que de verdad entró o salió.

  Si la pata en pesos se calculara desde la de dólares, el redondeo haría que
  el libro no cierre contra el resumen del banco. La persona ve el número
  sugerido, lo corrige si el cambista le dio otra cosa, y se guarda el suyo.
*/
export function montoSugerido(
  montoQueSale: Centavos,
  cotizacion: number,
  monedaQueSale: string,
  monedaQueEntra: string,
): Centavos {
  const unidades = Math.abs(montoQueSale) / factor(monedaQueSale);
  return Math.round(unidades * cotizacion * factor(monedaQueEntra));
}

/*
  La sugerencia sale del país de la OBRA, que ya lo tenemos del buscador de
  direcciones, y no del teléfono del que la crea. Un arquitecto español que
  dirige una obra en Rosario tiene que ver pesos argentinos propuestos.
*/
export function monedaSugerida(paisDeLaObra?: string | null, paisDelDispositivo?: string | null): string {
  const pais = (paisDeLaObra || paisDelDispositivo || PAIS_POR_DEFECTO).toUpperCase();
  return MONEDA_POR_PAIS[pais] ?? 'USD';
}

export const localeDeLaObra = (paisDeLaObra?: string | null): string =>
  LOCALE_POR_PAIS[(paisDeLaObra || PAIS_POR_DEFECTO).toUpperCase()] ?? 'es-AR';

export interface MonedasDeObra {
  principal: string;
  /** `null` cuando la obra lleva una sola moneda. */
  secundaria: string | null;
  /** ISO 3166-1 alfa-2. Decide cómo se escriben los números. */
  pais: string;
}

/*
  Los centavos se muestran cuando los hay.

  Antes no se mostraban nunca, con el argumento de que en una obra nadie mira
  los centavos. Es verdad para los montos redondos, que son casi todos —y por
  eso `$25.050.700` sigue saliendo sin coma—, pero el formulario deja escribir
  `1.234,56` y lo guarda tal cual. Mostrarlo como `$1.235` es enseñar un
  número que no es el que está escrito en el libro.

  En una app cuya promesa es que los números son serios, que la pantalla y la
  base digan lo mismo vale más que ahorrar dos dígitos.
*/
/*
  Un monto, como se escribe.

  El primer parámetro va en UNIDADES —pesos, dólares—, NO en centavos. Se
  llamaba `monto` y eso ya costó un error: en el resto del código la plata se
  maneja en centavos (`aCentavos`, `Centavos`), así que es natural pasarle
  centavos y que todo salga cien veces más grande. `Centavos` es un alias de
  `number`, así que TypeScript no lo puede atajar; el nombre sí.

  Lo que sale de la base ya viene en unidades: `numeric(16,2)` leído con
  `Number()` da 385400, que es lo que esta función quiere.
*/
export function formatear(
  enUnidades: number,
  codigo: string,
  obra: Pick<MonedasDeObra, 'pais'>,
  opciones: { conDecimales?: boolean } = {},
): string {
  const moneda = MONEDAS[codigo];
  const propios = moneda?.decimales ?? 2;
  /*
    `conDecimales` fuerza que salgan aunque sean ceros, para una cotización o
    una columna donde todas las filas tienen que alinear igual. Sin forzarlo,
    salen solo si el número los tiene.
  */
  const tieneCentavos = Number.isFinite(enUnidades) && !Number.isInteger(enUnidades);
  const decimales = opciones.conDecimales || tieneCentavos ? propios : 0;
  const texto = new Intl.NumberFormat(localeDeLaObra(obra.pais), {
    style: 'currency',
    currency: codigo,
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  }).format(enUnidades);
  // Intl mete un espacio duro entre el símbolo y el número; en la planilla molesta.
  return texto.replace(/\u00a0/g, '');
}

export function configuracionValida(principal: string, secundaria: string | null): Resultado {
  if (!esMonedaConocida(principal)) {
    return no('moneda_desconocida', `No conocemos la moneda ${principal}.`);
  }
  if (secundaria === null) return si;
  if (!esMonedaConocida(secundaria)) {
    return no('moneda_desconocida', `No conocemos la moneda ${secundaria}.`);
  }
  if (secundaria === principal) {
    return no(
      'monedas_repetidas',
      'La moneda secundaria tiene que ser distinta de la principal. Si la obra lleva una sola, dejá la secundaria vacía.',
    );
  }
  return si;
}

/*
  Las monedas que lleva la obra. Pide solo las dos y no `MonedasDeObra` entero
  porque el país decide cómo se escriben los números, no cuáles valen: pedirlo
  obligaba a inventar un país en cada lugar que solo quiere la lista.
*/
export const monedasDeLaObra = (o: Pick<MonedasDeObra, 'principal' | 'secundaria'>): string[] =>
  o.secundaria === null ? [o.principal] : [o.principal, o.secundaria];

/*
  Un cambio de moneda saca de una y mete en la otra. Sin segunda moneda no hay
  de dónde sacar, así que el botón no existe.
*/
export const admiteCambioDeMoneda = (o: MonedasDeObra): boolean => o.secundaria !== null;

export function puedeRegistrarCambio(o: MonedasDeObra): Resultado {
  if (admiteCambioDeMoneda(o)) return si;
  return no(
    'obra_de_una_moneda',
    'Esta obra lleva una sola moneda. Para registrar cambios, agregale una segunda desde los datos de la obra.',
  );
}

/** Ninguna pata puede usar una moneda que la obra no tiene configurada. */
export function patasValidas(patas: readonly Pata[], o: MonedasDeObra): Resultado {
  const permitidas = new Set(monedasDeLaObra(o));
  const intrusa = patas.find((p) => !permitidas.has(p.moneda));
  if (!intrusa) return si;
  return no(
    'moneda_ajena_a_la_obra',
    `La obra no lleva ${intrusa.moneda}. Sus monedas son ${monedasDeLaObra(o).join(' y ')}.`,
  );
}

export function puedeCambiarMonedaPrincipal(hayMovimientos: boolean): Resultado {
  if (!hayMovimientos) return si;
  return no(
    'obra_con_movimientos',
    'La obra ya tiene movimientos cargados. Cambiarle la moneda principal reinterpretaría plata ya registrada.',
  );
}

export function puedeQuitarMonedaSecundaria(seUso: boolean): Resultado {
  if (!seUso) return si;
  return no(
    'moneda_en_uso',
    'Hay movimientos en esa moneda. Para sacarla habría que anular esos movimientos primero.',
  );
}

/*
  De centavos al texto que entiende Postgres: "18000000.00".

  Se arma con aritmética de enteros a propósito. `c / 100` da un flotante, y
  `(0.1 + 0.2)` ya muestra por qué eso no se escribe en una columna de plata.
  La división entera y el resto son exactos siempre.

  Del otro lado la columna es `numeric`, que en Postgres es decimal exacto: el
  número viaja como texto y llega sin perder nada.
*/
export function aDecimalSQL(centavos: Centavos, moneda: string): string {
  if (!Number.isSafeInteger(centavos)) {
    throw new Error(`${centavos} no es una cantidad entera de centavos.`);
  }
  const f = factor(moneda);
  const signo = centavos < 0 ? '-' : '';
  const abs = Math.abs(centavos);
  const entero = Math.floor(abs / f);
  if (f === 1) return `${signo}${entero}`;
  const resto = abs % f;
  const anchos = String(f).length - 1;
  return `${signo}${entero}.${String(resto).padStart(anchos, '0')}`;
}

/*
  Los países que la app ofrece hoy, con su nombre para mostrar.

  No es una lista de los países del mundo: es la de los que tienen moneda y
  formato de número configurados acá arriba. Agregar uno es agregarlo en
  `MONEDAS`, `MONEDA_POR_PAIS` y `LOCALE_POR_PAIS`, y recién ahí acá.
*/
export const PAISES: ReadonlyArray<{ codigo: string; nombre: string; zona: string }> = [
  { codigo: 'AR', nombre: 'Argentina', zona: 'America/Argentina/Buenos_Aires' },
  { codigo: 'UY', nombre: 'Uruguay', zona: 'America/Montevideo' },
  { codigo: 'CL', nombre: 'Chile', zona: 'America/Santiago' },
  { codigo: 'PY', nombre: 'Paraguay', zona: 'America/Asuncion' },
  { codigo: 'BO', nombre: 'Bolivia', zona: 'America/La_Paz' },
  /* Brasil y Estados Unidos tienen varias: va la de la ciudad más grande. */
  { codigo: 'BR', nombre: 'Brasil', zona: 'America/Sao_Paulo' },
  { codigo: 'PE', nombre: 'Perú', zona: 'America/Lima' },
  { codigo: 'CO', nombre: 'Colombia', zona: 'America/Bogota' },
  { codigo: 'MX', nombre: 'México', zona: 'America/Mexico_City' },
  { codigo: 'US', nombre: 'Estados Unidos', zona: 'America/New_York' },
  { codigo: 'ES', nombre: 'España', zona: 'Europe/Madrid' },
  { codigo: 'IT', nombre: 'Italia', zona: 'Europe/Rome' },
  { codigo: 'FR', nombre: 'Francia', zona: 'Europe/Paris' },
  { codigo: 'DE', nombre: 'Alemania', zona: 'Europe/Berlin' },
  { codigo: 'PT', nombre: 'Portugal', zona: 'Europe/Lisbon' },
];

/*
  Qué día es, para quien está en la obra.

  Esto existe por un error que llegó hasta una pantalla: una tarea dada por
  hecha a las 21:30 en Argentina se mostraba al día siguiente. El motivo es que
  la base guarda `timestamptz` y `toISOString()` devuelve UTC, donde esas
  21:30 ya son las 00:30 del día que viene.

  No es un detalle de presentación. En una obra se discute "esto lo terminamos
  el martes" y el registro tiene que decir martes.

  'en-CA' no es un capricho: es el único locale común que formatea la fecha
  como AAAA-MM-DD, que es justo lo que la base y el resto del código esperan.
*/
export function diaEn(momento: Date, pais: string): string {
  const zona = PAISES.find((p) => p.codigo === pais)?.zona;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zona ?? 'UTC',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(momento);
}

/*
  Una fecha de la base, como la lee alguien en Argentina.

  La base guarda `date`, que es un día sin hora y sin huso: "2026-12-23" es el
  23 de diciembre, y nada más. Por eso NO se pasa por `new Date(texto)`: eso lo
  lee como medianoche UTC, y en Argentina —tres horas atrás— medianoche UTC del
  23 es el 22 a las nueve de la noche. El gasto de hoy aparecería como de ayer.

  Se parte el texto y listo. No hay zona horaria que resolver porque no hay
  hora.

  `hoy` NO tiene valor por defecto a propósito. Ponerle `new Date()` haría que
  una función pura lea el reloj en silencio: los tests se vuelven frágiles —el
  mismo test pasa hoy y falla el 1 de enero— y Next 16 directamente se niega a
  prerenderizar una página que lo llame, porque el valor cambia entre renders.

  Sin `hoy`, la fecha sale entera: "23/12/2026", que no se malinterpreta nunca.
  Con `hoy`, se guarda el año cuando es el corriente, que en una lista densa es
  ruido. La impureza es opcional y la pide quien la necesita.
*/
export function formatearFecha(fecha: string, hoy?: Date): string {
  const partes = /^(\d{4})-(\d{2})-(\d{2})/.exec(fecha);
  if (!partes) return fecha;

  const [, anio, mes, dia] = partes;
  if (!hoy) return `${dia}/${mes}/${anio}`;
  return Number(anio) === hoy.getFullYear() ? `${dia}/${mes}` : `${dia}/${mes}/${anio}`;
}
