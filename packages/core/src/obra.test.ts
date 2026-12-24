import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  RUBROS_BASE,
  avance,
  cerrarTarea,
  estaHecha,
  nombreDelTipo,
  porRubro,
  reabrirTarea,
  separarMateriales,
  separarTareas,
  validarCompra,
  validarMaterial,
  validarTarea,
  type Material,
  type Rubro,
  type Tarea,
} from './obra';
import type { Movimiento } from './movimientos';

const OBRA = 'obra-1';

const rubro = (id: string, nombre: string, orden: number): Rubro => ({ id, obraId: null, nombre, orden });
const plomeria = rubro('r-plom', 'Plomería', 20);
const electricidad = rubro('r-elec', 'Electricidad', 30);
const albanileria = rubro('r-alba', 'Albañilería', 10);
const rubros = [electricidad, albanileria, plomeria];

const tarea = (t: Partial<Tarea> & Pick<Tarea, 'descripcion'>): Tarea => ({
  id: crypto.randomUUID(),
  obraId: OBRA,
  rubroId: null,
  orden: 0,
  ...t,
});

const material = (m: Partial<Material> & Pick<Material, 'descripcion'>): Material => ({
  id: crypto.randomUUID(),
  obraId: OBRA,
  rubroId: null,
  orden: 0,
  ...m,
});

describe('los rubros base no se separan del SQL', () => {
  /*
    El riesgo real: alguien agrega un rubro en el SQL y no en el código, o al
    revés, y una obra nueva arranca con rubros distintos a los que el código
    espera. Este test lee la migración y los compara.
  */
  it('coinciden con los que inserta la migración', () => {
    const sql = readFileSync(
      fileURLToPath(new URL('../../db/migraciones/001-inicial.sql', import.meta.url)),
      'utf8',
    );
    const bloque = sql.slice(sql.indexOf('insert into rubros'));
    const delSql = [...bloque.matchAll(/\(null, '([^']+)', (\d+)\)/g)].map((m) => ({
      nombre: m[1]!,
      orden: Number(m[2]),
    }));
    expect(delSql.length).toBe(17);
    expect(delSql).toEqual(RUBROS_BASE.map((r) => ({ nombre: r.nombre, orden: r.orden })));
  });

  it('«Otros» va último', () => {
    const ultimo = [...RUBROS_BASE].sort((a, b) => a.orden - b.orden).at(-1);
    expect(ultimo?.nombre).toBe('Otros');
  });
});

describe('agrupar por rubro', () => {
  const tareas = [
    tarea({ descripcion: 'Cablear el tablero', rubroId: electricidad.id, orden: 1 }),
    tarea({ descripcion: 'Levantar la pared del fondo', rubroId: albanileria.id, orden: 2 }),
    tarea({ descripcion: 'Bocas del living', rubroId: electricidad.id, orden: 0 }),
  ];

  it('sale en el orden de los rubros, no en el de los items', () => {
    const g = porRubro(tareas, rubros);
    expect(g.map((x) => x.rubro?.nombre)).toEqual(['Albañilería', 'Electricidad']);
  });

  it('adentro de cada rubro ordena por el orden del item', () => {
    const g = porRubro(tareas, rubros);
    const elec = g.find((x) => x.rubro?.id === electricidad.id)!;
    expect(elec.items.map((t) => t.descripcion)).toEqual(['Bocas del living', 'Cablear el tablero']);
  });

  it('lo que no tiene rubro va al final, en su propio grupo', () => {
    const g = porRubro([...tareas, tarea({ descripcion: 'Preguntar por el medidor', orden: 5 })], rubros);
    expect(g.at(-1)!.rubro).toBe(null);
    expect(g.at(-1)!.items[0]!.descripcion).toBe('Preguntar por el medidor');
  });

  it('un rubro que ya no existe cae en «sin rubro» y no se pierde', () => {
    const g = porRubro([tarea({ descripcion: 'Algo viejo', rubroId: 'r-borrado' })], rubros);
    expect(g).toHaveLength(1);
    expect(g[0]!.rubro).toBe(null);
    expect(g[0]!.items).toHaveLength(1);
  });

  it('las eliminadas no aparecen', () => {
    const g = porRubro(
      [tarea({ descripcion: 'Borrada', rubroId: plomeria.id, eliminadaEn: '2026-12-01T00:00:00Z' })],
      rubros,
    );
    expect(g).toHaveLength(0);
  });

  it('sin nada, no inventa grupos vacíos', () => {
    expect(porRubro([], rubros)).toEqual([]);
  });
});

