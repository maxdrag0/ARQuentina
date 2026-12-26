/*
  Las cookies de ARQuentina, todas, en un solo archivo.

  Son dos clases y ninguna sirve para seguir a nadie:

  1. Las NECESARIAS son las de Clerk, que son la sesión. Sin esas no hay forma
     de saber quién está mirando la pantalla, así que no se pueden rechazar:
     rechazarlas es cerrar sesión. No se piden permiso porque no hay nada que
     permitir — la Ley 25.326 y el RGPD las dejan afuera del consentimiento
     justamente por eso.

  2. Las de PREFERENCIAS guardan cómo dejaste una pantalla: qué filtro tenías
     puesto en tareas, en materiales, y si estabas mirando los movimientos
     anulados. Esas sí se piden, porque sin ellas la app funciona igual: lo
     único que pasa es que cada pantalla vuelve a arrancar como la primera vez.

  No hay analítica, no hay publicidad, no hay cookies de terceros fuera de la
  sesión. Si algún día las hay, se agregan acá y se vuelve a pedir permiso:
  cambiar lo que una cookie hace sin volver a preguntar es la forma más común
  de que un banner de cookies sea mentira.
*/

/** La respuesta de la persona. Mientras no esté, no se escribe preferencia alguna. */
export const COOKIE_DECISION = 'arq_cookies';

/** Las preferencias en sí. Solo existe si la decisión fue `todas`. */
export const COOKIE_PREFERENCIAS = 'arq_pref';

/*
  Un año. Es largo para una cookie, y acá está bien: preguntar de nuevo cada
  mes no protege a nadie, molesta. Lo que importa es que se pueda cambiar
  cuando se quiera, y eso vive en la pantalla de la cuenta.
*/
export const DURACION = 60 * 60 * 24 * 365;

export type Decision = 'todas' | 'necesarias';

/** Lo que se guarda. Todo opcional: una preferencia que nunca se tocó no está. */
export interface Preferencias {
  /** El filtro de la pantalla de tareas. */
  tareas?: 'pendientes' | 'terminadas' | 'todas';
  /** El filtro de la pantalla de materiales. */
  materiales?: 'pendientes' | 'comprados';
  /** Si se estaban mirando los movimientos anulados. */
  anulados?: boolean;
}

/*
  Leer sin confiar.

  El contenido de una cookie lo escribe el navegador, así que puede llegar
  cualquier cosa: texto que no es JSON, un filtro que no existe, un número
  donde iba un booleano. Nada de esto decide permisos —es qué pestaña mostrar—
  pero un valor raro que pasa de largo termina en un `undefined` tres
  componentes más abajo. Lo que no se entiende, no está.
*/
export function leerPreferencias(crudo: string | undefined): Preferencias {
  if (!crudo) return {};

  let dato: unknown;
  try {
    dato = JSON.parse(crudo);
  } catch {
    return {};
  }
  if (!dato || typeof dato !== 'object') return {};

  const d = dato as Record<string, unknown>;
  const prefs: Preferencias = {};

  if (d.tareas === 'pendientes' || d.tareas === 'terminadas' || d.tareas === 'todas') {
    prefs.tareas = d.tareas;
  }
  if (d.materiales === 'pendientes' || d.materiales === 'comprados') {
    prefs.materiales = d.materiales;
  }
  if (typeof d.anulados === 'boolean') prefs.anulados = d.anulados;

  return prefs;
}
