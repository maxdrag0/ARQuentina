'use server';

import { revalidatePath } from 'next/cache';
import {
  MAXIMO_DE_FILAS,
  PlanillaIlegible,
  type PlanillaLeida,
  PlanillaSinColumnas,

  leerHojas,
  leerLibroDePlanilla,
  limitesDe,
  puedeInterpretar,
  revisar,
  type ClaseImportacion,
  type ItemPropuesto,
} from '@arquentina/core';
import { ErrorDeImportacion, TEXTO_MAXIMO, interpreteDeGemini } from '@arquentina/ia';
import {
  agregarMateriales,
  agregarTareas,
  interpretacionesDelMes,
  obraPara,
  registrarInterpretacion,
  rubrosPara,
} from '@arquentina/db';
import { usuarioActual } from '@/lib/sesion';

export interface Propuesta {
  items?: ItemPropuesto[];
  /** De dónde salió, para saber si costó una llamada a la IA. */
  origen?: 'texto' | 'planilla';
  aviso?: string;
  error?: string;
  /*
    Lo que vino en la otra hoja del mismo archivo.

    Existe porque la planilla trae las dos: quien está en tareas y sube el
    libro entero también trajo sus materiales, y descartarlos en silencio
    sería hacerle subir el mismo archivo dos veces sin decírselo.
  */
  tambien?: {
    clase: ClaseImportacion;
    items: ItemPropuesto[];
    aviso?: string;
  };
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
  La misma puerta, más el cupo de la IA.