describe('lo hecho va aparte de lo pendiente', () => {
  const tareas = [
    tarea({ descripcion: 'Pendiente B', orden: 2 }),
    tarea({ descripcion: 'Hecha vieja', orden: 0, hechaEn: '2026-12-01T10:00:00Z', hechaPor: 'u1' }),
    tarea({ descripcion: 'Pendiente A', orden: 1 }),
    tarea({ descripcion: 'Hecha nueva', orden: 0, hechaEn: '2026-12-20T10:00:00Z', hechaPor: 'u1' }),
  ];

  it('separa las dos listas', () => {
    const { pendientes, hechas } = separarTareas(tareas);
    expect(pendientes.map((t) => t.descripcion)).toEqual(['Pendiente A', 'Pendiente B']);
    expect(hechas).toHaveLength(2);
  });

  it('las terminadas salen de la más reciente a la más vieja', () => {
    const { hechas } = separarTareas(tareas);
    expect(hechas.map((t) => t.descripcion)).toEqual(['Hecha nueva', 'Hecha vieja']);
  });

  it('los materiales se separan igual', () => {
    const { porComprar, comprados } = separarMateriales([
      material({ descripcion: 'Cemento', orden: 1 }),
      material({ descripcion: 'Arena', orden: 0 }),
      material({ descripcion: 'Cerámicos', compradoEn: '2026-12-12T00:00:00Z', movimientoId: 'm1' }),
    ]);
    expect(porComprar.map((m) => m.descripcion)).toEqual(['Arena', 'Cemento']);
    expect(comprados.map((m) => m.descripcion)).toEqual(['Cerámicos']);
  });
});

describe('cerrar y reabrir', () => {
  const pendiente = tarea({ descripcion: 'Pintar el frente' });

  it('deja quién y cuándo, sin tocar la original', () => {
    const r = cerrarTarea(pendiente, 'u1', '2026-12-22T15:00:00Z');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.tarea.hechaPor).toBe('u1');
    expect(r.tarea.hechaEn).toBe('2026-12-22T15:00:00Z');
    expect(estaHecha(pendiente)).toBe(false);
  });

  it('no se cierra dos veces', () => {
    const r = cerrarTarea(pendiente, 'u1');
    if (!r.ok) throw new Error('no cerró');
    const otra = cerrarTarea(r.tarea, 'u2');
    expect(otra.ok).toBe(false);
    if (otra.ok) return;
    expect(otra.motivo).toBe('ya_hecha');
  });

  it('no se cierra una eliminada', () => {
    const r = cerrarTarea(tarea({ descripcion: 'x', eliminadaEn: '2026-12-01T00:00:00Z' }), 'u1');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motivo).toBe('tarea_eliminada');
  });

  it('reabrir le saca quién y cuándo', () => {
    const cerrada = cerrarTarea(pendiente, 'u1');
    if (!cerrada.ok) throw new Error('no cerró');
    const r = reabrirTarea(cerrada.tarea);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.tarea.hechaEn).toBe(null);
    expect(r.tarea.hechaPor).toBe(null);
  });

  it('no se reabre una pendiente', () => {
    const r = reabrirTarea(pendiente);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motivo).toBe('no_estaba_hecha');
  });
});

describe('validar', () => {
  it('pide descripción', () => {
    const r = validarTarea({ descripcion: '   ' });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motivo).toBe('sin_descripcion');
  });

  it('una descripción larguísima probablemente sean varias tareas', () => {
    const r = validarTarea({ descripcion: 'a'.repeat(501) });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motivo).toBe('descripcion_larga');
  });

  it('un material sin cantidad vale: «arena, la que haga falta»', () => {
    expect(validarMaterial({ descripcion: 'Arena', cantidad: null, unidad: null }).ok).toBe(true);
  });

  it('una unidad sin cantidad no vale', () => {
    const r = validarMaterial({ descripcion: 'Arena', cantidad: null, unidad: 'm³' });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motivo).toBe('unidad_sin_cantidad');
    expect(r.mensaje).toContain('m³');
  });

  /*
    Cuántos decimales admite la cantidad lo decide la unidad, no una regla
    global: el detalle está en unidades.test.ts. Acá solo se prueba que el
    material lo use.
  */
  it('la cantidad se valida según la unidad', () => {
    expect(validarMaterial({ descripcion: 'Hormigón', cantidad: 2.5, unidad: 'm³' }).ok).toBe(true);
    expect(validarMaterial({ descripcion: 'Hormigón', cantidad: 2.125, unidad: 'm³' }).ok).toBe(true);
    // Cuatro decimales no entran en ninguna unidad.
    expect(validarMaterial({ descripcion: 'Hormigón', cantidad: 2.1255, unidad: 'm³' }).ok).toBe(false);
    // Y una bolsa se pide entera.
    const r = validarMaterial({ descripcion: 'Cemento', cantidad: 1.5, unidad: 'bolsas' });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motivo).toBe('se_pide_entera');
  });

  it('cero o negativo no es una cantidad', () => {
    expect(validarMaterial({ descripcion: 'Arena', cantidad: 0, unidad: 'm³' }).ok).toBe(false);
    expect(validarMaterial({ descripcion: 'Arena', cantidad: -5, unidad: 'm³' }).ok).toBe(false);
  });
});

