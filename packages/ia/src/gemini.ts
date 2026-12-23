/*
  La llamada a Gemini para interpretar una lista.

  Hermana de `claude.ts`: lo que decide qué se pide y cómo se revisa lo que
  vuelve está en `@arquentina/core/importar`, con tests que corren sin red.
  Acá está solamente la llamada.

  Las dos devuelven una `Importacion` idéntica. Quien las llama no sabe cuál
  tiene enchufada, que es el punto.
*/

import {
  esquemaDeSalida,
  instrucciones,
  revisar,
  type ClaseImportacion,
  type ItemPropuesto,
  type RespuestaCruda,
  type Rubro,
} from '@arquentina/core';
import {
  ErrorDeImportacion,
  TEXTO_MAXIMO,
  type Importacion,
  type Pedido,
} from './claude';

export const MODELO_GEMINI_TEXTO = 'gemini-2.5-flash';

/*
  Gemini no habla JSON Schema entero, habla un subconjunto de OpenAPI 3.0. Dos
  diferencias que importan acá:

  - Un campo que puede venir vacío se marca `nullable: true`, no
    `type: ['string', 'null']`.
  - `additionalProperties` no existe. El modelo igual se ciñe a `properties`,
    pero mandarlo hace que rechace el esquema entero.

  Traducirlo acá y no tener un segundo esquema a mano es a propósito: dos
  esquemas que describen lo mismo se separan en cuanto alguien toca uno.
*/
export function aEsquemaDeGemini(esquema: unknown): unknown {
  if (Array.isArray(esquema)) return esquema.map(aEsquemaDeGemini);
  if (esquema === null || typeof esquema !== 'object') return esquema;

  const salida: Record<string, unknown> = {};
  for (const [clave, valor] of Object.entries(esquema as Record<string, unknown>)) {
    if (clave === 'additionalProperties') continue;

    if (clave === 'type' && Array.isArray(valor)) {
      const tipos = valor.filter((t) => t !== 'null');
      salida.type = tipos[0] ?? 'string';
      if (tipos.length !== valor.length) salida.nullable = true;
      continue;
    }

    salida[clave] = aEsquemaDeGemini(valor);
  }
  return salida;
}

export interface OpcionesDeGeminiTexto {
  apiKey: string;
  modelo?: string;
  url?: string;
  fetch?: typeof globalThis.fetch;
}

export type Interprete = (pedido: Pedido) => Promise<Importacion>;

export function interpreteDeGemini(opciones: OpcionesDeGeminiTexto): Interprete {
  const modelo = opciones.modelo ?? MODELO_GEMINI_TEXTO;
  const url =
    opciones.url ??
    `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`;
  const hacerFetch = opciones.fetch ?? globalThis.fetch;

  return async (pedido) => {
    const texto = pedido.texto.trim();
    if (!texto) {
      throw new ErrorDeImportacion('No hay nada que interpretar.', 'texto_vacio', false);
    }
    if (texto.length > TEXTO_MAXIMO) {
      throw new ErrorDeImportacion(
        'La lista es demasiado larga. Mandala en partes.',
        'texto_largo',
        false,
      );
    }

    const cuerpo = {
      system_instruction: {
        parts: [{ text: instrucciones(pedido.clase, pedido.rubros) }],
      },
      contents: [{ role: 'user', parts: [{ text: texto }] }],
      generationConfig: {
        // Partir una lista es reconocimiento de patrones, no creatividad.
        temperature: 0,
        responseMimeType: 'application/json',
        responseSchema: aEsquemaDeGemini(esquemaDeSalida(pedido.clase)),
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
        'No pudimos conectarnos para interpretar la lista. Probá de nuevo.',
        'sin_conexion',
        true,
      );
    }

    if (!respuesta.ok) {
      const reintentable = respuesta.status === 429 || respuesta.status >= 500;
      throw new ErrorDeImportacion(
        reintentable
          ? 'El servicio está ocupado. Probá en un momento.'
          : 'No pudimos interpretar la lista.',
        `http_${respuesta.status}`,
        reintentable,
      );
    }

    const datos = (await respuesta.json()) as RespuestaDeGemini;

    /*
      Por qué paró se mira ANTES del contenido. Un MAX_TOKENS devuelve un JSON
      cortado a la mitad: o no parsea, o parsea y entran menos items de los que
      la persona escribió, sin que nada avise.
    */
    const candidato = datos.candidates?.[0];
    const razon = candidato?.finishReason;
    if (razon && razon !== 'STOP') {
      throw new ErrorDeImportacion(
        razon === 'MAX_TOKENS'
          ? 'La lista es demasiado larga. Mandala en partes.'
          : 'No pudimos interpretar la lista.',
        `corte_${razon.toLowerCase()}`,
        razon === 'MAX_TOKENS' ? false : true,
      );
    }

    const json = candidato?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    let crudo: RespuestaCruda;
    try {
      crudo = JSON.parse(json) as RespuestaCruda;
    } catch {
      throw new ErrorDeImportacion(
        'No pudimos interpretar la lista. Probá de nuevo.',
        'json_invalido',
        true,
      );
    }

    if (!crudo || !Array.isArray(crudo.items)) {
      throw new ErrorDeImportacion(
        'No pudimos interpretar la lista. Probá de nuevo.',
        'forma_inesperada',
        true,
      );
    }

    /*
      La revisión es la misma que la de Claude y vive en core: qué unidad es,
      qué rubro, qué hay que mirar antes de confirmar. El proveedor cambia la
      llamada, no el criterio.
    */
    const items: ItemPropuesto[] = revisar(crudo, pedido.clase, pedido.rubros);

    const uso = datos.usageMetadata;
    return {
      items,
      crudo,
      modelo,
      tokensEntrada: uso?.promptTokenCount ?? 0,
      tokensSalida: uso?.candidatesTokenCount ?? 0,
      tokensLeidosDeCache: uso?.cachedContentTokenCount ?? 0,
    };
  };
}

interface RespuestaDeGemini {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    finishReason?: string;
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    cachedContentTokenCount?: number;
  };
}

/*
  Lo que cuesta una interpretación con Gemini Flash, en dólares.

  Son los precios de la cuota paga. La gratis no se usa: Google puede entrenar
  con lo que le mandan ahí, y por acá pasan presupuestos y nombres de clientes.
*/
const POR_MILLON_ENTRADA = 0.3;
const POR_MILLON_SALIDA = 2.5;

export function costoEnDolaresGemini(
  i: Pick<Importacion, 'tokensEntrada' | 'tokensSalida'>,
): number {
  return (
    (i.tokensEntrada / 1_000_000) * POR_MILLON_ENTRADA +
    (i.tokensSalida / 1_000_000) * POR_MILLON_SALIDA
  );
}
