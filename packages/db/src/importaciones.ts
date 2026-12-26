/*
  El cupo de interpretaciones de la IA.

  Hay dos cosas en la app que le cuestan plata a ARQuentina cada vez que
  alguien las usa: pedirle a Gemini que ordene una lista escrita a mano, y
  pedirle que lea una foto de factura. Las dos son un pedido a un servicio
  que cobra por token.

  `packages/core` dice hace rato cuántas van por mes —tres en el plan gratis,
  doscientas en el pago— y hasta ahora no las contaba nadie. Esto las cuenta.

  El cupo es de la cuenta, no de la obra: si fuera por obra, crear obras
  sería la forma de multiplicarlo. Y se cuenta el PEDIDO, no la confirmación:
  lo que cuesta es la llamada, haya terminado la persona guardando algo o no.
*/

import { sql } from './cliente';
import { esUuid } from './uuid';

/** Lo que se le pide a la IA. La planilla no está porque no la lee la IA. */
export type ClaseDeInterpretacion = 'tareas' | 'materiales';

/** De dónde salió lo que hay que interpretar. */
export type OrigenDeInterpretacion = 'texto' | 'audio' | 'foto' | 'whatsapp';

/**
 * Cuántas interpretaciones pidió esta persona en el mes corriente.
 *
 * El mes es el calendario, no treinta días corridos: es lo que alguien
 * entiende por "este mes" cuando mira el cupo, y lo que dice la página de
 * planes.
 */
export async function interpretacionesDelMes(usuarioId: string): Promise<number> {
  if (!esUuid(usuarioId)) return 0;

  const filas = await sql()`
    select count(*)::int as cuantas
      from importaciones
     where creada_por = ${usuarioId}::uuid
       and creada_en >= date_trunc('month', now());
  `;
  return filas[0]?.cuantas ?? 0;
}

/**
 * Anotar que se pidió una interpretación.
 *
 * Se llama ANTES de la respuesta de Gemini y no después, a propósito: si se
 * anotara al final, una llamada que falla a mitad de camino saldría gratis
 * del cupo y ya se habría pagado igual. Guardar de más es contar bien.
 */
export async function registrarInterpretacion(datos: {
  obraId: string;
  clase: ClaseDeInterpretacion;
  origen: OrigenDeInterpretacion;
  textoCrudo: string | null;
  creadaPor: string;
  modelo: string | null;
}): Promise<void> {
  await sql()`
    insert into importaciones (obra_id, clase, origen, texto_crudo, creada_por, modelo)
    values (${datos.obraId}::uuid, ${datos.clase}::clase_importacion,
            ${datos.origen}::origen_dato, ${datos.textoCrudo},
            ${datos.creadaPor}::uuid, ${datos.modelo});
  `;
}
