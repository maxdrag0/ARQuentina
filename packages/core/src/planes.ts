/*
  Los límites del plan y qué pasa cuando alguien deja de pagar.

  Dos reglas mandan acá y conviene tenerlas a la vista:

  1. El límite cuenta las obras ACTIVAS donde sos administrador, no las que
     creaste. Si contara las creadas se escapa por la promoción: alguien crea
     sus obras gratis y después lo nombran administrador de otras.

  2. Nada se reactiva solo. Una obra congelada vuelve únicamente si el usuario
     la elige, de a una. Sin eso, archivar una obra descongelaría otra y la
     cosa se prende y se apaga sola.
*/

export type CodigoPlan = 'gratis' | 'pago';
export type RolObra = 'admin' | 'miembro';

/** `null` en un tope significa sin límite. */
export interface Plan {
  codigo: CodigoPlan;
  maxObrasAdministradas: number | null;
  maxMiembrosPorObra: number | null;
  maxAdminsPorObra: number | null;
  importacionesPorMes: number | null;
  audio: boolean;
  botCompleto: boolean;
}

export interface Obra {
  id: string;
  creadaEn: Date;
  archivadaEn: Date | null;
}

export interface Membresia {
  obraId: string;
  usuarioId: string;
  rol: RolObra;
  /** Con fecha, la administración está congelada: se ve todo, no se escribe nada. */
  adminSuspendidoEn: Date | null;
  /** Cuándo se trajo esta obra de vuelta. Bloquea el lugar por DIAS_DE_ESPERA. */
  slotTomadoEn: Date | null;
}

export type Resultado =
  | { ok: true }
  | { ok: false; motivo: string; mensaje: string };

const si: Resultado = { ok: true };
const no = (motivo: string, mensaje: string): Resultado => ({ ok: false, motivo, mensaje });

/*
  Los valores de acá son el respaldo. Los de verdad salen de la tabla `planes`,
  que el panel de soporte puede editar para probar otro límite sin un deploy.
*/
export const PLANES_POR_DEFECTO: Record<CodigoPlan, Plan> = {
  gratis: {
    codigo: 'gratis',
    maxObrasAdministradas: 2,
    maxMiembrosPorObra: 3,
    maxAdminsPorObra: 1,
    importacionesPorMes: 3,
    audio: false,
    botCompleto: false,
  },
  pago: {
    codigo: 'pago',
    maxObrasAdministradas: null,
    maxMiembrosPorObra: null,
    maxAdminsPorObra: null,
    importacionesPorMes: 200,
    audio: true,
    botCompleto: true,
  },
};

export const limites = (codigo: CodigoPlan): Plan => PLANES_POR_DEFECTO[codigo];

/** Después de traer una obra de vuelta, ese lugar no se puede volver a usar por este tiempo. */
export const DIAS_DE_ESPERA = 30;

const DIA = 24 * 60 * 60 * 1000;
const diasEntre = (desde: Date, hasta: Date) => Math.floor((hasta.getTime() - desde.getTime()) / DIA);

/*
  El rol guardado sigue diciendo 'admin' cuando está suspendido: así la obra no
  queda huérfana y volver a pagar la reactiva sin tocar nada. Lo que manda para
  decidir es esto.
*/
export const esAdminEfectivo = (m: Membresia | undefined | null): boolean =>
  !!m && m.rol === 'admin' && m.adminSuspendidoEn === null;

/** Lo que cuenta para el límite: obras activas con administración efectiva. */
export function obrasAdministradas(
  membresias: readonly Membresia[],
  obras: readonly Obra[],
  usuarioId: string,
): number {
  const activas = new Set(obras.filter((o) => o.archivadaEn === null).map((o) => o.id));
  return membresias.filter(
    (m) => m.usuarioId === usuarioId && esAdminEfectivo(m) && activas.has(m.obraId),
  ).length;
}

