/*
  Interpretar una lista ancha y mal escrita.

  Es la promesa central del producto: el arquitecto pega lo que tenía en un
  WhatsApp, o manda un audio, y sale una lista ordenada por rubro.

  ── Qué hace Claude y qué hacemos nosotros ──────────────────────────────

  Claude parte el texto en items y propone un rubro. Nada más. No decide el
  rubro final, no valida cantidades, no toca la base.

  Lo demás pasa acá, con tests que corren en milisegundos:

    - el rubro propuesto se traduce al de la obra, o se marca dudoso (rubros.ts)
    - la cantidad se valida contra su unidad (unidades.ts)
    - lo que no se pudo decidir queda marcado para que una persona lo mire

  Por qué así: un prompt no se puede testear sin gastar plata y sin esperar.
  Todo lo que se pueda sacar del prompt y poner en código con tests, se saca.
*/

import { asignarRubros, type RubroEncontrado } from './rubros.js';
import { buscarUnidad, validarCantidad } from './unidades.js';
import type { Rubro } from './obra.js';

export type ClaseImportacion = 'tareas' | 'materiales';

/** Un item tal como lo devuelve Claude, antes de que lo toquemos. */
export interface ItemCrudo {
  descripcion: string;
  /** El rubro que propuso. null cuando no se animó. */
  rubro?: string | null;
  /** Solo en materiales. null cuando el texto no decía cuánto. */
  cantidad?: number | null;
  unidad?: string | null;
}

export interface RespuestaCruda {
  items: ItemCrudo[];
}

/** Un item ya revisado, listo para la pantalla de confirmación. */
export interface ItemPropuesto extends RubroEncontrado {
  descripcion: string;
  rubroSugerido: string | null;
  cantidad: number | null;
  /** El código de la unidad si la reconocimos; si no, lo que escribió. */
  unidad: string | null;
  /** Qué hay que mirar de este item antes de confirmarlo. */
  avisos: Aviso[];
}

export interface Aviso {
  motivo: string;
  mensaje: string;
}

// ───────────────────────────────────────────────── el esquema de salida

/*
  Lo que Claude tiene que devolver. Va en `output_config.format` como
  structured output, así que la forma la garantiza la API y no hace falta
  defenderse de un JSON mal armado.

  `additionalProperties: false` y `required` en todo: sin eso, un campo de más
  o de menos pasa y se descubre en producción.
*/
export const esquemaDeSalida = (clase: ClaseImportacion) =>
  ({
    type: 'object',
    additionalProperties: false,
    required: ['items'],
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: clase === 'materiales' ? ['descripcion', 'rubro', 'cantidad', 'unidad'] : ['descripcion', 'rubro'],
          properties: {
            descripcion: {
              type: 'string',
              description: 'La tarea o el material, en una línea, con la primera en mayúscula.',
            },
            rubro: {
              type: ['string', 'null'],
              description: 'El rubro al que pertenece, o null si no se puede saber del texto.',
            },
            ...(clase === 'materiales'
              ? {
                  cantidad: {
                    type: ['number', 'null'],
                    description: 'Cuánto. null si el texto no lo dice. NO inventar.',
                  },
                  unidad: {
                    type: ['string', 'null'],
                    description: 'La unidad tal como está escrita en el texto. null si no dice.',
                  },
                }
              : {}),
          },
        },
      },
    },
  }) as const;

// ────────────────────────────────────────────────────────────── el prompt

