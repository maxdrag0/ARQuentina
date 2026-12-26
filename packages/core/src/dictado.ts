/*
  Dictar en la obra.

  Alguien aprieta un botón, habla, y de ahí sale una lista de cosas para
  confirmar: un gasto, una tarea terminada, tres materiales. Es el mismo
  criterio de siempre —la IA propone, una persona confirma— con una diferencia
  que importa: acá NO se le dice de antemano de qué está hablando.

  La importación de listas sabe que lo pegado son tareas, porque la persona
  entró a la pantalla de tareas. Un audio que se graba parado en la obra no
  sabe nada: "pagamos mil de ferretería y lo del espejo ya está" son dos cosas
  de dos clases. Clasificar es el trabajo.

  Nada de lo que sale de acá toca la base. Sale una propuesta con avisos, y la
  pantalla de confirmación es la que decide.
*/

import type { Aviso } from './importar';
import type { Rubro } from './obra';
import { asignarRubros, type RubroEncontrado } from './rubros';
import { buscarUnidad, validarCantidad } from './unidades';

/** Las seis cosas que alguien puede pedir hablando. */
export type ClaseDeAccion =
  | 'gasto'
  | 'ingreso'
  | 'tarea_nueva'
  | 'tarea_terminada'
  | 'material_nuevo'
  | 'material_comprado';

const CLASES: readonly string[] = [
  'gasto',
  'ingreso',
  'tarea_nueva',
  'tarea_terminada',
  'material_nuevo',
  'material_comprado',
];

/** Una fila que ya existe en la obra y a la que un dictado puede apuntar. */
export interface Fila {
  id: string;
  descripcion: string;
}

/*
  Lo que la obra es, para que el modelo pueda ubicarse.

  Las tareas y los materiales van porque "lo del espejo ya está" solo se puede
  resolver teniendo la lista delante. Se mandan numeradas y el modelo contesta
  con el número: pedirle que repita la descripción invita a que la reescriba
  un poco y después no coincida con nada.
*/
export interface ContextoDeObra {
  rubros: readonly Rubro[];
  monedaPrincipal: string;
  monedaSecundaria: string | null;
  tareasAbiertas: readonly Fila[];
  materialesPendientes: readonly Fila[];
}

/** Una acción tal como la devuelve el modelo, antes de que la toquemos. */
export interface AccionCruda {
  clase?: string | null;
  descripcion?: string | null;
  monto?: number | null;
  moneda?: string | null;
  rubro?: string | null;
  cantidad?: number | null;
  unidad?: string | null;
  /** El número de la lista que le pasamos. Solo para terminar o comprar. */
  numero?: number | null;
}

export interface DictadoCrudo {
  acciones: AccionCruda[];
}

/** Una acción revisada, lista para la pantalla de confirmación. */
export interface AccionPropuesta extends RubroEncontrado {
  clase: ClaseDeAccion;
  descripcion: string;
  /** En unidades, con dos decimales. null cuando no se entendió cuánto. */
  monto: number | null;
  moneda: string | null;
  cantidad: number | null;
  unidad: string | null;
  /** La fila que ya existe, para terminar o comprar. */
  apunta: Fila | null;
  avisos: Aviso[];
  /** Si tiene algo sin resolver, la pantalla no la deja confirmar sola. */
  completa: boolean;
}

/** Tope de largo, el mismo que impone la base. */
export const DESCRIPCION_MAXIMA = 500;

/*
  Un tope alto a propósito. No es una validación de negocio —una obra puede
  tener un pago de cualquier tamaño— sino un atajo contra el número delirante
  que sale de entender mal un audio: "mil quinientos" oído como 1500000000.
  Arriba de esto se muestra igual, pero marcado.
*/
export const MONTO_PARA_MIRAR = 100_000_000;

const esMoneda = (x: unknown): x is string => typeof x === 'string' && /^[A-Z]{3}$/.test(x);

const dosDecimales = (n: number): number => Math.round(n * 100) / 100;

const laPide = (clase: ClaseDeAccion): boolean => clase === 'gasto' || clase === 'ingreso';

const esNueva = (clase: ClaseDeAccion): boolean =>
  clase === 'tarea_nueva' || clase === 'material_nuevo';

const apuntaAFila = (clase: ClaseDeAccion): boolean =>
  clase === 'tarea_terminada' || clase === 'material_comprado';

/**
 * Revisar lo que dictó alguien.
 *
 * Lo que no se entiende se descarta sin ruido: una acción sin clase conocida
 * no se puede ni mostrar. Lo que se entiende a medias se muestra CON el aviso,
 * porque el número que dijo la persona es información aunque esté mal, y
 * borrarlo la obliga a acordarse de lo que dijo.
 */
