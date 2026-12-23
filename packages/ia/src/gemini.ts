/*
  La llamada a Gemini para interpretar una lista.

  Hermana de `claude.ts`: lo que decide qué se pide y cómo se revisa lo que
  vuelve está en `@arquentina/core/importar`, con tests que corren sin red.
  Acá está solamente la llamada.

  Las dos devuelven una `Importacion` idéntica. Quien las llama no sabe cuál
  tiene enchufada, que es el punto.
*/

import {
  esquemaDeComprobante,
  esquemaDeSalida,
  instrucciones,
  instruccionesDeComprobante,
  revisar,
  revisarComprobante,
  type ClaseImportacion,
  type ComprobanteLeido,
  type EgresoPropuesto,
  type ItemPropuesto,
  type MonedasDeObra,
  type RespuestaCruda,
  type Rubro,
} from '@arquentina/core';
import { revisarImagen } from './imagenes';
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

// ──────────────────────────────────────────── leer un comprobante

export interface PedidoDeComprobante {
  imagen: Uint8Array;
  mime: string;
  rubros: readonly Rubro[];
  monedas: MonedasDeObra;
  /** Para avisar de una fecha que todavía no llegó. Sin esto no se revisa. */
  hoy?: Date;
}

export interface ComprobanteInterpretado {
  egreso: EgresoPropuesto;
  /** Lo que devolvió la IA sin tocar, para poder revisar un error después. */
  crudo: ComprobanteLeido;
  modelo: string;
  tokensEntrada: number;
  tokensSalida: number;
}

export type LectorDeComprobantes = (
  pedido: PedidoDeComprobante,
) => Promise<ComprobanteInterpretado>;

/*
  La foto de una factura, leída.

  Igual que el intérprete de listas: la llamada vive acá y el criterio en
  core. Lo que decide qué es un total válido, qué avisar y qué no dejar pasar
  está en `comprobante.ts`, testeado sin red.
*/
export function lectorDeGemini(opciones: OpcionesDeGeminiTexto): LectorDeComprobantes {
  const modelo = opciones.modelo ?? MODELO_GEMINI_TEXTO;
  const url =
    opciones.url ??
    `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`;
  const hacerFetch = opciones.fetch ?? globalThis.fetch;

  return async (pedido) => {
    revisarImagen(pedido.imagen, pedido.mime);

    const cuerpo = {
      system_instruction: {
        parts: [{ text: instruccionesDeComprobante(pedido.rubros, pedido.monedas) }],
      },
      contents: [
        {
          role: 'user',
          parts: [
            {
              inline_data: {
                mime_type: pedido.mime.split(';')[0]!.trim(),
                data: aBase64Imagen(pedido.imagen),
              },
            },
          ],
        },
      ],
      generationConfig: {
        // Leer un número de una foto no admite variedad.
        temperature: 0,
        responseMimeType: 'application/json',
        responseSchema: aEsquemaDeGemini(esquemaDeComprobante()),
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
        'No pudimos conectarnos para leer el comprobante. Probá de nuevo.',
        'sin_conexion',
        true,
      );
    }

    if (!respuesta.ok) {
      const reintentable = respuesta.status === 429 || respuesta.status >= 500;
      throw new ErrorDeImportacion(
        reintentable
          ? 'El servicio está ocupado. Probá en un momento.'
          : 'No pudimos leer el comprobante.',
        `http_${respuesta.status}`,
        reintentable,
      );
    }

    const datos = (await respuesta.json()) as RespuestaDeGemini;

    const candidato = datos.candidates?.[0];
    const razon = candidato?.finishReason;
    if (razon && razon !== 'STOP') {
      throw new ErrorDeImportacion(
        'No pudimos leer el comprobante.',
        `corte_${razon.toLowerCase()}`,
        razon !== 'MAX_TOKENS',
      );
    }

    const json = candidato?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    let crudo: ComprobanteLeido;
    try {
      crudo = JSON.parse(json) as ComprobanteLeido;
    } catch {
      throw new ErrorDeImportacion(
        'No pudimos leer el comprobante. Probá de nuevo.',
        'json_invalido',
        true,
      );
    }

    /*
      La IA puede devolver renglones en null en vez de una lista vacía. Se
      normaliza acá y no en core: core recibe algo con la forma que dice su
      tipo, y no tiene que defenderse de cada proveedor.
    */
    if (!Array.isArray(crudo?.renglones)) {
      if (!crudo || typeof crudo !== 'object') {
        throw new ErrorDeImportacion(
          'No pudimos leer el comprobante. Probá de nuevo.',
          'forma_inesperada',
          true,
        );
      }
      crudo.renglones = [];
    }

    const uso = datos.usageMetadata;
    return {
      egreso: revisarComprobante(crudo, pedido.monedas, pedido.rubros, pedido.hoy),
      crudo,
      modelo,
      tokensEntrada: uso?.promptTokenCount ?? 0,
      tokensSalida: uso?.candidatesTokenCount ?? 0,
    };
  };
}

/* El mismo de los audios: sin Buffer, de a pedazos. */
function aBase64Imagen(bytes: Uint8Array): string {
  let binario = '';
  const trozo = 0x8000;
  for (let i = 0; i < bytes.length; i += trozo) {
    binario += String.fromCharCode(...bytes.subarray(i, i + trozo));
  }
  return btoa(binario);
}
