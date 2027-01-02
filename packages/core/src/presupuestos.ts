/*
  Los presupuestos del arquitecto: lo que algo va a costar.

  No confundir con el dinero disponible de la obra, que es plata que se movió y
  vive en el libro de movimientos. Un presupuesto es una promesa —plomería
  2.300.000— y por eso no entra al libro ni toca ningún saldo de la obra.

  Acá están las reglas que la base impone con restricciones y triggers
  (migración 013), escritas en TypeScript y testeadas sin base de datos. Igual
  que `movimientos.ts`: la plata se prueba antes de escribirse.
*/

import type { Resultado } from './planes';
import {
  monedasDeLaObra,
  type Centavos,
  type MonedasDeObra,
} from './monedas';

const si: Resultado = { ok: true };
const no = (motivo: string, mensaje: string): Resultado => ({ ok: false, motivo, mensaje });

/*
    original     → lo que se presupuestó al principio. Uno solo.
    ajuste       → un adicional (positivo) o una quita (negativo).
    pagado_antes → lo que ya estaba pagado al cargarlo acá. No cambia el costo,
                   baja el saldo.
*/
export type TipoRenglon = 'original' | 'ajuste' | 'pagado_antes';

export interface Renglon {
  id: string;
  tipo: TipoRenglon;
  /** Centavos enteros, como toda la plata de la app. */
  monto: Centavos;
  motivo: string;
  fecha: string;
  anuladoEn?: string | null;
}

export interface Presupuesto {
  id: string;
  nombre: string;
  moneda: string;
  visibleParaTodos: boolean;
  renglones: readonly Renglon[];
  /**
   * Lo que descontaron los egresos imputados, en positivo. Sale de la vista
   * `presupuesto_saldos`, no se guarda en ninguna columna.
   */
  imputado: Centavos;
}

/** Los mismos topes que impone la base. Están acá para poder decirlos con palabras. */
export const NOMBRE_MAXIMO = 120;
export const MOTIVO_MAXIMO = 300;

// ──────────────────────────────────────────────────────────── quién ve

/*
  El permiso es de cada presupuesto, no de la obra.

  Eso es lo que hace que se le pueda mostrar plomería al cliente y esconderle
  los honorarios. Si fuera de la obra, o ve todo o no ve nada, y el caso que
  importa —los honorarios— se quedaría sin cubrir.
*/
export interface Visibilidad {
  /** Quién creó la obra. El único que los administra. */
  creadorDeLaObra: string;
  visibleParaTodos: boolean;
  /** A quiénes se lo mostró a mano. */
  accesos: readonly string[];
}

export function vePresupuesto(v: Visibilidad, usuarioId: string, esMiembro: boolean): boolean {
  // Estar en la obra es la primera puerta, incluso para los abiertos a todos:
  // "todos" quiere decir todos los de la obra, no cualquiera con el link.
  if (!esMiembro) return false;
  if (usuarioId === v.creadorDeLaObra) return true;
  if (v.visibleParaTodos) return true;
  return v.accesos.includes(usuarioId);
}

/** Crear, editar y cargar adicionales es solo del creador de la obra. */
export const administraPresupuestos = (creadorDeLaObra: string, usuarioId: string): boolean =>
  creadorDeLaObra === usuarioId;

// ─────────────────────────────────────────────────────────────── plata

const vivos = (renglones: readonly Renglon[]): readonly Renglon[] =>
  renglones.filter((r) => !r.anuladoEn);

const sumar = (renglones: readonly Renglon[]): Centavos =>
  renglones.reduce((total, r) => total + r.monto, 0);

/** Lo que el presupuesto dice que cuesta hoy: el original más los ajustes. */
export const costoDe = (renglones: readonly Renglon[]): Centavos =>
  sumar(vivos(renglones).filter((r) => r.tipo === 'original' || r.tipo === 'ajuste'));

/** Lo que ya estaba pagado cuando se cargó el presupuesto en la app. */
export const pagadoAntesDe = (renglones: readonly Renglon[]): Centavos =>
  sumar(vivos(renglones).filter((r) => r.tipo === 'pagado_antes'));

/** Todo lo pagado: lo de antes más lo que descontaron los egresos. */
export const pagadoDe = (p: Presupuesto): Centavos => pagadoAntesDe(p.renglones) + p.imputado;

/*
  Lo que queda.

  Puede quedar en negativo y la pantalla lo muestra en rojo, igual que la caja
  de la obra. En una obra se paga de más y después se negocia el adicional; un
  número que se niega a ser negativo esconde justo eso.
*/
export const saldoDe = (p: Presupuesto): Centavos => costoDe(p.renglones) - pagadoDe(p);

/*
  Qué parte del presupuesto ya se pagó. Null si no tiene costo cargado: sobre
  cero no hay porcentaje que calcular.

  Puede pasar de 100 y no se recorta, por lo mismo que el saldo puede ser
  negativo.
*/
export function porcentajeUsado(p: Presupuesto): number | null {
  const costo = costoDe(p.renglones);
  if (costo === 0) return null;
  return Math.round((pagadoDe(p) / costo) * 100);
}

// ──────────────────────────────────────────────────────────── resumen

export interface ResumenDeMoneda {
  moneda: string;
  cuantos: number;
  costo: Centavos;
  saldo: Centavos;
}

