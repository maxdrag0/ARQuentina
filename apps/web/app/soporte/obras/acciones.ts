'use server';

import { registrarAccion } from '@arquentina/db';
import { accesoDeSoporte } from '@/lib/soporte';

/*
  Dejar registrado que soporte abrió una obra.

  No abre nada todavía: por ahora solo escribe el motivo y avisa. La pantalla
  de la obra vista desde soporte es lo que falta, y hasta que exista es mejor
  que el registro ya esté funcionando que al revés. Un panel que primero
  aprende a mirar y después a anotar nunca termina de aprender a anotar.
*/
export async function anotarAperturaDeObra(
  _previo: { error?: string; listo?: boolean } | null,
  datos: FormData,
): Promise<{ error?: string; listo?: boolean }> {
  const acceso = await accesoDeSoporte();
  if (!acceso.ok) return { error: 'Tu verificación venció. Volvé a entrar al panel.' };

  const obraId = String(datos.get('obraId') ?? '');
  const motivo = String(datos.get('motivo') ?? '').trim();
  if (motivo.length < 10) {
    return { error: 'El motivo tiene que decir algo. Poné el ticket o qué pidió la persona.' };
  }

  try {
    await registrarAccion({
      actorEmail: acceso.quien.email,
      accion: 'abrir_obra',
      objetoTipo: 'obra',
      objetoId: obraId,
      motivo,
    });
  } catch {
    return { error: 'No se pudo registrar. Sin registro no se abre nada.' };
  }

  return { listo: true };
}
