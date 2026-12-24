'use server';

import { revalidatePath } from 'next/cache';
import {
  MAXIMO_DE_FILAS,
  PlanillaIlegible,
  PlanillaSinColumnas,

  leerFilasDePlanilla,
  leerPlanilla,
  revisar,
  type ClaseImportacion,
  type ItemPropuesto,
} from '@arquentina/core';
import { ErrorDeImportacion, TEXTO_MAXIMO, interpreteDeGemini } from '@arquentina/ia';
import {
  agregarMateriales,
  agregarTareas,
  obraPara,
  rubrosPara,
} from '@arquentina/db';
import { usuarioActual } from '@/lib/sesion';

export interface Propuesta {
  items?: ItemPropuesto[];
  /** De dónde salió, para saber si costó una llamada a la IA. */
  origen?: 'texto' | 'planilla';
  aviso?: string;
  error?: string;
}

/** Lo máximo que puede pesar una planilla. Una lista de obra no llega ni cerca. */
const PESO_MAXIMO = 5 * 1024 * 1024;

async function obraDeAdmin(obraId: string) {
  const usuario = await usuarioActual();
  if (!usuario) return { error: 'Tenés que entrar.' as const };

  const obra = await obraPara(obraId, usuario.id);
  if (!obra) return { error: 'No encontramos esta obra.' as const };
  if (!obra.esAdmin) {
    return { error: 'Solo los administradores de la obra pueden importar.' as const };
  }
  return { usuario, obra };
}

/*
  Una lista pegada o pasada como archivo de texto.

  Esto sí llama a la IA, y por eso cuesta plata: lo que llega es lo que salió
  de la cabeza de alguien —renglones sin rubro, abreviaturas, cantidades
  escritas de seis formas— y ordenarlo es justamente lo que hace un modelo.
*/
export async function leerTexto(
  obraId: string,
  clase: ClaseImportacion,
  texto: string,
): Promise<Propuesta> {
  const quien = await obraDeAdmin(obraId);
  if ('error' in quien) return { error: quien.error };

  const limpio = texto.trim();
  if (!limpio) return { error: 'Pegá la lista, o elegí un archivo.' };
  if (limpio.length > TEXTO_MAXIMO) {
    return { error: 'La lista es demasiado larga. Mandala en dos partes.' };
  }

  const clave = process.env.GEMINI_API_KEY;
  if (!clave) {
    /*
      Sin clave esto no existe, y decirlo así —en vez de un error genérico—
      distingue "falta configurar algo" de "se rompió". Y se nombra la salida
      que sí funciona, que es la planilla.
    */
    return {
      error:
        'Falta configurar la clave de Gemini para interpretar listas. ' +
        'Mientras tanto podés usar la planilla de Excel, que no la necesita.',
    };
  }

  const rubros = await rubrosPara(obraId);

  try {
    const importacion = await interpreteDeGemini({ apiKey: clave })({
      clase,
      rubros,
      texto: limpio,
    });
    const items = revisar(importacion.crudo, clase, rubros);
    if (items.length === 0) {
      return { error: 'No encontramos nada en ese texto. Revisá lo que pegaste.' };
    }
    return { items, origen: 'texto' };
  } catch (e) {
    if (e instanceof ErrorDeImportacion) return { error: e.message };
    throw e;
  }
}

/*
  Una planilla.

  Acá NO se llama a la IA, y por eso funciona en el plan gratis: las columnas
  ya están porque las definimos nosotros en el archivo que la persona bajó.
  Leerla es mapear columnas, y eso no cuesta nada.
*/
export async function leerDePlanilla(
  obraId: string,
  clase: ClaseImportacion,
  datos: FormData,
): Promise<Propuesta> {
  const quien = await obraDeAdmin(obraId);
  if ('error' in quien) return { error: quien.error };

  const archivo = datos.get('planilla');
  if (!(archivo instanceof File) || archivo.size === 0) {
    return { error: 'Elegí la planilla.' };
  }
  if (archivo.size > PESO_MAXIMO) {
    return { error: 'La planilla pesa demasiado. ¿Seguro que es la lista de la obra?' };
  }

  const rubros = await rubrosPara(obraId);

  try {
    const filas = leerPlanilla(new Uint8Array(await archivo.arrayBuffer()));
    const leida = leerFilasDePlanilla(filas, clase);
    const items = revisar(leida.cruda, clase, rubros);

    if (items.length === 0) {
      return {
        error:
          'La planilla no tiene nada abajo del encabezado. ' +
          'Acordate de que lo de arriba es el ejemplo y no se importa.',
      };
    }

    /*
      Lo que no se reconoció se dice, no se calla. Una columna "Precio" que se
      ignoró en silencio hace que alguien crea que cargó precios.
    */
    const partes: string[] = [];
    if (leida.columnasIgnoradas.length > 0) {
      partes.push(
        `No usamos ${leida.columnasIgnoradas.length === 1 ? 'la columna' : 'las columnas'} ` +
          leida.columnasIgnoradas.map((c) => `«${c}»`).join(', ') + '.',
      );
    }
    if (leida.vacias > 0) {
      partes.push(
        `${leida.vacias} ${leida.vacias === 1 ? 'renglón quedó' : 'renglones quedaron'} ` +
          'afuera por no tener descripción.',
      );
    }
    if (items.length >= MAXIMO_DE_FILAS) {
      partes.push(`Leímos los primeros ${MAXIMO_DE_FILAS}.`);
    }

    return { items, origen: 'planilla', aviso: partes.join(' ') || undefined };
  } catch (e) {
    if (e instanceof PlanillaIlegible || e instanceof PlanillaSinColumnas) {
      return { error: e.message };
    }
    throw e;
  }
}

export interface Confirmado {
  cuantos?: number;
  error?: string;
}

/*
  Lo que una persona confirmó, que es lo único que entra a la obra.

  Se guarda lo que llega de la pantalla y no lo que propuso la IA: entre una
  cosa y la otra alguien corrigió rubros, borró renglones y arregló
  cantidades, y ese trabajo es el que vale.
*/
export async function confirmar(
  obraId: string,
  clase: ClaseImportacion,
  origen: 'texto' | 'planilla',
  items: ReadonlyArray<{
    descripcion: string;
    rubroId: string | null;
    cantidad: string | null;
    unidad: string | null;
  }>,
): Promise<Confirmado> {
  const quien = await obraDeAdmin(obraId);
  if ('error' in quien) return { error: quien.error };

  const limpios = items
    .map((i) => ({ ...i, descripcion: i.descripcion.trim() }))
    .filter((i) => i.descripcion.length > 0)
    .slice(0, MAXIMO_DE_FILAS);

  if (limpios.length === 0) return { error: 'No quedó nada para agregar.' };

  const cuantos =
    clase === 'tareas'
      ? await agregarTareas(
          obraId,
          quien.usuario.id,
          limpios.map((i) => ({ descripcion: i.descripcion, rubroId: i.rubroId })),
          origen,
        )
      : await agregarMateriales(obraId, quien.usuario.id, limpios, origen);

  revalidatePath(`/obras/${obraId}/${clase}`);
  return { cuantos };
}