/*
  El resumen que va en la tarjeta de la caja, una línea por moneda.

  No hay total combinado, por la misma razón que no lo hay en los saldos de la
  obra: sumar pesos y dólares da un número que no existe, y convertirlos obliga
  a elegir una cotización que cambia todos los días.
*/
export function resumir(presupuestos: readonly Presupuesto[]): ResumenDeMoneda[] {
  const porMoneda = new Map<string, ResumenDeMoneda>();
  for (const p of presupuestos) {
    const r = porMoneda.get(p.moneda) ?? { moneda: p.moneda, cuantos: 0, costo: 0, saldo: 0 };
    r.cuantos += 1;
    r.costo += costoDe(p.renglones);
    r.saldo += saldoDe(p);
    porMoneda.set(p.moneda, r);
  }
  return [...porMoneda.values()].sort((a, b) => a.moneda.localeCompare(b.moneda));
}

// ───────────────────────────────────────────────────────────── validar

export interface PresupuestoNuevo {
  nombre: string;
  moneda: string;
  /** Lo que cuesta, en centavos. */
  costo: Centavos;
  /** Lo que queda por pagar. Igual al costo salvo que ya se haya pagado algo. */
  saldo: Centavos;
}

export function validarPresupuestoNuevo(
  datos: PresupuestoNuevo,
  /* Solo las monedas: el país decide cómo se escriben los números, no si valen. */
  obra: Pick<MonedasDeObra, 'principal' | 'secundaria'>,
): Resultado {
  if (!datos.nombre.trim()) {
    return no('sin_nombre', 'Poné de qué es el presupuesto: plomería, honorarios, lo que sea.');
  }
  if (datos.nombre.length > NOMBRE_MAXIMO) {
    return no(
      'nombre_muy_largo',
      `El nombre es muy largo (${datos.nombre.length} caracteres, el máximo son ${NOMBRE_MAXIMO}).`,
    );
  }

  if (!monedasDeLaObra(obra).includes(datos.moneda)) {
    return no(
      'moneda_ajena_a_la_obra',
      `La obra no lleva ${datos.moneda}. Sus monedas son ${monedasDeLaObra(obra).join(' y ')}.`,
    );
  }

  if (!Number.isInteger(datos.costo) || !Number.isInteger(datos.saldo)) {
    return no('monto_no_entero', 'Los montos van en centavos enteros.');
  }
  if (datos.costo <= 0) {
    return no('costo_cero', 'Un presupuesto de cero no es un presupuesto.');
  }
  if (datos.saldo < 0) {
    return no('saldo_negativo', 'Lo que queda no puede ser menos que cero.');
  }
  /*
    Si quedara más de lo que cuesta, lo ya pagado sería negativo: plata que
    volvió de un presupuesto donde nunca entró. Lo que se quiso escribir,
    seguramente, es un costo más alto.
  */
  if (datos.saldo > datos.costo) {
    return no(
      'saldo_mayor_al_costo',
      'Lo que queda no puede ser más que el costo. Si ya se pagó de más, cargá el adicional.',
    );
  }
  return si;
}

export function validarRenglon(r: {
  tipo: TipoRenglon;
  monto: Centavos;
  motivo: string;
}): Resultado {
  if (!r.motivo.trim()) {
    return no('sin_motivo', 'Decí de qué es. Queda escrito en el presupuesto.');
  }
  if (r.motivo.length > MOTIVO_MAXIMO) {
    return no(
      'motivo_muy_largo',
      `El motivo es muy largo (${r.motivo.length} caracteres, el máximo son ${MOTIVO_MAXIMO}).`,
    );
  }
  if (!Number.isInteger(r.monto)) {
    return no('monto_no_entero', 'Los montos van en centavos enteros.');
  }
  if (r.monto === 0) {
    return no('monto_cero', 'Un renglón de cero no dice nada.');
  }
  // Un original y un pago son plata que existió. Solo un ajuste puede restar.
  if (r.tipo !== 'ajuste' && r.monto < 0) {
    return no('signo_al_reves', 'Ese monto va en positivo.');
  }
  return si;
}

/*
  Si un egreso puede descontarse de este presupuesto.

  La moneda tiene que ser la misma. Restarle dólares a un presupuesto en pesos
  obligaría a elegir una cotización, y el número que saliera no sería ni lo que
  se presupuestó ni lo que se pagó.

  Que pase del saldo NO es un error: se descuenta igual y el presupuesto queda
  en negativo. Esa es la señal de que hace falta un adicional.
*/
export function puedeImputar(p: Presupuesto, monedaDelEgreso: string): Resultado {
  if (monedaDelEgreso !== p.moneda) {
    return no(
      'otra_moneda',
      `"${p.nombre}" está en ${p.moneda} y este egreso en ${monedaDelEgreso}. Solo se descuenta de un presupuesto en la misma moneda.`,
    );
  }
  return si;
}

// ─────────────────────────────────────────────────────────── etiquetas

/*
  Cómo se llama un renglón en la pantalla. Un ajuste no lleva dos valores en el
  enum porque el signo ya dice cuál es: lo que sube es un adicional y lo que
  baja es una quita.
*/
export function rotuloDelRenglon(r: Pick<Renglon, 'tipo' | 'monto'>): string {
  if (r.tipo === 'original') return 'Presupuesto original';
  if (r.tipo === 'pagado_antes') return 'Pagado antes de cargarlo acá';
  return r.monto > 0 ? 'Adicional' : 'Quita';
}

/** Lo que dice la pantalla sobre quién ve un presupuesto. */
export function rotuloDeVisibilidad(p: {
  visibleParaTodos: boolean;
  accesos: readonly string[];
}): string {
  if (p.visibleParaTodos) return 'Lo ven todos los de la obra';
  if (p.accesos.length === 0) return 'Solo vos';
  return p.accesos.length === 1 ? 'Vos y una persona más' : `Vos y ${p.accesos.length} personas más`;
}