const hayLugar = (plan: Plan, administradas: number) =>
  plan.maxObrasAdministradas === null || administradas < plan.maxObrasAdministradas;

export function puedeCrearObra(plan: Plan, administradas: number): Resultado {
  if (hayLugar(plan, administradas)) return si;
  return no(
    'limite_obras',
    `Administrás ${administradas} obras y el plan ${plan.codigo} llega hasta ${plan.maxObrasAdministradas}. ` +
      'Archivá una obra terminada para liberar un lugar, o ampliá tu plan desde tu cuenta en la web.',
  );
}

/*
  El que cierra el agujero. Se mira el plan y el contador DEL OTRO, no los de
  quien nombra: si no, alguien con plan pago reparte administraciones a cuentas
  gratis y el límite no existe.
*/
export function puedePromoverAAdmin(
  nombre: string,
  planDelOtro: Plan,
  administradasDelOtro: number,
): Resultado {
  if (hayLugar(planDelOtro, administradasDelOtro)) return si;
  return no(
    'limite_obras_del_otro',
    `${nombre} ya administra ${administradasDelOtro} obras con el plan ${planDelOtro.codigo}. ` +
      'Puede entrar a esta obra como miembro, o pasar a plan pago.',
  );
}

/*
  Cuánta gente entra a una obra.

  El número estaba en la tabla de planes y no lo miraba nadie: una obra del
  plan gratis podía tener veinte miembros. Se cuenta la gente que ya está más
  las invitaciones sin usar, porque si no el tope se saltea mandando cinco
  links de una y esperando.

  Se mira el plan de quien invita. Una obra puede tener más de un
  administrador con planes distintos, y el que paga es el que amplía: la
  alternativa sería que el plan de un tercero le abra la puerta a esta obra.
*/
export function puedeSumarGente(
  plan: Plan,
  miembros: number,
  invitacionesAbiertas: number,
): Resultado {
  const ocupados = miembros + invitacionesAbiertas;
  if (plan.maxMiembrosPorObra === null || ocupados < plan.maxMiembrosPorObra) return si;
  return no(
    'limite_miembros',
    `En esta obra ya hay ${ocupados} ${ocupados === 1 ? 'lugar ocupado' : 'lugares ocupados'} y el plan ` +
      `${plan.codigo} llega hasta ${plan.maxMiembrosPorObra}. Dando de baja una invitación sin usar ` +
      'se libera un lugar, o se amplía el plan desde tu cuenta en la web.',
  );
}

/*
  Cuántos administradores tiene una obra.

  Es distinto del límite de obras por persona: ese mira cuántas administra el
  otro, este mira cuántos hay acá adentro. Los dos tienen que dar, y hasta
  ahora solo se controlaba el primero.
*/
export function puedeSumarAdmin(plan: Plan, adminsDeLaObra: number): Resultado {
  if (plan.maxAdminsPorObra === null || adminsDeLaObra < plan.maxAdminsPorObra) return si;
  return no(
    'limite_admins',
    `Esta obra ya tiene ${adminsDeLaObra} ` +
      `${adminsDeLaObra === 1 ? 'administrador' : 'administradores'} y el plan ${plan.codigo} ` +
      'llega hasta ' + plan.maxAdminsPorObra + '. Ampliá tu plan desde tu cuenta en la web.',
  );
}

/*
  El cupo de la IA.

  Interpretar una lista escrita a mano y leer una factura de una foto son las
  dos cosas que le cuestan plata a ARQuentina cada vez que alguien las usa.
  El número estaba en la tabla de planes desde el principio y no lo controlaba
  nadie: con la clave de Gemini activa, una cuenta gratis podía gastar sin
  techo. Se cuenta por cuenta y por mes de calendario.
*/
export function puedeInterpretar(plan: Plan, usadasEsteMes: number): Resultado {
  if (plan.importacionesPorMes === null || usadasEsteMes < plan.importacionesPorMes) return si;
  return no(
    'limite_interpretaciones',
    `Este mes ya usaste las ${plan.importacionesPorMes} interpretaciones del plan ${plan.codigo}. ` +
      'Podés cargar la lista a mano o con la planilla, que no tienen límite, o ampliar tu plan ' +
      'desde tu cuenta en la web.',
  );
}