  Interpretar cuesta plata cada vez, así que el límite del plan se mira ANTES
  de llamar: después ya se pagó. Se cuenta la llamada y no lo que la persona
  terminó guardando, porque lo que se cobra es la llamada.
*/
async function conCupoDeIa(obraId: string) {
  const quien = await obraDeAdmin(obraId);
  if ('error' in quien) return quien;

  const puede = puedeInterpretar(
    limitesDe(quien.usuario, new Date()),
    await interpretacionesDelMes(quien.usuario.id),
  );
  if (!puede.ok) return { error: puede.mensaje };

  return quien;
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
  const quien = await conCupoDeIa(obraId);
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

  /*
    Se anota antes de llamar. Si se anotara después, una llamada que se corta
    a la mitad saldría gratis del cupo habiéndose pagado igual.
  */
  await registrarInterpretacion({
    obraId,
    clase,
    origen: 'texto',
    textoCrudo: limpio,
    creadaPor: quien.usuario.id,
    modelo: 'gemini',
  });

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
  const otra: ClaseImportacion = clase === 'tareas' ? 'materiales' : 'tareas';

  try {
    const hojas = leerHojas(new Uint8Array(await archivo.arrayBuffer()));
    const libro = leerLibroDePlanilla(hojas);

    const esta = libro[clase];
    const aquella = libro[otra];

    const items = esta ? revisar(esta.cruda, clase, rubros) : [];
    const itemsDeLaOtra = aquella ? revisar(aquella.cruda, otra, rubros) : [];

    if (items.length === 0 && itemsDeLaOtra.length === 0) {
      return { error: sinNada(libro.hojasIgnoradas) };
    }

    return {
      items,
      origen: 'planilla',
      aviso: avisoDe(esta, libro.hojasIgnoradas),
      ...(itemsDeLaOtra.length > 0
        ? { tambien: { clase: otra, items: itemsDeLaOtra, aviso: avisoDe(aquella, []) } }
        : {}),
    };
  } catch (e) {
    if (e instanceof PlanillaIlegible) return { error: e.message };
    throw e;
  }
}

function sinNada(hojasIgnoradas: string[]): string {
  if (hojasIgnoradas.length > 0) {
    return (
      'No reconocimos ninguna hoja de la planilla. Tienen que tener una columna ' +
      '«Tarea» o «Material», con los renglones abajo del encabezado.'
    );
  }
  return (
    'La planilla no tiene nada abajo del encabezado. ' +
    'Acordate de que lo de arriba es el ejemplo y no se importa.'
  );
}

/*
  Lo que no se reconoció se dice, no se calla. Una columna "Precio" que se
  ignoró en silencio hace que alguien crea que cargó precios.
*/
function avisoDe(leida: PlanillaLeida | null, hojasIgnoradas: string[]): string | undefined {
  const partes: string[] = [];

  if (leida && leida.columnasIgnoradas.length > 0) {
    partes.push(
      `No usamos ${leida.columnasIgnoradas.length === 1 ? 'la columna' : 'las columnas'} ` +
        leida.columnasIgnoradas.map((c) => `«${c}»`).join(', ') + '.',
    );
  }
  if (leida && leida.vacias > 0) {
    partes.push(
      `${leida.vacias} ${leida.vacias === 1 ? 'renglón quedó' : 'renglones quedaron'} ` +
        'afuera por no tener descripción.',
    );
  }
  if (hojasIgnoradas.length > 0) {
    partes.push(
      `No reconocimos ${hojasIgnoradas.length === 1 ? 'la hoja' : 'las hojas'} ` +
        hojasIgnoradas.map((h) => `«${h}»`).join(', ') + '.',
    );
  }

  return partes.length > 0 ? partes.join(' ') : undefined;
}

export interface Confirmado {
  /** Cuántos entraron de cada clase. Falta la clase que no se pidió. */
  cuantos?: Partial<Record<ClaseImportacion, number>>;
  error?: string;
  /*
    Lo que no pudo entrar, cuando lo otro sí entró.

    Las dos clases son dos inserts, y el segundo puede fallar con el primero
    ya guardado. Si eso pasa no se puede decir "entró todo" ni "no entró
    nada": las dos serían mentira, y quien vuelva a subir el mismo archivo
    terminaría con las tareas duplicadas.
  */
  fallo?: string;
}

export interface ItemParaGuardar {
  descripcion: string;
  rubroId: string | null;
  cantidad: string | null;
  unidad: string | null;
}

/**
 * Guarda lo confirmado, de una o de las dos clases.
 *
 * Las dos en una sola llamada porque vienen del mismo archivo y de la misma
 * decisión: quien aprieta el botón ya miró las dos listas.
 *
 * Son dos inserts y no uno, así que el segundo puede fallar con el primero
 * guardado. No se finge que sea atómico: si pasa, se devuelve lo que entró
 * de verdad y qué quedó afuera. Lo contrario —decir que falló todo— haría
 * que alguien suba el archivo de nuevo y termine con las tareas repetidas.
 */
export async function confirmar(
  obraId: string,
  origen: 'texto' | 'planilla',
  grupos: ReadonlyArray<{ clase: ClaseImportacion; items: readonly ItemParaGuardar[] }>,
): Promise<Confirmado> {
  const quien = await obraDeAdmin(obraId);
  if ('error' in quien) return { error: quien.error };

  const cuantos: Partial<Record<ClaseImportacion, number>> = {};

  /*
    Los grupos son dos —tareas y materiales— y vienen armados por el navegador.
    Esta función es una dirección de servidor, así que lo que llega no pasó por
    la pantalla de revisión necesariamente: sin este corte, una llamada podía
    traer mil grupos de cinco mil renglones cada uno.
  */
  for (const grupo of grupos.slice(0, 2)) {
    const limpios = grupo.items
      .map((i) => ({ ...i, descripcion: i.descripcion.trim() }))
      .filter((i) => i.descripcion.length > 0)
      .slice(0, MAXIMO_DE_FILAS);

    if (limpios.length === 0) continue;

    /*
      El mismo tope que la pantalla de agregar a mano. La base lo impone con
      una restricción desde la migración 011; esto está para poder decirlo con
      palabras en vez de mostrar un error de Postgres.
    */
    const larga = limpios.find((i) => i.descripcion.length > 500);
    if (larga) {
      return {
        error: `Hay un renglón de ${larga.descripcion.length} caracteres. El máximo son 500: partilo en varios.`,
      };
    }

    try {
      cuantos[grupo.clase] =
        grupo.clase === 'tareas'
          ? await agregarTareas(
              obraId,
              quien.usuario.id,
              limpios.map((i) => ({ descripcion: i.descripcion, rubroId: i.rubroId })),
              origen,
            )
          : await agregarMateriales(obraId, quien.usuario.id, limpios, origen);
    } catch (e) {
      const cual = grupo.clase === 'tareas' ? 'Las tareas' : 'Los materiales';

      /* Nada entró todavía: se puede decir que falló y listo. */
      if (Object.keys(cuantos).length === 0) {
        return { error: `${cual} no pudieron entrar. ${porQue(e)}` };
      }

      /* Lo otro ya está guardado: hay que decir exactamente qué pasó. */
      return { cuantos, fallo: `${cual} no pudieron entrar. ${porQue(e)}` };
    }

    revalidatePath(`/obras/${obraId}/${grupo.clase}`);
  }

  if (Object.keys(cuantos).length === 0) return { error: 'No quedó nada para agregar.' };

  return { cuantos };
}

/* Lo que se le puede contar a alguien de un error de la base. */
function porQue(e: unknown): string {
  console.error('[importar] no se pudo guardar', e);
  return 'Probá de nuevo; si sigue, revisá que las cantidades sean números.';
}
