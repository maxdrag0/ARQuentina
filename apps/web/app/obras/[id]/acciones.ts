'use server';

import { revalidatePath } from 'next/cache';
import { anularMovimientos } from '@arquentina/db';
import { usuarioActual } from '@/lib/sesion';

export interface Anulados {
  /** Los que realmente se anularon. La pantalla se entera sin creerle al pedido. */
  ids: string[];
  error?: string;
}

/** Lo máximo que se puede escribir como motivo. La columna es `text`, pero una
    pantalla no tiene por qué aceptar un libro. */
const LARGO_MOTIVO = 200;

export async function anular(
  obraId: string,
  ids: string[],
  motivo: string,
): Promise<Anulados> {
  const usuario = await usuarioActual();
  if (!usuario) return { ids: [], error: 'Tenés que entrar.' };

  const limpio = motivo.trim().slice(0, LARGO_MOTIVO);
  if (!limpio) return { ids: [], error: 'Escribí por qué se anula.' };

  /*
    Quién puede anular lo decide la consulta, con `es_admin_efectivo` adentro
    del `where`. Acá no se vuelve a preguntar a propósito: si el permiso
    viviera en dos lados, el día que cambie uno el otro queda abierto. La
    pantalla esconde el tacho para los miembros; esto lo rechaza igual.
  */
  const anulados = await anularMovimientos(ids, obraId, usuario.id, limpio);

  if (anulados.length === 0) {
    return { ids: [], error: 'No se anuló nada. Puede que ya estuvieran anulados.' };
  }

  /*
    Los saldos salen de `saldos_obra`, que ignora lo anulado, así que revalidar
    la obra alcanza para que la plata vuelva a su lugar. Es el mismo camino que
    usa cargar un movimiento: una sola fuente para el número grande de arriba.
  */
  revalidatePath(`/obras/${obraId}`);
  return { ids: anulados };
}