export function puedeTomarElSlot(m: Membresia, ahora: Date): Resultado {
  if (m.slotTomadoEn === null) return si;
  const pasados = diasEntre(m.slotTomadoEn, ahora);
  if (pasados >= DIAS_DE_ESPERA) return si;
  const faltan = DIAS_DE_ESPERA - pasados;
  return no(
    'slot_en_espera',
    `Esta obra se trajo de vuelta hace ${pasados} días. Se puede volver a mover en ${faltan}.`,
  );
}

export interface ResultadoDeBaja {
  conservadas: string[];
  suspendidas: string[];
}

/*
  Al bajar de plan se conservan las obras MÁS VIEJAS por fecha de creación.
  Es el criterio menos discutible: no depende de cuánto se usó ni de cuánta
  plata tiene adentro, y el usuario puede predecirlo sin que se lo expliquen.
*/
export function suspenderPorBajaDePlan(
  membresias: readonly Membresia[],
  obras: readonly Obra[],
  usuarioId: string,
  planNuevo: Plan,
): ResultadoDeBaja {
  const tope = planNuevo.maxObrasAdministradas;
  if (tope === null) return { conservadas: [], suspendidas: [] };

  const porId = new Map(obras.map((o) => [o.id, o]));
  const candidatas = membresias
    .filter((m) => m.usuarioId === usuarioId && esAdminEfectivo(m))
    .map((m) => ({ m, obra: porId.get(m.obraId) }))
    .filter((x): x is { m: Membresia; obra: Obra } => !!x.obra && x.obra.archivadaEn === null)
    .sort((a, b) => a.obra.creadaEn.getTime() - b.obra.creadaEn.getTime());

  return {
    conservadas: candidatas.slice(0, tope).map((x) => x.obra.id),
    suspendidas: candidatas.slice(tope).map((x) => x.obra.id),
  };
}

/** Volver a pagar descongela todo de una vez. */
export function levantarSuspensiones(
  membresias: readonly Membresia[],
  usuarioId: string,
): string[] {
  return membresias
    .filter((m) => m.usuarioId === usuarioId && m.rol === 'admin' && m.adminSuspendidoEn !== null)
    .map((m) => m.obraId);
}

/*
  Una obra activa nunca se queda sin administrador: si el último se baja, no
  queda nadie que pueda cargar un movimiento y la obra se muere en silencio.
*/
export function puedeBajarDeAdmin(
  membresias: readonly Membresia[],
  obraId: string,
  usuarioId: string,
): Resultado {
  const efectivos = membresias.filter((m) => m.obraId === obraId && esAdminEfectivo(m));
  const esElUnico = efectivos.length === 1 && efectivos[0]?.usuarioId === usuarioId;
  if (!esElUnico) return si;
  return no(
    'ultimo_administrador',
    'Es el único administrador de la obra. Nombrá a otro antes de sacarlo.',
  );
}

// ──────────────────────────────────────────── cuentas normales y de cortesía

/*
  Dos clases de cuenta:

    normal     sujeta al ciclo de pago. Arranca con un mes de plan pago y
               después queda en gratis salvo que pague.
    cortesia   siempre tiene todas las funciones, pague o no. No vence, no se
               corrobora pago, nada la baja de plan. La da soporte a mano para
               que alguien pruebe la app.
*/
export type TipoCuenta = 'normal' | 'cortesia';

/** El mes de regalo con el que arranca todo el que se registra. */
export const DIAS_DE_PRUEBA = 30;

export interface Cuenta {
  id: string;
  tipoCuenta: TipoCuenta;
  plan: CodigoPlan;
  /** Cuándo se termina el plan pago. En una cuenta de cortesía se ignora. */
  planHasta: Date | null;
  creadoEn: Date;
}

