'use server';

import { revalidatePath } from 'next/cache';
import { leerTelefono } from '@arquentina/core';
import { TelefonoDeOtro, guardarTelefono } from '@arquentina/db';
import { usuarioActual } from '@/lib/sesion';

export interface Resultado {
  error?: string;
  listo?: string;
}

export async function cargarTelefono(_previo: Resultado, datos: FormData): Promise<Resultado> {
  const usuario = await usuarioActual();
  if (!usuario) return { error: 'Tenés que entrar.' };

  const crudo = String(datos.get('telefono') ?? '');
  const pais = String(datos.get('pais') ?? 'AR');

  /*
    La misma lectura que muestra el formulario mientras se escribe. Vive en
    core y corre de los dos lados: el navegador para avisar sin viajar, el
    servidor porque una acción es una dirección a la que cualquiera escribe.
  */
  const leido = leerTelefono(crudo, pais);
  if (!leido.ok || !leido.e164) return { error: leido.texto };

  try {
    const pudo = await guardarTelefono(usuario.id, leido.e164);
    if (!pudo) return { error: 'No pudimos guardar el número.' };
  } catch (e) {
    if (e instanceof TelefonoDeOtro) return { error: e.message };
    throw e;
  }

  /*
    La portada muestra el aviso de "te falta el teléfono", así que se revalida
    también: si no, se guarda el número y el aviso sigue ahí hasta la próxima
    recarga, que se lee como que no funcionó.
  */
  revalidatePath('/cuenta');
  revalidatePath('/obras');
  return { listo: leido.texto };
}
