/*
  De una planilla a items para revisar.

  ── Por qué esto no llama a la IA ─────────────────────────────────────────

  Una lista pegada a mano llega como salió de la cabeza de alguien: renglones
  sin rubro, cantidades escritas de seis formas, abreviaturas. Eso necesita
  que un modelo lo ordene, y esa llamada cuesta plata.

  Una planilla no: las columnas ya están, porque las definimos nosotros en el
  archivo que la persona bajó. Leerla es mapear columnas, y eso no cuesta
  nada. Por eso la planilla funciona en el plan gratis y pegar texto no.

  Lo que sale de acá entra al MISMO `revisar()` que usa el camino de la IA, y
  termina en la misma pantalla de confirmación. Una sola revisión para los dos
  caminos: si el día de mañana cambia cómo se asigna un rubro, cambia para los
  dos a la vez.
*/

import type { ClaseImportacion, ItemCrudo, RespuestaCruda } from './importar';
import { MAXIMO_DE_FILAS } from './xlsx';

export interface DefinicionDeColumna {
  /** Cómo se llama en la planilla que generamos. */
  titulo: string;
  ancho: number;
  /** Otros nombres que aceptamos si alguien la renombró o armó la suya. */
  tambien: readonly string[];
  /** Sin esta columna no hay nada que importar. */
  obligatoria: boolean;
}

export const COLUMNAS: Record<ClaseImportacion, readonly DefinicionDeColumna[]> = {
  tareas: [
    { titulo: 'Rubro', ancho: 26, tambien: ['categoria', 'gremio', 'especialidad'], obligatoria: false },
    { titulo: 'Tarea', ancho: 64, tambien: ['descripcion', 'detalle', 'trabajo', 'item'], obligatoria: true },
  ],
  materiales: [
    { titulo: 'Rubro', ancho: 26, tambien: ['categoria', 'gremio', 'especialidad'], obligatoria: false },
    { titulo: 'Material', ancho: 52, tambien: ['descripcion', 'detalle', 'item', 'producto'], obligatoria: true },
    { titulo: 'Cantidad', ancho: 14, tambien: ['cant', 'cantidades'], obligatoria: false },
    { titulo: 'Unidad', ancho: 14, tambien: ['un', 'medida', 'unidades'], obligatoria: false },
  ],
};

export const TITULO_DE_PLANILLA: Record<ClaseImportacion, string> = {
  tareas: 'Tareas de la obra',
  materiales: 'Materiales de la obra',
};

export const INSTRUCCION_DE_PLANILLA =
  'Escribí abajo del encabezado oscuro. Lo de arriba es un ejemplo y no se importa. ' +
  'El rubro podés dejarlo vacío: lo completamos nosotros.';

export const EJEMPLOS: Record<ClaseImportacion, ReadonlyArray<readonly string[]>> = {
  tareas: [
    ['Plomería', 'Colocar el termotanque del lavadero'],
    ['', 'Pintar el frente, dos manos'],
  ],
  materiales: [
    ['Albañilería', 'Cemento de albañilería', '40', 'bolsa'],
    ['', 'Hormigón elaborado H21', '2,5', 'm3'],
  ],
};

export interface PlanillaLeida {
  cruda: RespuestaCruda;
  /** En qué fila de la planilla estaba el encabezado. Para los mensajes. */
  filaDelEncabezado: number;
  /** Renglones que se saltearon por estar vacíos. */
  vacias: number;
  /** Columnas de la planilla que no reconocimos, por si alguien se equivocó. */
  columnasIgnoradas: string[];
}

export class PlanillaSinColumnas extends Error {
  constructor(clase: ClaseImportacion) {
    const cual = clase === 'tareas' ? 'Tarea' : 'Material';
    super(
      `No encontramos la columna "${cual}". Bajá la planilla base y escribí abajo del encabezado.`,
    );
    this.name = 'PlanillaSinColumnas';
  }
}