const sumarDias = (desde: Date, dias: number): Date =>
  new Date(desde.getTime() + dias * 24 * 60 * 60 * 1000);

/**
 * Qué plan corre de verdad ahora mismo.
 *
 * Es lo que hay que mirar, no `cuenta.plan`: una cuenta con plan pago y
 * `planHasta` vencido está en gratis aunque la columna diga otra cosa.
 */
export function planEfectivo(cuenta: Cuenta, ahora: Date): CodigoPlan {
  if (cuenta.tipoCuenta === 'cortesia') return 'pago';
  if (cuenta.plan !== 'pago') return 'gratis';
  if (!cuenta.planHasta) return 'gratis';
  return cuenta.planHasta > ahora ? 'pago' : 'gratis';
}

export const limitesDe = (cuenta: Cuenta, ahora: Date): Plan =>
  limites(planEfectivo(cuenta, ahora));

/** Los datos de plan con los que nace una cuenta: un mes de pago. */
export function nuevaCuenta(ahora: Date): Pick<Cuenta, 'tipoCuenta' | 'plan' | 'planHasta'> {
  return { tipoCuenta: 'normal', plan: 'pago', planHasta: sumarDias(ahora, DIAS_DE_PRUEBA) };
}

export const esCortesia = (cuenta: Cuenta): boolean => cuenta.tipoCuenta === 'cortesia';

/** Está en el mes de regalo: plan pago, pero todavía no pagó nada. */
export function enPrueba(cuenta: Cuenta, ahora: Date): boolean {
  if (cuenta.tipoCuenta !== 'normal' || cuenta.plan !== 'pago' || !cuenta.planHasta) return false;
  if (cuenta.planHasta <= ahora) return false;
  return cuenta.planHasta <= sumarDias(cuenta.creadoEn, DIAS_DE_PRUEBA);
}

/** Cuántos días le quedan de prueba. `null` si no está en prueba. */
export function diasDePruebaQueQuedan(cuenta: Cuenta, ahora: Date): number | null {
  if (!enPrueba(cuenta, ahora)) return null;
  const ms = cuenta.planHasta!.getTime() - ahora.getTime();
  return Math.max(0, Math.ceil(ms / (24 * 60 * 60 * 1000)));
}

/*
  La que de verdad paga. Para las métricas del panel.

  La cortesía NO cuenta, y es importante: si contara, el número de conversión
  mentiría, y ese número es justo el que hace falta para poner el precio.
  La prueba tampoco cuenta hasta que no pague.
*/
export function pagaDeVerdad(cuenta: Cuenta, ahora: Date): boolean {
  return (
    cuenta.tipoCuenta === 'normal' &&
    planEfectivo(cuenta, ahora) === 'pago' &&
    !enPrueba(cuenta, ahora)
  );
}

/** Soporte le da la cortesía: todas las funciones, sin vencimiento. */
export const darCortesia = (cuenta: Cuenta): Cuenta => ({
  ...cuenta,
  tipoCuenta: 'cortesia',
  plan: 'pago',
  planHasta: null,
});

/**
 * Soporte se la saca. Vuelve a ser una cuenta normal en gratis, y a partir de
 * ahí le corre todo lo que le corre a cualquiera: si administra más obras que
 * las que el plan gratis permite, hay que suspender las que sobran con
 * `suspenderPorBajaDePlan`.
 */
export const quitarCortesia = (cuenta: Cuenta): Cuenta => ({
  ...cuenta,
  tipoCuenta: 'normal',
  plan: 'gratis',
  planHasta: null,
});

/** Soporte le extiende el plan pago sin cobrar, hasta una fecha. */
export const extenderPlanPago = (cuenta: Cuenta, hasta: Date): Cuenta => ({
  ...cuenta,
  tipoCuenta: 'normal',
  plan: 'pago',
  planHasta: hasta,
});
