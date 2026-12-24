import {
  COLUMNAS,
  EJEMPLOS,
  INSTRUCCION_DE_PLANILLA,
  TITULO_DE_PLANILLA,
  armarPlanilla,
  type ClaseImportacion,
} from '@arquentina/core';

/*
  La planilla base que se baja antes de subir nada.

  No pide obra ni sesión a propósito: es el mismo archivo para todo el mundo,
  no tiene ni un dato de nadie, y así el link se puede reenviar por mail al
  contratista que va a llenarla sin obligarlo a tener cuenta. Quien no tenga
  cuenta no va a poder subirla, pero sí llenarla y devolverla, que es
  exactamente como se trabaja en una obra.

  No lee nada de la petición, así que con cacheComponents Next la trata sola
  como estática: las dos variantes se generan en la compilación. Por eso no
  hay `export const dynamic`, que con cacheComponents es un error de build.
*/

const NOMBRES: Record<ClaseImportacion, string> = {
  tareas: 'Tareas',
  materiales: 'Materiales',
};

export function generateStaticParams() {
  return [{ clase: 'tareas' }, { clase: 'materiales' }];
}

export async function GET(_pedido: Request, contexto: RouteContext<'/planilla/[clase]'>) {
  const { clase } = await contexto.params;
  if (clase !== 'tareas' && clase !== 'materiales') {
    return new Response('No existe esa planilla.', { status: 404 });
  }

  const bytes = armarPlanilla({
    nombreDeLaHoja: NOMBRES[clase],
    titulo: `ARQuentina · ${TITULO_DE_PLANILLA[clase]}`,
    instruccion: INSTRUCCION_DE_PLANILLA,
    columnas: COLUMNAS[clase],
    ejemplos: EJEMPLOS[clase],
  });

  return new Response(bytes as BodyInit, {
    headers: {
      'content-type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      /*
        El nombre con el que se guarda. Sin esto el navegador la baja como
        "tareas" sin extensión y Windows no sabe abrirla.
      */
      'content-disposition': `attachment; filename="ARQuentina-${clase}.xlsx"`,
      'cache-control': 'public, max-age=3600',
    },
  });
}
