/*
  Quién puede hacer qué dentro de una obra.

  Esta tabla se escribe una sola vez y la usan la API, la web y el celular. La
  interfaz esconde lo que no se puede hacer; la API lo rechaza igual, porque
  esconder un botón no es un permiso.
*/

import { esAdminEfectivo, type Membresia, type Plan, type Resultado } from './planes';

export type Accion =
  | 'ver'
  | 'cargarMovimiento'
  | 'anularMovimiento'
  | 'crearTareaOMaterial'
  | 'cerrarTarea'
  | 'marcarMaterialComprado'
  | 'importar'
  | 'importarAudio'
  | 'invitar'
  | 'nombrarAdmin'
  | 'archivarObra'
  | 'administrarPresupuestos'
  | 'botConsultar'
  | 'botEscribir';

export interface Contexto {
  /** Sin membresía, la persona no está en la obra. */
  membresia: Membresia | null;
  plan: Plan;
  /** Solo quien creó la obra la archiva. */
  esCreador: boolean;
}

const si: Resultado = { ok: true };
const no = (motivo: string, mensaje: string): Resultado => ({ ok: false, motivo, mensaje });

const FUERA = no('no_es_de_la_obra', 'No estás en esta obra.');
const CONGELADA = no(
  'administracion_suspendida',
  'Esta obra está congelada porque tu plan no llega a administrarla. Se puede ver entera; para volver a cargar cosas, ampliá tu plan o traela de vuelta desde tus obras.',
);
const SOLO_ADMIN = no(
  'solo_administradores',
  'Solo quien administra la obra puede hacer esto.',
);

/*
  Leer no se le niega a nadie que esté adentro, ni siquiera con la
  administración congelada. El cliente tiene que seguir viendo su obra aunque
  el arquitecto haya dejado de pagarnos: la obra es suya tanto como de él.
*/
const LECTURA: ReadonlySet<Accion> = new Set<Accion>(['ver', 'botConsultar']);

export function puede(accion: Accion, ctx: Contexto): Resultado {
  const { membresia: m, plan } = ctx;

  if (!m) return FUERA;
  if (LECTURA.has(accion)) return si;

  // Todo lo demás es escritura y pide administración efectiva.
  if (m.rol !== 'admin') return SOLO_ADMIN;
  if (!esAdminEfectivo(m)) return CONGELADA;

  switch (accion) {
    /*
      Los presupuestos son del creador de la obra, no de quien la administra.
      Un administrador invitado no los crea ni les carga adicionales, y sin
      acceso dado a mano tampoco los ve. El permiso de ver es de cada
      presupuesto y vive en presupuestos.ts: acá solo está el de administrar,
      que es de la obra entera.
    */
    case 'administrarPresupuestos':
      return ctx.esCreador
        ? si
        : no(
            'solo_quien_la_creo',
            'Los presupuestos son de quien creó la obra. Pedile que te dé acceso.',
          );

    case 'archivarObra':
      return ctx.esCreador
        ? si
        : no('solo_quien_la_creo', 'Solo quien creó la obra puede archivarla.');

    case 'importarAudio':
      return plan.audio
        ? si
        : no('audio_es_pago', 'Importar audios está en el plan pago. Podés pegar la lista escrita.');

    case 'botEscribir':
      return plan.botCompleto
        ? si
        : no(
            'bot_es_pago',
            'Cargar cosas por WhatsApp está en el plan pago. Podés preguntarle al bot cuánto queda y qué falta hacer.',
          );

    default:
      return si;
  }
}

export const puedeEscribirEnLaObra = (ctx: Contexto): boolean =>
  puede('cargarMovimiento', ctx).ok;
