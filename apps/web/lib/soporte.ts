/*
  Quién puede entrar al panel de soporte, y con qué frescura.

  El permiso vive en el token de Clerk, que viene firmado, y no en una
  columna nuestra. La diferencia importa: una columna `es_soporte` se puede
  escribir desde cualquier update mal escrito, desde una migración apurada o
  desde una inyección; un claim del token solo lo puede poner Clerk, con su
  clave. El panel ve las cuentas, las obras y los planes de todo el mundo, así
  que el permiso tiene que ser lo más difícil de falsificar que tengamos.

  Encima del permiso va el tiempo: el segundo factor tiene que haberse hecho
  hace menos de 12 horas. Una sesión robada de una máquina que quedó abierta
  sirve para entrar a las obras de esa persona, pero no al panel.
*/

import { auth, currentUser } from '@clerk/nextjs/server';

/** Doce horas, en minutos, que es la unidad en la que Clerk informa la edad. */
export const FRESCURA_MAXIMA = 12 * 60;

export interface QuienEsDeSoporte {
  email: string;
  /** Hace cuántos minutos pasó el segundo factor. */
  minutosDesdeElSegundoFactor: number;
}

export type Acceso =
  | { ok: true; quien: QuienEsDeSoporte }
  | { ok: false; porque: 'sin_sesion' | 'no_es_soporte' | 'sin_segundo_factor' | 'vencido' };

/**
 * Decide si quien mira puede usar el panel.
 *
 * Devuelve el motivo y no solo un booleano porque las cuatro respuestas
 * llevan a pantallas distintas: una manda al login, otra a un 404, y las dos
 * últimas a configurar o repetir el segundo factor. Juntarlas en un `false`
 * dejaría a alguien de soporte mirando un "no tenés permiso" cuando lo único
 * que pasa es que se le venció la verificación.
 */
export async function accesoDeSoporte(): Promise<Acceso> {
  const { userId, sessionClaims } = await auth();
  if (!userId) return { ok: false, porque: 'sin_sesion' };

  if (!leerClaimDeSoporte(sessionClaims)) return { ok: false, porque: 'no_es_soporte' };

  const deClerk = await currentUser();
  const email = deClerk?.primaryEmailAddress?.emailAddress;
  if (!email) return { ok: false, porque: 'sin_sesion' };

  /*
    Primero: ¿la cuenta TIENE segundo factor?

    Esto no se puede deducir del token. `fva` ("factor verification age") son
    dos números en minutos —hace cuánto se verificó el primero y el segundo—,
    y uno esperaría un -1 en el segundo cuando no hubo ninguno. No es lo que
    pasa: en una cuenta sin segundo factor Clerk copia el primero, así que
    `fva` viene [26, 26] y cualquier chequeo que solo mire ese número deja
    pasar a todo el mundo creyendo que exige algo. Lo encontramos probando el
    panel con una cuenta sin 2FA configurado: entró igual.
  */
  if (!deClerk.twoFactorEnabled) return { ok: false, porque: 'sin_segundo_factor' };

  /* Y recién ahí el reloj: 12 horas desde la última vez que lo pasó. */
  const segundoFactor = (sessionClaims as { fva?: [number, number] } | null)?.fva?.[1] ?? -1;
  if (segundoFactor < 0 || segundoFactor > FRESCURA_MAXIMA) {
    return { ok: false, porque: 'vencido' };
  }

  return { ok: true, quien: { email, minutosDesdeElSegundoFactor: segundoFactor } };
}

/*
  Dónde está escrito el permiso adentro del token.

  Clerk proyecta `publicMetadata` del usuario al token cuando se configura la
  plantilla de sesión. Se aceptan dos formas porque la plantilla puede
  mandarlo plano o adentro de `metadata`, y una plantilla mal copiada no
  tiene que dejar el panel abierto ni cerrado por sorpresa: lo que no se
  entiende es "no".
*/
function leerClaimDeSoporte(claims: unknown): boolean {
  if (!claims || typeof claims !== 'object') return false;

  const c = claims as Record<string, unknown>;
  if (c['soporte'] === true) return true;

  const meta = c['metadata'];
  if (meta && typeof meta === 'object' && (meta as Record<string, unknown>)['soporte'] === true) {
    return true;
  }

  return false;
}

/** Para el botón: si no es de soporte, el botón no existe. */
export async function esDeSoporte(): Promise<boolean> {
  const { userId, sessionClaims } = await auth();
  return Boolean(userId) && leerClaimDeSoporte(sessionClaims);
}