/*
  Las instrucciones. Van en el system prompt, que es lo que conviene cachear:
  no cambia entre llamadas y la lista de rubros tampoco.

  Lo que NO se le pide a Claude: elegir entre dos rubros posibles. Para eso
  está rubros.ts, que marca lo dudoso y deja que decida una persona. Pedirle al
  modelo que resuelva una ambigüedad del oficio es pedirle que adivine.
*/
export function instrucciones(clase: ClaseImportacion, rubros: readonly Rubro[]): string {
  const lista = rubros.map((r) => `- ${r.nombre}`).join('\n');
  const que = clase === 'tareas' ? 'tareas' : 'materiales';

  return `Sos parte de una app para seguir obras de construcción en Argentina. Tu trabajo es ordenar listas de ${que} escritas a las apuradas.

El texto que te llega puede venir de un WhatsApp, de una nota de voz transcripta o de un papel. Va a estar mal escrito: sin mayúsculas, sin puntuación, con abreviaturas del oficio, con varias cosas en un mismo renglón.

## Qué tenés que hacer

Partirlo en ${que} sueltas, una por item.

- **Una cosa por item.** «cambiar la instalacion electrica y pintar el living» son dos.
- **Respetá lo que dice.** No agregues ${que} que no estén, por obvias que te parezcan. Si la lista no menciona los cimientos, no los pongas.
- **No resumas ni interpretes de más.** «arreglar la perdida de agua de la cocina» queda así, no se convierte en «reparación de instalación sanitaria».
- **Arreglá la escritura, no el contenido.** Primera letra en mayúscula, acentos donde van, abreviaturas del oficio expandidas si son claras («h°a°» es «hormigón armado»).
- **Lo que no sea ${que} de obra, igual va.** «hablar con el cliente del presupuesto» es una tarea legítima: ponela con rubro null.

## El rubro

Proponé uno de esta lista:

${lista}

- Si el texto no alcanza para saberlo, poné **null**. Es mejor que adivinar.
- **Si podría ser de dos rubros, poné el que más probable te parezca igual.** La app tiene su propia verificación y le pregunta a la persona cuando hace falta; no es tu problema resolver la ambigüedad.
${
  clase === 'materiales'
    ? `
## La cantidad

- **Solo si está en el texto.** Si dice «cemento» sin número, la cantidad es null. **Nunca la inventes**: un número inventado se convierte en una compra equivocada.
- La unidad, tal como está escrita: «bolsas», «m2», «m³», «kg». No la traduzcas ni la normalices.
- «3 bolsas de cemento» → descripción «Cemento», cantidad 3, unidad «bolsas». El material es el cemento; la bolsa es cómo se mide.
`
    : ''
}
## Si el texto no tiene nada

Devolvé la lista vacía. No inventes ${que} para llenarla.`;
}

// ─────────────────────────────────────────── revisar lo que devolvió

/**
 * Pasa lo crudo a lo que va a ver la persona: rubro resuelto o marcado dudoso,
 * cantidad validada, y los avisos de lo que hay que mirar.
 *
 * No escribe nada. Lo que sale de acá va a la pantalla de confirmación, y
 * recién cuando una persona confirma entra a la obra.
 */
export function revisar(
  respuesta: RespuestaCruda,
  clase: ClaseImportacion,
  rubros: readonly Rubro[],
): ItemPropuesto[] {
  const limpios = respuesta.items
    .map((x) => ({ ...x, descripcion: x.descripcion?.trim() ?? '' }))
    .filter((x) => x.descripcion.length > 0);

  const conRubro = asignarRubros(
    limpios.map((x) => ({ ...x, rubroSugerido: x.rubro ?? null })),
    rubros,
  );

  return conRubro.map((x) => {
    const avisos: Aviso[] = [];

    if (x.dudoso) {
      avisos.push({
        motivo: 'rubro_dudoso',
        mensaje: `Puede ser ${x.candidatos.map((c) => c.nombre).join(' o ')}. Elegí cuál.`,
      });
    } else if (!x.rubro) {
      avisos.push({ motivo: 'sin_rubro', mensaje: 'No pudimos darle rubro. Elegí uno.' });
    }

    let cantidad = x.cantidad ?? null;
    let unidad: string | null = x.unidad?.trim() || null;

    if (clase === 'materiales' && cantidad !== null) {
      const r = validarCantidad(cantidad, unidad);
      if (!r.ok) {
        avisos.push({ motivo: r.motivo, mensaje: r.mensaje });
        // Se deja la cantidad a la vista para que la persona la corrija: si la
        // borráramos, perdería el número que dictó y tendría que acordarse.
      }
    }

    // La unidad reconocida se guarda normalizada; la que no, tal cual vino.
    const conocida = buscarUnidad(unidad);
    if (conocida) unidad = conocida.codigo;

    if (clase === 'materiales' && cantidad === null && unidad) {
      avisos.push({ motivo: 'unidad_sin_cantidad', mensaje: `Dice "${x.unidad?.trim()}" pero no cuánto.` });
    }

    return {
      descripcion: x.descripcion,
      rubroSugerido: x.rubroSugerido,
      cantidad,
      unidad,
      rubro: x.rubro,
      dudoso: x.dudoso,
      candidatos: x.candidatos,
      avisos,
    };
  });
}

/** Cuántos items necesitan que alguien los mire antes de confirmar. */
export const cuantosNecesitanRevision = (items: readonly ItemPropuesto[]): number =>
  items.filter((x) => x.avisos.length > 0).length;

/** ¿Se puede confirmar de una, sin tocar nada? */
export const sePuedeConfirmarDeUna = (items: readonly ItemPropuesto[]): boolean =>
  items.length > 0 && items.every((x) => x.avisos.length === 0);
