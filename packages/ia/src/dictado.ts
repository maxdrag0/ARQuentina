/*
  El dictado: de lo que alguien dijo a una lista de cosas para confirmar.

  La diferencia con `interpreteDeGemini` es que a este NO se le dice de qué
  está hablando. La importación de listas sabe que lo pegado son tareas
  —la persona entró a la pantalla de tareas—; un audio grabado parado en la
  obra puede traer un gasto, dos tareas y un material en la misma frase.

  Por eso la salida es una lista de acciones con su clase adentro, y por eso
  hace falta pasarle lo que la obra ya tiene: "lo del espejo ya está" no se
  puede resolver sin la lista de tareas delante.
*/

import {
  numerar,
  type ContextoDeObra,
  type DictadoCrudo,
  type AccionPropuesta,
  revisarDictado,
} from '@arquentina/core';
import { ErrorDeImportacion } from './claude';
import { aEsquemaDeGemini, MODELO_GEMINI_TEXTO, type OpcionesDeGeminiTexto } from './gemini';

/** Tope de lo que se manda a interpretar. Un audio de tres minutos no llega. */
export const DICTADO_MAXIMO = 4000;

export interface PedidoDeDictado {
  /** Lo que la persona dijo, ya transcripto. */
  texto: string;
  contexto: ContextoDeObra;
}

export interface DictadoInterpretado {
  acciones: AccionPropuesta[];
  crudo: DictadoCrudo;
  modelo: string;
  tokensEntrada: number;
  tokensSalida: number;
}

export type InterpreteDeDictado = (pedido: PedidoDeDictado) => Promise<DictadoInterpretado>;

/*
  Lo que el modelo tiene que devolver.

  `additionalProperties: false` y `required` en todo, igual que en la
  importación: un campo de más o de menos pasa callado y se descubre con una
  obra de verdad adelante.
*/
export const esquemaDeDictado = {
  type: 'object',
  additionalProperties: false,
  required: ['acciones'],
  properties: {
    acciones: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['clase', 'descripcion', 'monto', 'moneda', 'rubro', 'cantidad', 'unidad', 'numero'],
        properties: {
          clase: {
            type: 'string',
            enum: [
              'gasto',
              'ingreso',
              'tarea_nueva',
              'tarea_terminada',
              'material_nuevo',
              'material_comprado',
            ],
            description: 'Qué pidió hacer.',
          },
          descripcion: {
            type: ['string', 'null'],
            description:
              'En una línea, con la primera en mayúscula. null solo para tarea_terminada y material_comprado.',
          },
          monto: {
            type: ['number', 'null'],
            description:
              'Cuánta plata, en unidades enteras y centavos (1234.56). Solo gasto e ingreso. null si no lo dijo. NO inventar.',
          },
          moneda: {
            type: ['string', 'null'],
            description: 'ARS, USD, etc. null si no dijo cuál.',
          },
          rubro: {
            type: ['string', 'null'],
            description: 'El rubro, de la lista que te di. null si no se puede saber.',
          },
          cantidad: {
            type: ['number', 'null'],
            description: 'Cuánto, solo para material_nuevo. null si no lo dijo.',
          },
          unidad: {
            type: ['string', 'null'],
            description: 'La unidad tal como la dijo: bolsas, m2, kg. null si no dijo.',
          },
          numero: {
            type: ['integer', 'null'],
            description:
              'Para tarea_terminada y material_comprado: el número de la lista. null si no estás seguro de cuál es.',
          },
        },
      },
    },
  },
} as const;

