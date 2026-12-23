/*
  La llamada a Claude para interpretar una lista.

  Lo que decide qué se le pide y cómo se revisa lo que devuelve está en
  `@arquentina/core/importar`, con tests que corren sin red. Acá está solamente
  la llamada: el modelo, el caché, los errores y el costo.
*/

import Anthropic from '@anthropic-ai/sdk';
import { jsonSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/json-schema';
import {
  esquemaDeSalida,
  instrucciones,
  revisar,
  type ClaseImportacion,
  type ItemPropuesto,
  type RespuestaCruda,
  type Rubro,
} from '@arquentina/core';

export const MODELO = 'claude-opus-5-6';

/*
  Partir una lista en items y proponerle un rubro a cada uno es
  reconocimiento de patrones, no razonamiento. `low` alcanza y es mucho más
  barato, y hay dos redes abajo: `rubros.ts` revisa el rubro y una persona
  confirma antes de que entre nada.

  A medir con listas reales cuando lleguen. Si `low` falla seguido, sube a
  `medium`; si anda, vale probar Haiku, que cuesta cuarenta veces menos.
*/
export const ESFUERZO = 'low' as const;

/** Tope de salida. Una lista de obra de 200 items entra cómoda. */
const MAX_TOKENS = 16_000;

export interface Pedido {
  clase: ClaseImportacion;
  rubros: readonly Rubro[];
  /** El texto pegado, o la transcripción del audio. */
  texto: string;
}

export interface Importacion {
  items: ItemPropuesto[];
  /** Lo que devolvió Claude sin tocar, para poder revisar un error después. */
  crudo: RespuestaCruda;
  modelo: string;
  tokensEntrada: number;
  tokensSalida: number;
  tokensLeidosDeCache: number;
}

export class ErrorDeImportacion extends Error {
  constructor(
    message: string,
    readonly motivo: string,
    readonly reintentable: boolean,
  ) {
    super(message);
    this.name = 'ErrorDeImportacion';
  }
}

/** Para poder testear sin red: alcanza con algo que sepa hacer `messages.parse`. */
export type ClienteClaude = Pick<Anthropic['messages'], 'parse'>;

export const clientePorDefecto = (): ClienteClaude => new Anthropic().messages;

export const TEXTO_MAXIMO = 100_000;

export async function interpretar(
  pedido: Pedido,
  cliente: ClienteClaude = clientePorDefecto(),
): Promise<Importacion> {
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

  const respuesta = await cliente.parse({
    model: MODELO,
    max_tokens: MAX_TOKENS,
    /*
      Las instrucciones y la lista de rubros no cambian entre llamadas, así que
      se cachean: a partir de la segunda importación de la misma obra, esa
      parte del prompt cuesta una décima parte.
    */
    system: [
      {
        type: 'text',
        text: instrucciones(pedido.clase, pedido.rubros),
        cache_control: { type: 'ephemeral' },
      },
    ],
    messages: [{ role: 'user', content: texto }],
    output_config: {
      effort: ESFUERZO,
      format: jsonSchemaOutputFormat(esquemaDeSalida(pedido.clase) as never),
    },
    /*
      Si un clasificador de seguridad rechaza el pedido, la API lo reintenta
      sola en otro modelo en vez de devolver nada. Una lista de materiales no
      debería activarlo nunca, pero cuando pasa, pasa con el usuario mirando.
    */
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
  });

  /*
    Chequear `stop_reason` ANTES de leer el contenido. En Opus 5.6 una salida
    estructurada puede terminar en `schema_enforcement_failed` con HTTP 200: la
    respuesta llega bien y adentro no sirve.
  */
  switch (respuesta.stop_reason) {
    case 'schema_enforcement_failed':
      throw new ErrorDeImportacion(
        'La respuesta no respetó el formato. Probá de nuevo.',
        'formato_invalido',
        true,
      );
    case 'refusal':
      throw new ErrorDeImportacion(
        'No pudimos interpretar ese texto. Revisalo o cargá los items a mano.',
        'rechazado',
        false,
      );
    case 'max_tokens':
      throw new ErrorDeImportacion(
        'La lista es muy larga para interpretarla de una. Mandala en partes.',
        'salida_cortada',
        false,
      );
  }

  const crudo = respuesta.parsed_output as RespuestaCruda | null;
  if (!crudo?.items) {
    throw new ErrorDeImportacion('La respuesta vino vacía. Probá de nuevo.', 'sin_items', true);
  }

  return {
    items: revisar(crudo, pedido.clase, pedido.rubros),
    crudo,
    modelo: respuesta.model,
    tokensEntrada: respuesta.usage.input_tokens,
    tokensSalida: respuesta.usage.output_tokens,
    tokensLeidosDeCache: respuesta.usage.cache_read_input_tokens ?? 0,
  };
}

/*
  Lo que costó, en dólares. Va a `importaciones` para poder ver el gasto real
  por obra en el panel en vez de estimarlo.

  Precios de Opus 5.6 al 23/12/2026: US$4 por millón de tokens de entrada,
  US$20 de salida, US$0,20 el leído de caché. Confirmar antes de mostrarlos.
*/
export function costoEnDolares(i: Pick<Importacion, 'tokensEntrada' | 'tokensSalida' | 'tokensLeidosDeCache'>): number {
  const porMillon = (tokens: number, precio: number) => (tokens / 1_000_000) * precio;
  return (
    porMillon(i.tokensEntrada, 4) +
    porMillon(i.tokensSalida, 20) +
    porMillon(i.tokensLeidosDeCache, 0.2)
  );
}
