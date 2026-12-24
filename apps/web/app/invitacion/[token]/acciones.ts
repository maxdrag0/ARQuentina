'use server';

import { redirect } from 'next/navigation';
import { tomarInvitacion } from '@arquentina/db';
import { usuarioActual } from '@/lib/sesion';

export async function sumarme(token: string): Promise<{ error?: string } | void> {
  const usuario = await usuarioActual();
  if (!usuario) return { error: 'Tenés que entrar con tu cuenta primero.' };

  const r = await tomarInvitacion(token, usuario.id);
  if (!r.ok) {
    return {
      error: 'Esta invitación ya no sirve. Pedile a quien administra la obra que te mande otra.',
    };
  }

  /*
    `redirect` tira una excepción que Next atrapa, así que va DESPUÉS de todo
    lo que tenga que pasar y fuera de cualquier try: adentro de uno, el catch
    se la come y la redirección no ocurre.
  */
  redirect(`/obras/${r.obraId}`);
}