/** Para comparar títulos: sin mayúsculas, sin tildes, sin lo que no es letra. */
export function comoSeCompara(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Las filas de una planilla, pasadas a lo que entiende `revisar()`.
 *
 * Busca el encabezado en vez de dar por hecho que está en la fila 1: quien
 * baja la planilla puede borrar el título, agregar una fila con el nombre de
 * la obra, o mandar una planilla suya que arranca en cualquier lado.
 */
export function leerFilasDePlanilla(
  filas: ReadonlyArray<readonly string[]>,
  clase: ClaseImportacion,
): PlanillaLeida {
  const definiciones = COLUMNAS[clase];
  const encabezado = buscarEncabezado(filas, definiciones);
  if (!encabezado) throw new PlanillaSinColumnas(clase);

  const { fila: filaDelEncabezado, donde, ignoradas } = encabezado;
  const items: ItemCrudo[] = [];
  let vacias = 0;

  for (let i = filaDelEncabezado + 1; i < filas.length && items.length < MAXIMO_DE_FILAS; i++) {
    const fila = filas[i] ?? [];
    const leer = (titulo: string): string | null => {
      const j = donde[titulo];
      if (j === undefined) return null;
      const valor = (fila[j] ?? '').trim();
      return valor === '' ? null : valor;
    };

    const descripcion = leer(clase === 'tareas' ? 'Tarea' : 'Material');
    if (!descripcion) {
      /*
        Una fila sin descripción no es un item, aunque tenga rubro o cantidad.
        Pasa siempre: alguien escribe el rubro de la próxima tanda y se va a
        almorzar. Importarla crearía una tarea sin nombre.
      */
      if (fila.some((c) => c.trim() !== '')) vacias++;
      continue;
    }

    const crudo: ItemCrudo = { descripcion, rubro: leer('Rubro') };

    if (clase === 'materiales') {
      /*
        La cantidad se deja como texto. Pasarla a número acá sería adivinar:
        "1.500" es mil quinientos para Excel en inglés y uno coma cinco acá.
        `revisar()` la valida con las reglas de la unidad, que es donde esa
        decisión ya está tomada y testeada.
      */
      const cantidad = leer('Cantidad');
      crudo.cantidad = cantidad === null ? null : Number(cantidad.replace(/\./g, '').replace(',', '.'));
      if (crudo.cantidad !== null && !Number.isFinite(crudo.cantidad)) crudo.cantidad = null;
      crudo.unidad = leer('Unidad');
    }

    items.push(crudo);
  }

  return { cruda: { items }, filaDelEncabezado, vacias, columnasIgnoradas: ignoradas };
}

/*
  Dónde está el encabezado y qué columna es cuál.

  Se miran las primeras filas y se queda con la primera que tenga la columna
  obligatoria. No alcanza con "la fila 1": la planilla que generamos tiene
  título y ejemplos arriba, y una planilla que armó alguien puede tener
  cualquier cosa.
*/
function buscarEncabezado(
  filas: ReadonlyArray<readonly string[]>,
  definiciones: readonly DefinicionDeColumna[],
): { fila: number; donde: Record<string, number>; ignoradas: string[] } | null {
  const hastaDonde = Math.min(filas.length, 20);

  for (let i = 0; i < hastaDonde; i++) {
    const fila = filas[i] ?? [];
    const donde: Record<string, number> = {};
    const usadas = new Set<number>();

    for (const def of definiciones) {
      const nombres = [comoSeCompara(def.titulo), ...def.tambien.map(comoSeCompara)];
      const j = fila.findIndex(
        (celda, k) => !usadas.has(k) && nombres.includes(comoSeCompara(celda)),
      );
      if (j >= 0) {
        donde[def.titulo] = j;
        usadas.add(j);
      }
    }

    const faltaAlguna = definiciones.some((d) => d.obligatoria && donde[d.titulo] === undefined);
    if (faltaAlguna) continue;

    const ignoradas = fila
      .map((celda, k) => (usadas.has(k) ? '' : celda.trim()))
      .filter((celda) => celda !== '');

    return { fila: i, donde, ignoradas };
  }

  return null;
}