describe('un material comprado no puede mentir sobre qué lo pagó', () => {
  const egreso: Movimiento = {
    id: 'mov-1',
    tipo: 'egreso',
    fecha: '2026-12-12',
    concepto: 'Cerámicos',
    patas: [{ moneda: 'ARS', monto: -115_000_000 }],
  };

  it('comprado y atado a un egreso vivo está bien', () => {
    const m = material({ descripcion: 'Cerámicos', compradoEn: '2026-12-12T00:00:00Z', movimientoId: 'mov-1' });
    expect(validarCompra(m, egreso)).toEqual({ ok: true });
  });

  it('comprado sin gasto que lo pague, no', () => {
    const m = material({ descripcion: 'Cerámicos', compradoEn: '2026-12-12T00:00:00Z' });
    const r = validarCompra(m, null);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motivo).toBe('compra_sin_movimiento');
  });

  it('atado a un gasto pero sin figurar como comprado, tampoco', () => {
    const m = material({ descripcion: 'Cerámicos', movimientoId: 'mov-1' });
    const r = validarCompra(m, egreso);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motivo).toBe('movimiento_sin_compra');
  });

  it('un material no se paga con un ingreso', () => {
    const m = material({ descripcion: 'Cerámicos', compradoEn: '2026-12-12T00:00:00Z', movimientoId: 'mov-1' });
    const r = validarCompra(m, { ...egreso, tipo: 'ingreso' });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motivo).toBe('movimiento_no_es_egreso');
  });

  /*
    El caso que de verdad pasa: se anula el gasto porque estaba mal cargado y
    el material queda «comprado» colgando de nada.
  */
  it('si se anula el gasto, el material queda a la vista', () => {
    const m = material({ descripcion: 'Cerámicos', compradoEn: '2026-12-12T00:00:00Z', movimientoId: 'mov-1' });
    const r = validarCompra(m, { ...egreso, anuladoEn: '2026-12-13T00:00:00Z' });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motivo).toBe('movimiento_anulado');
    expect(r.mensaje).toContain('anulado');
  });

  it('un material que todavía no se compró no necesita gasto', () => {
    expect(validarCompra(material({ descripcion: 'Arena' }), null)).toEqual({ ok: true });
  });
});

describe('el avance de la obra', () => {
  it('cuenta hechas sobre vivas', () => {
    const a = avance([
      tarea({ descripcion: 'a', hechaEn: '2026-12-01T00:00:00Z', hechaPor: 'u1' }),
      tarea({ descripcion: 'b' }),
      tarea({ descripcion: 'c' }),
      tarea({ descripcion: 'd', eliminadaEn: '2026-12-01T00:00:00Z' }),
    ]);
    expect(a).toEqual({ hechas: 1, total: 3, porcentaje: 33 });
  });

  it('sin tareas no hay porcentaje que calcular', () => {
    expect(avance([]).porcentaje).toBe(null);
  });

  it('todo hecho es 100', () => {
    expect(avance([tarea({ descripcion: 'a', hechaEn: '2026-12-01T00:00:00Z', hechaPor: 'u1' })]).porcentaje).toBe(100);
  });
});

describe('nombreDelTipo', () => {
  it('escribe el tipo como se lee en pantalla', () => {
    expect(nombreDelTipo('refaccion')).toBe('Refacción');
    expect(nombreDelTipo('obra_nueva')).toBe('Obra nueva');
  });

  it('devuelve tal cual lo que no conoce, en vez de romper la pantalla', () => {
    expect(nombreDelTipo('galpon')).toBe('galpon');
  });
});
