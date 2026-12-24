/*
  Tareas y materiales.

  Lo que la pantalla necesita y es fácil de arruinar sin darse cuenta: agrupar
  por rubro en el orden correcto, separar lo hecho de lo pendiente, y que un
  material comprado no pueda mentir sobre qué egreso lo pagó.
*/

import { validarCantidad } from './unidades';
import type { Resultado } from './planes';
import type { Movimiento } from './movimientos';

const si: Resultado = { ok: true };
const no = (motivo: string, mensaje: string): Resultado => ({ ok: false, motivo, mensaje });

/*
  Los diecisiete que trae la app de fábrica. Tienen que coincidir con los que
  inserta packages/db/migraciones/001-inicial.sql: hay un test que lee el SQL y
  los compara, porque si se separan, una obra nueva arranca con rubros
  distintos a los que el código espera.
*/
export const RUBROS_BASE = [
  { nombre: 'Albañilería', orden: 10 },
  { nombre: 'Plomería', orden: 20 },
  { nombre: 'Electricidad', orden: 30 },
  { nombre: 'Gas', orden: 40 },
  { nombre: 'Pintura', orden: 50 },
  { nombre: 'Carpintería', orden: 60 },
  { nombre: 'Herrería', orden: 70 },
  { nombre: 'Techos', orden: 80 },
  { nombre: 'Aberturas', orden: 90 },
  { nombre: 'Pisos y revestimientos', orden: 100 },
  { nombre: 'Movimiento de suelos', orden: 110 },
  { nombre: 'Estructura y hormigón', orden: 120 },
  { nombre: 'Climatización', orden: 130 },
  { nombre: 'Impermeabilización', orden: 140 },
  { nombre: 'Limpieza', orden: 150 },
  { nombre: 'Honorarios', orden: 160 },
  { nombre: 'Otros', orden: 999 },
] as const;

export interface Rubro {
  id: string;
  /** null: es uno de los base, lo ven todas las obras. */
  obraId: string | null;
  nombre: string;
  orden: number;
}

interface Anotado {
  id: string;
  obraId: string;
  /** null: todavía no tiene rubro. La pantalla lo manda al final. */
  rubroId: string | null;
  descripcion: string;
  orden: number;
  eliminadaEn?: string | null;
}

export interface Tarea extends Anotado {
  hechaEn?: string | null;
  /** Quién la dio por terminada. Solo un administrador puede. */
  hechaPor?: string | null;
}

export interface Material extends Anotado {
  cantidad?: number | null;
  unidad?: string | null;
  /** El egreso que lo pagó. Ata la lista de materiales al libro de plata. */
  movimientoId?: string | null;
  compradoEn?: string | null;
}

export const estaEliminada = (x: Anotado): boolean => Boolean(x.eliminadaEn);
export const estaHecha = (t: Tarea): boolean => Boolean(t.hechaEn);
export const estaComprado = (m: Material): boolean => Boolean(m.compradoEn);

// ───────────────────────────────────────────────────────────── validar

const LARGO_MAXIMO = 500;

function validarDescripcion(descripcion: string): Resultado {
  const limpia = descripcion.trim();
  if (!limpia) return no('sin_descripcion', 'Escribí qué hay que hacer.');
  if (limpia.length > LARGO_MAXIMO) {
    return no(
      'descripcion_larga',
      `Hasta ${LARGO_MAXIMO} caracteres. Si es más larga, probablemente sean varias tareas.`,
    );
  }
  return si;
}

export function validarTarea(t: Pick<Tarea, 'descripcion'>): Resultado {
  return validarDescripcion(t.descripcion);
}

export function validarMaterial(m: Pick<Material, 'descripcion' | 'cantidad' | 'unidad'>): Resultado {
  const d = validarDescripcion(m.descripcion);
  if (!d.ok) return d;

  if (m.cantidad === null || m.cantidad === undefined) {
    // Sin cantidad se puede: «arena, la que haga falta» es una línea legítima.
    if (m.unidad?.trim()) {
      return no('unidad_sin_cantidad', `Pusiste "${m.unidad.trim()}" pero no cuánto.`);
    }
    return si;
  }
  // Si se puede pedir 1,5 depende de la unidad, no de la cantidad.
  return validarCantidad(m.cantidad, m.unidad);
}

// ─────────────────────────────────────────────── cerrar y reabrir tareas

/**
 * Marca una tarea terminada. Quién puede hacerlo lo decide `permisos.ts`:
 * acá solo vive la transición de estado.
 */
export function cerrarTarea(
  t: Tarea,
  por: string,
  cuando = new Date().toISOString(),
): { ok: true; tarea: Tarea } | (Resultado & { ok: false }) {
  if (estaEliminada(t)) {
    return no('tarea_eliminada', 'Esta tarea está eliminada.') as Resultado & { ok: false };
  }
  if (estaHecha(t)) {
    return no('ya_hecha', 'Esta tarea ya estaba terminada.') as Resultado & { ok: false };
  }
  return { ok: true, tarea: { ...t, hechaEn: cuando, hechaPor: por } };
}

/** Vuelve a dejarla pendiente. Pasa: se cerró por error o la obra se rehizo. */
export function reabrirTarea(t: Tarea): { ok: true; tarea: Tarea } | (Resultado & { ok: false }) {
  if (!estaHecha(t)) {
    return no('no_estaba_hecha', 'Esta tarea ya estaba pendiente.') as Resultado & { ok: false };
  }
  return { ok: true, tarea: { ...t, hechaEn: null, hechaPor: null } };
}

// ──────────────────────────────────────────── materiales contra el libro