export function revisarDictado(
  crudo: DictadoCrudo,
  contexto: ContextoDeObra,
): AccionPropuesta[] {
  if (!crudo || !Array.isArray(crudo.acciones)) return [];

  const monedas = [contexto.monedaPrincipal, contexto.monedaSecundaria].filter(esMoneda);

  /*
    Primero se decide la clase y se tira lo que no sirve. Recién después se
    buscan rubros, que es la parte cara: no tiene sentido buscarle rubro a una
    acción que se va a descartar.
  */
  const utiles = crudo.acciones
    .map((a) => ({
      ...a,
      clase: typeof a.clase === 'string' ? a.clase : '',
      descripcion: typeof a.descripcion === 'string' ? a.descripcion.trim() : '',
    }))
    .filter((a): a is typeof a & { clase: ClaseDeAccion } => CLASES.includes(a.clase))
    .filter((a) => {
      /*
        Terminar algo no necesita descripción, porque la descripción es la de
        la fila que ya existe. Todo lo demás sin texto no se puede mostrar.
      */
      if (apuntaAFila(a.clase)) return true;
      return a.descripcion.length > 0;
    });

  const conRubro = asignarRubros(
    utiles.map((a) => ({ ...a, rubroSugerido: a.rubro ?? null })),
    contexto.rubros,
  );

  return conRubro.map((a) => {
    const avisos: Aviso[] = [];
    const clase = a.clase;

    let descripcion = a.descripcion;
    if (descripcion.length > DESCRIPCION_MAXIMA) {
      descripcion = descripcion.slice(0, DESCRIPCION_MAXIMA);
      avisos.push({ motivo: 'descripcion_cortada', mensaje: 'Quedó muy largo y se cortó.' });
    }

    // ── a qué fila apunta ───────────────────────────────────────────────
    let apunta: Fila | null = null;
    if (apuntaAFila(clase)) {
      const lista =
        clase === 'tarea_terminada' ? contexto.tareasAbiertas : contexto.materialesPendientes;
      const i = typeof a.numero === 'number' ? a.numero - 1 : -1;

      apunta = Number.isInteger(i) && i >= 0 && i < lista.length ? (lista[i] ?? null) : null;
      if (!apunta) {
        avisos.push({
          motivo: 'no_sabemos_cual',
          mensaje:
            clase === 'tarea_terminada'
              ? 'No supimos de qué tarea hablabas. Elegila.'
              : 'No supimos de qué material hablabas. Elegilo.',
        });
      }
      if (apunta) descripcion = apunta.descripcion;
    }

    // ── la plata ────────────────────────────────────────────────────────
    let monto: number | null = null;
    let moneda: string | null = null;

    if (laPide(clase)) {
      const crudoMonto = typeof a.monto === 'number' && Number.isFinite(a.monto) ? a.monto : null;

      if (crudoMonto === null || crudoMonto <= 0) {
        avisos.push({ motivo: 'sin_monto', mensaje: 'No entendimos de cuánto. Escribilo.' });
      } else {
        monto = dosDecimales(crudoMonto);
        /*
          Que se redondeó se avisa. La plata lleva dos decimales y punto, pero
          si alguien dictó un número con tres y la pantalla muestra otro sin
          decir nada, parece que la app se equivocó.
        */
        if (monto !== crudoMonto) {
          avisos.push({ motivo: 'monto_redondeado', mensaje: 'Lo redondeamos a dos decimales.' });
        }
        if (monto > MONTO_PARA_MIRAR) {
          avisos.push({ motivo: 'monto_grande', mensaje: 'Es un número grande. Miralo bien.' });
        }
      }

      const dicha = typeof a.moneda === 'string' ? a.moneda.trim().toUpperCase() : '';
      if (esMoneda(dicha) && monedas.includes(dicha)) {
        moneda = dicha;
      } else {
        /*
          Sin moneda clara va la principal de la obra, que es lo que se usa en
          el noventa y pico por ciento de los movimientos. Se avisa igual: una
          obra con dos monedas no puede adivinar en silencio.
        */
        moneda = contexto.monedaPrincipal;
        if (dicha && !monedas.includes(dicha)) {
          avisos.push({
            motivo: 'moneda_ajena',
            mensaje: `La obra no lleva ${dicha}. Lo pusimos en ${contexto.monedaPrincipal}.`,
          });
        } else if (contexto.monedaSecundaria) {
          avisos.push({
            motivo: 'moneda_supuesta',
            mensaje: `No dijiste la moneda. Lo pusimos en ${contexto.monedaPrincipal}.`,
          });
        }
      }
    }

    // ── cuánto, para materiales nuevos ──────────────────────────────────
    let cantidad: number | null = null;
    let unidad: string | null = null;

    if (clase === 'material_nuevo') {
      cantidad = typeof a.cantidad === 'number' && Number.isFinite(a.cantidad) ? a.cantidad : null;
      unidad = typeof a.unidad === 'string' ? a.unidad.trim() || null : null;

      if (cantidad !== null) {
        const r = validarCantidad(cantidad, unidad);
        if (!r.ok) avisos.push({ motivo: r.motivo, mensaje: r.mensaje });
      }

      const conocida = buscarUnidad(unidad);
      if (conocida) unidad = conocida.codigo;

      if (cantidad === null && unidad) {
        avisos.push({ motivo: 'unidad_sin_cantidad', mensaje: 'Dice la unidad pero no cuánto.' });
      }
    }

    // ── el rubro ────────────────────────────────────────────────────────
    const necesitaRubro = esNueva(clase) || clase === 'gasto';
    if (necesitaRubro) {
      if (a.dudoso) {
        avisos.push({
          motivo: 'rubro_dudoso',
          mensaje: `Puede ser ${a.candidatos.map((c) => c.nombre).join(' o ')}. Elegí cuál.`,
        });
      } else if (!a.rubro) {
        avisos.push({ motivo: 'sin_rubro', mensaje: 'No pudimos darle rubro. Elegí uno.' });
      }
    }

    return {
      clase,
      descripcion,
      monto,
      moneda,
      cantidad,
      unidad,
      apunta,
      rubro: necesitaRubro ? a.rubro : null,
      dudoso: necesitaRubro ? a.dudoso : false,
      candidatos: necesitaRubro ? a.candidatos : [],
      avisos,
      completa: avisos.length === 0,
    };
  });
}

/*
  Cómo se le muestra al modelo lo que la obra ya tiene.

  Numerado desde 1 porque es lo que una persona lee en voz alta, y porque un
  modelo que cuenta desde 0 se equivoca más seguido. El `-1` de la conversión
  está arriba, en un solo lugar.
*/
export function numerar(filas: readonly Fila[]): string {
  return filas.map((f, i) => `${i + 1}. ${f.descripcion}`).join('\n');
}
