'use server';

import { redirect } from 'next/navigation';
import { registrarAccion } from '@arquentina/db';
import { accesoDeSoporte } from '@/lib/soporte';

/*
  Anotar el motivo y entrar a la obra.

  El orden importa y es este: primero se escribe el registro, después se
  redirige. Si el insert falla no se entra a ningún lado. Al revés —abrir y
  anotar después— el día que la base esté lenta quedaría una obra abierta sin
  una línea que diga quién entró y por qué, que es exactamente lo único que
  este panel promete.
*/
export async function abrirObra(
  _previo: { error?: string } | null,
  datos: FormData,
): Promise<{ error?: string }> {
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

  /*
    Fuera del try: `redirect` funciona tirando una excepción, así que adentro
    la atraparía el catch y la pantalla diría que no se pudo registrar cuando
    en realidad se registró bien.
  */
  redirect(`/soporte/obras/${obraId}`);
}
