'use server';

import { revalidatePath } from 'next/cache';
import {
  NoEsAdministrador,
  RubroAjeno,
  agregarTareas,
  eliminarTarea,
  marcarTarea,
  obraPara,
} from '@arquentina/db';
import { usuarioActual } from '@/lib/sesion';

export interface Resultado {
  error?: string;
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

  /*
    Decisión de Max: solo un administrador da una tarea por terminada. En una
    obra eso es una afirmación con consecuencias —se paga por tarea hecha—, no
    un gesto de organización personal.
  */
  if (!obra.esAdmin) {
    return { error: 'Solo los administradores de la obra pueden hacer esto.' } as const;
  }
  return { usuarioId: usuario.id } as const;
}

export async function marcar(obraId: string, tareaId: string, hecha: boolean): Promise<Resultado> {
  const quien = await comoAdmin(obraId);
  if ('error' in quien) return quien;

  const pudo = await marcarTarea(tareaId, obraId, quien.usuarioId, hecha);
  if (!pudo) return { error: 'No pudimos cambiar esa tarea.' };

  revalidatePath(`/obras/${obraId}/tareas`);
  return {};
}

export async function borrar(obraId: string, tareaId: string): Promise<Resultado> {
  const quien = await comoAdmin(obraId);
  if ('error' in quien) return quien;

  const pudo = await eliminarTarea(tareaId, obraId, quien.usuarioId);
  if (!pudo) return { error: 'No pudimos eliminar esa tarea.' };

  revalidatePath(`/obras/${obraId}/tareas`);
  return {};
}

export async function agregar(_previo: Resultado, datos: FormData): Promise<Resultado> {
  const obraId = String(datos.get('obraId') ?? '');
  const quien = await comoAdmin(obraId);
  if ('error' in quien) return quien;

  const descripcion = String(datos.get('descripcion') ?? '').trim();
  if (!descripcion) return { error: 'Escribí qué hay que hacer.' };
  if (descripcion.length > 500) return { error: 'Es muy larga. Partila en varias tareas.' };

  const rubroId = String(datos.get('rubroId') ?? '') || null;

  try {
    await agregarTareas(obraId, quien.usuarioId, [{ descripcion, rubroId }]);
  } catch (e) {
    if (e instanceof NoEsAdministrador) return { error: e.message };
    /*
      El rubro viene del formulario, así que puede llegar cruzado desde otra
      obra. Sin este catch la pantalla se cae al error boundary en vez de
      decirlo: el rechazo ya está, lo que faltaba era contarlo.
    */
    if (e instanceof RubroAjeno) return { error: e.message };
    throw e;
  }

  revalidatePath(`/obras/${obraId}/tareas`);
  return {};
}
