import { HOJAS_DE_PLANILLA, armarLibro } from '@arquentina/core';

/*
  La planilla base, para bajar y llenar.

  Es un solo archivo con dos hojas, Tareas y Materiales, y no dos archivos.
  Quien la baja la guarda y la reusa sin preguntarse cuál de las dos era, y
  una obra se piensa junta: esto hay que hacerlo, esto hay que comprarlo.

  No pide sesión a propósito. Es el mismo archivo para todos, no tiene un
  dato de nadie, y así se lo puede reenviar por mail al contratista que la va
  a llenar sin obligarlo a crearse una cuenta para bajarla.

  No lee nada del pedido, así que con cacheComponents Next la trata sola como
  estática y se genera en la compilación. Por eso no hay `export const
  dynamic`, que con cacheComponents es un error de build.
*/
export function GET(): Response {
  const bytes = armarLibro(HOJAS_DE_PLANILLA);

  return new Response(bytes as BodyInit, {
    headers: {
      'content-type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': 'attachment; filename="ARQuentina-planilla.xlsx"',
      'content-length': String(bytes.length),
    },
  });
}