/*
  Un material comprado dice qué egreso lo pagó. Sin este chequeo, la lista de
  materiales y el libro de plata cuentan historias distintas: aparecen
  materiales «comprados» que no salen en ningún gasto, y nadie se entera hasta
  que los números no cierran.
*/
export function validarCompra(material: Material, movimiento: Movimiento | null): Resultado {
  if (!material.compradoEn) {
    if (material.movimientoId) {
      return no(
        'movimiento_sin_compra',
        'El material está atado a un gasto pero no figura como comprado.',
      );
    }
    return si;
  }
  if (!material.movimientoId || !movimiento) {
    return no('compra_sin_movimiento', 'Un material comprado tiene que decir qué gasto lo pagó.');
  }
  if (movimiento.tipo !== 'egreso') {
    return no('movimiento_no_es_egreso', 'Un material se paga con un egreso, no con un ' + movimiento.tipo + '.');
  }
  if (movimiento.anuladoEn) {
    return no(
      'movimiento_anulado',
      'El gasto que pagaba este material fue anulado. Marcalo como no comprado o atalo al gasto correcto.',
    );
  }
  return si;
}

// ────────────────────────────────────────────────── agrupar y ordenar

export interface Grupo<T> {
  rubro: Rubro | null;
  items: T[];
}

/*
  Agrupa por rubro en el orden de los rubros, y adentro de cada uno por el
  orden del item. Lo que no tiene rubro va al final, en su propio grupo: la
  pantalla lo muestra como «Sin rubro» y es lo que la persona tiene que
  acomodar.
*/
export function porRubro<T extends Anotado>(items: readonly T[], rubros: readonly Rubro[]): Grupo<T>[] {
  const porId = new Map(rubros.map((r) => [r.id, r]));
  const grupos = new Map<string, Grupo<T>>();
  const sinRubro: Grupo<T> = { rubro: null, items: [] };

  for (const item of items) {
    if (estaEliminada(item)) continue;
    const rubro = item.rubroId ? porId.get(item.rubroId) : undefined;
    if (!rubro) {
      sinRubro.items.push(item);
      continue;
    }
    let grupo = grupos.get(rubro.id);
    if (!grupo) {
      grupo = { rubro, items: [] };
      grupos.set(rubro.id, grupo);
    }
    grupo.items.push(item);
  }

  const salida = [...grupos.values()].sort(
    (a, b) => a.rubro!.orden - b.rubro!.orden || a.rubro!.nombre.localeCompare(b.rubro!.nombre, 'es'),
  );
  for (const g of salida) g.items.sort((a, b) => a.orden - b.orden);
  sinRubro.items.sort((a, b) => a.orden - b.orden);

  if (sinRubro.items.length) salida.push(sinRubro);
  return salida;
}

/**
 * Lo hecho va aparte de lo pendiente, como pidió la pantalla. Las terminadas
 * salen de la más reciente a la más vieja: lo último que se cerró es lo que
 * alguien quiere ver.
 */
export function separarTareas(tareas: readonly Tarea[]): { pendientes: Tarea[]; hechas: Tarea[] } {
  const pendientes: Tarea[] = [];
  const hechas: Tarea[] = [];
  for (const t of tareas) {
    if (estaEliminada(t)) continue;
    (estaHecha(t) ? hechas : pendientes).push(t);
  }
  pendientes.sort((a, b) => a.orden - b.orden);
  hechas.sort((a, b) => String(b.hechaEn).localeCompare(String(a.hechaEn)));
  return { pendientes, hechas };
}

export function separarMateriales(materiales: readonly Material[]): {
  porComprar: Material[];
  comprados: Material[];
} {
  const porComprar: Material[] = [];
  const comprados: Material[] = [];
  for (const m of materiales) {
    if (estaEliminada(m)) continue;
    (estaComprado(m) ? comprados : porComprar).push(m);
  }
  porComprar.sort((a, b) => a.orden - b.orden);
  comprados.sort((a, b) => String(b.compradoEn).localeCompare(String(a.compradoEn)));
  return { porComprar, comprados };
}

/** Cuántas de cada rubro quedan, para el resumen de arriba de la lista. */
export function avance(tareas: readonly Tarea[]): { hechas: number; total: number; porcentaje: number | null } {
  const vivas = tareas.filter((t) => !estaEliminada(t));
  const hechas = vivas.filter(estaHecha).length;
  return {
    hechas,
    total: vivas.length,
    porcentaje: vivas.length === 0 ? null : Math.round((hechas / vivas.length) * 100),
  };
}

/*
  De dónde salió un dato.

  Los nombres son los del enum `origen_dato` de la base, y tienen que coincidir
  exactamente. El código los tipaba como 'ia_texto' e 'ia_audio', que no existen
  allá: compilaba, y cualquier carga por IA reventaba al tocar Postgres. Un
  enum de SQL no lo puede atajar TypeScript, así que los nombres viven acá una
  sola vez y los dos lados leen de la misma lista.
*/
export type OrigenDato = 'manual' | 'texto' | 'audio' | 'whatsapp' | 'foto' | 'planilla';

/*
  Cómo se llama cada tipo de obra en pantalla.

  Estaba escondido adentro de una sola pantalla. Ahora lo necesitan la lista de
  obras y el detalle, y mañana el mensaje de WhatsApp —"Casa Aguirre
  (Refacción)"—, así que vive donde puedan verlo los tres. Un tipo que no
  conocemos se devuelve tal cual en vez de romper: es una fila vieja de la
  base, no un error de quien mira.
*/
const NOMBRES_DE_TIPO: Record<string, string> = {
  refaccion: 'Refacción',
  obra_nueva: 'Obra nueva',
  edificio: 'Edificio',
};

export const nombreDelTipo = (tipo: string): string => NOMBRES_DE_TIPO[tipo] ?? tipo;
