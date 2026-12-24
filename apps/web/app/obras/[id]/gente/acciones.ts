'use server';

import { revalidatePath } from 'next/cache';
import {
  NoEsAdministrador,
  cuantasAdministra,
  hacerAdministrador,
  invitar,
  obraPara,
  quitarMiembro,
  revocarInvitacion,
  usuarioPorId,
} from '@arquentina/db';
import { limitesDe, puedePromoverAAdmin } from '@arquentina/core';
import { usuarioActual } from '@/lib/sesion';

export interface Resultado {
  error?: string;
  /** El link recién creado, para copiarlo y mandarlo. */
  link?: string;
}

/*
  Cada acción vuelve a preguntar si quien la pide es administrador de ESTA
  obra. No alcanza con que la pantalla no muestre el botón: una acción de
  servidor es una dirección a la que cualquiera puede escribir.

  La capa de datos lo revisa otra vez adentro del SQL. Dos veces a propósito:
  acá para poder decir algo con palabras, allá para que no haya forma de
  escribir en una obra ajena aunque esta función tuviera un error.
*/
async function comoAdmin(obraId: string) {
  const usuario = await usuarioActual();
  if (!usuario) return { error: 'Tenés que entrar.' } as const;

  const obra = await obraPara(obraId, usuario.id);
  if (!obra) return { error: 'No encontramos esta obra.' } as const;
  if (!obra.esAdmin) {
    return { error: 'Solo los administradores de la obra pueden hacer esto.' } as const;
  }
  return { usuarioId: usuario.id } as const;
}

export async function crearInvitacion(_previo: Resultado, datos: FormData): Promise<Resultado> {
  const obraId = String(datos.get('obraId') ?? '');
  const quien = await comoAdmin(obraId);
  if ('error' in quien) return quien;

  const email = String(datos.get('email') ?? '').trim();
  /*
    El email es opcional y es solo una nota para acordarse a quién se le mandó
    el link. No es un filtro: el que entra es el que tiene el token. Decir lo
    contrario sería prometer un control que no hacemos.
  */
  if (email && !email.includes('@')) return { error: 'Ese no parece un mail.' };

  try {
    const invitacion = await invitar(obraId, quien.usuarioId, email || null);
    revalidatePath(`/obras/${obraId}/gente`);
    return { link: `/invitacion/${invitacion.token}` };
  } catch (e) {
    if (e instanceof NoEsAdministrador) return { error: e.message };
    throw e;
  }
}

export async function darDeBaja(obraId: string, invitacionId: string): Promise<Resultado> {
  const quien = await comoAdmin(obraId);
  if ('error' in quien) return quien;

  try {
    const pudo = await revocarInvitacion(obraId, invitacionId, quien.usuarioId);
    if (!pudo) return { error: 'Esa invitación ya no estaba activa.' };
  } catch (e) {
    if (e instanceof NoEsAdministrador) return { error: e.message };
    throw e;
  }

  revalidatePath(`/obras/${obraId}/gente`);
  return {};
}

export async function promover(obraId: string, aQuien: string): Promise<Resultado> {
  const quien = await comoAdmin(obraId);
  if ('error' in quien) return quien;

  /*
    El límite se mira sobre el plan DEL OTRO y sobre cuántas obras administra
    ÉL, no quien lo nombra. Al revés, una cuenta paga repartiría
    administraciones a cuentas gratis y el límite del plan no existiría.
  */
  const otro = await usuarioPorId(aQuien);
  if (!otro) return { error: 'No encontramos a esa persona.' };

  const puede = puedePromoverAAdmin(
    otro.nombre,
    limitesDe(otro, new Date()),
    await cuantasAdministra(otro.id),
  );
  if (!puede.ok) return { error: puede.mensaje };

  try {
    const pudo = await hacerAdministrador(obraId, aQuien, quien.usuarioId);
    if (!pudo) return { error: 'Esa persona ya administra la obra.' };
  } catch (e) {
    if (e instanceof NoEsAdministrador) return { error: e.message };
    throw e;
  }

  revalidatePath(`/obras/${obraId}/gente`);
  return {};
}

export async function sacar(obraId: string, aQuien: string): Promise<Resultado> {
  const quien = await comoAdmin(obraId);
  if ('error' in quien) return quien;

  try {
    const r = await quitarMiembro(obraId, aQuien, quien.usuarioId);
    if (!r.ok) {
      return {
        error:
          r.motivo === 'ultimo_admin'
            ? 'Es el único administrador. Nombrá a otro antes de sacarlo, o la obra queda sin nadie que la pueda tocar.'
            : 'No pudimos sacar a esa persona.',
      };
    }
  } catch (e) {
    if (e instanceof NoEsAdministrador) return { error: e.message };
    throw e;
  }

  revalidatePath(`/obras/${obraId}/gente`);
  return {};
}
