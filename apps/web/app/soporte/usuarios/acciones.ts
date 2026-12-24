'use server';

import { revalidatePath } from 'next/cache';
import { cambiarPlan } from '@arquentina/db';
import { accesoDeSoporte } from '@/lib/soporte';

/*
  Cambiar el plan de una cuenta ajena.

  El permiso se vuelve a chequear acá y no se confía en que la pantalla lo
  haya hecho: una acción de servidor es una dirección a la que cualquiera
  puede escribir, aunque el botón no se vea en ningún lado.
*/
export async function cambiarPlanDeUsuario(
  _previo: { error?: string; listo?: boolean } | null,
  datos: FormData,
): Promise<{ error?: string; listo?: boolean }> {
  const acceso = await accesoDeSoporte();
  if (!acceso.ok) return { error: 'Tu verificación venció. Volvé a entrar al panel.' };

  const usuarioId = String(datos.get('usuarioId') ?? '');
  const motivo = String(datos.get('motivo') ?? '');
  const que = String(datos.get('que') ?? '');

  const cambio =
    que === 'cortesia'
      ? { tipoCuenta: 'cortesia' as const, plan: 'pago' as const }
      : que === 'normal'
        ? { tipoCuenta: 'normal' as const }
        : que === 'regalar30'
          ? { plan: 'pago' as const, dias: 30 }
          : que === 'gratis'
            ? { plan: 'gratis' as const }
            : null;

  if (!cambio) return { error: 'Elegí qué querés cambiar.' };

  const r = await cambiarPlan({
    usuarioId,
    actorEmail: acceso.quien.email,
    motivo,
    ...cambio,
  });

  if (!r.ok) return { error: r.error };

  revalidatePath('/soporte/usuarios');
  return { listo: true };
}