export function instruccionesDeDictado(contexto: ContextoDeObra): string {
  const rubros = contexto.rubros.map((r) => r.nombre).join(', ');
  const tareas = numerar(contexto.tareasAbiertas);
  const materiales = numerar(contexto.materialesPendientes);
  const monedas = [contexto.monedaPrincipal, contexto.monedaSecundaria]
    .filter(Boolean)
    .join(' y ');

  return `Sos el asistente de una obra de construcción en Argentina. Alguien parado en la obra dictó un mensaje. Tu trabajo es convertirlo en una lista de acciones para que esa persona confirme.

Las acciones posibles:
- gasto: se pagó algo. Necesita monto.
- ingreso: entró plata. Necesita monto.
- tarea_nueva: hay que hacer algo que no estaba en la lista.
- tarea_terminada: una tarea que YA ESTÁ en la lista de abajo se hizo.
- material_nuevo: hay que comprar algo que no estaba en la lista.
- material_comprado: un material que YA ESTÁ en la lista de abajo se compró.

Reglas:
- Un mensaje puede traer varias acciones de clases distintas. Devolvelas todas.
- NO inventes montos, cantidades ni unidades. Si no lo dijo, va null.
- Los montos van en números: "mil quinientos" es 1500, "dos lucas" es 2000.
- Para tarea_terminada y material_comprado devolvé el NÚMERO de la lista. Si no estás seguro de a cuál se refiere, devolvé null: alguien lo va a elegir a mano.
- Si el mensaje no pide nada que se pueda hacer, devolvé la lista vacía.
- El que habla es argentino. "Luca" es mil pesos, "palo" es un millón, "gamba" son cien.

Las monedas de esta obra son ${monedas}.

Los rubros disponibles: ${rubros}.

${tareas ? `Tareas pendientes de esta obra:\n${tareas}` : 'Esta obra no tiene tareas pendientes.'}

${materiales ? `Materiales por comprar de esta obra:\n${materiales}` : 'Esta obra no tiene materiales por comprar.'}`;
}

export function interpreteDeDictadoGemini(
  opciones: OpcionesDeGeminiTexto,
): InterpreteDeDictado {
  const modelo = opciones.modelo ?? MODELO_GEMINI_TEXTO;
  const url =
    opciones.url ??
    `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`;
  const hacerFetch = opciones.fetch ?? globalThis.fetch;

  return async (pedido) => {
    const texto = pedido.texto.trim();
    if (!texto) {
      throw new ErrorDeImportacion('No entendimos nada del audio.', 'texto_vacio', false);
    }
    if (texto.length > DICTADO_MAXIMO) {
      throw new ErrorDeImportacion(
        'El mensaje es muy largo. Mandalo en dos.',
        'texto_largo',
        false,
      );
    }

    const cuerpo = {
      system_instruction: { parts: [{ text: instruccionesDeDictado(pedido.contexto) }] },
      contents: [{ role: 'user', parts: [{ text: texto }] }],
      generationConfig: {
        // Clasificar lo que alguien dijo no es creatividad.
        temperature: 0,
        responseMimeType: 'application/json',
        responseSchema: aEsquemaDeGemini(esquemaDeDictado),
      },
    };

    let respuesta: Response;
    try {
      respuesta = await hacerFetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': opciones.apiKey },
        body: JSON.stringify(cuerpo),
      });
    } catch {
      throw new ErrorDeImportacion(
        'No pudimos conectarnos. Probá de nuevo.',
        'sin_conexion',
        true,
      );
    }

    if (!respuesta.ok) {
      const reintentable = respuesta.status === 429 || respuesta.status >= 500;
      throw new ErrorDeImportacion(
        reintentable
          ? 'El servicio está ocupado. Probá en un momento.'
          : 'No pudimos entender el mensaje.',
        `http_${respuesta.status}`,
        reintentable,
      );
    }

    const datos = (await respuesta.json()) as RespuestaDeGemini;

    /*
      Por qué paró va ANTES del contenido, igual que en la importación: un
      MAX_TOKENS devuelve JSON cortado, y si parsea entran menos acciones de
      las que la persona dictó sin que nada avise.
    */
    const candidato = datos.candidates?.[0];
    const razon = candidato?.finishReason;
    if (razon && razon !== 'STOP') {
      throw new ErrorDeImportacion(
        razon === 'MAX_TOKENS'
          ? 'El mensaje es muy largo. Mandalo en dos.'
          : 'No pudimos entender el mensaje.',
        `corte_${razon.toLowerCase()}`,
        razon !== 'MAX_TOKENS',
      );
    }

    const json = candidato?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    let crudo: DictadoCrudo;
    try {
      crudo = JSON.parse(json) as DictadoCrudo;
    } catch {
      throw new ErrorDeImportacion(
        'No pudimos entender el mensaje. Probá de nuevo.',
        'json_invalido',
        true,
      );
    }

    const uso = datos.usageMetadata;
    return {
      /* El criterio vive en core: el proveedor cambia la llamada, no la regla. */
      acciones: revisarDictado(crudo, pedido.contexto),
      crudo,
      modelo,
      tokensEntrada: uso?.promptTokenCount ?? 0,
      tokensSalida: uso?.candidatesTokenCount ?? 0,
    };
  };
}

interface RespuestaDeGemini {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    finishReason?: string;
  }>;
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
}
