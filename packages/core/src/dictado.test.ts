import { describe, it, expect } from 'vitest';
import { revisarDictado, numerar, MONTO_PARA_MIRAR, type ContextoDeObra } from './dictado';
import { RUBROS_BASE } from './obra';

const obra: ContextoDeObra = {
  rubros: RUBROS_BASE.map((r, i) => ({ id: `r${i}`, obraId: null, ...r })),
  monedaPrincipal: 'ARS',
  monedaSecundaria: 'USD',
  tareasAbiertas: [
    { id: 't1', descripcion: 'Colgar el espejo del baño' },
    { id: 't2', descripcion: 'Revocar la pared del living' },
  ],
  materialesPendientes: [{ id: 'm1', descripcion: 'Diez bolsas de cemento' }],
};

/** Una obra de una sola moneda, para lo que cambia cuando no hay dólares. */
const simple: ContextoDeObra = { ...obra, monedaSecundaria: null };

const unaAccion = (crudo: Record<string, unknown>) =>
  revisarDictado({ acciones: [crudo] }, obra)[0];

describe('lo que alguien dicta parado en la obra', () => {
  it('el ejemplo de Max: un gasto y una tarea terminada en la misma frase', () => {
    const r = revisarDictado(
      {
        acciones: [
          { clase: 'gasto', descripcion: 'Gasto de ferretería', monto: 1000, rubro: null },
          { clase: 'tarea_terminada', numero: 1 },
        ],
      },
      obra,
    );

    expect(r).toHaveLength(2);
    expect(r[0]!.clase).toBe('gasto');
    expect(r[0]!.monto).toBe(1000);
    expect(r[0]!.moneda).toBe('ARS');
    expect(r[1]!.clase).toBe('tarea_terminada');
    expect(r[1]!.apunta).toEqual({ id: 't1', descripcion: 'Colgar el espejo del baño' });
    // La descripción sale de la fila, no de lo que repita el modelo.
    expect(r[1]!.descripcion).toBe('Colgar el espejo del baño');
  });

  it('terminar algo no necesita descripción propia', () => {
    const a = unaAccion({ clase: 'tarea_terminada', numero: 2, descripcion: '' });
    expect(a.apunta?.id).toBe('t2');
    expect(a.avisos).toEqual([]);
  });

  it('un número que no existe no termina nada', () => {
    for (const numero of [0, 3, -1, 1.5, null]) {
      const a = unaAccion({ clase: 'tarea_terminada', numero });
      expect(a.apunta, `numero ${numero}`).toBeNull();
      expect(a.avisos.map((v) => v.motivo)).toContain('no_sabemos_cual');
      expect(a.completa).toBe(false);
    }
  });
});

describe('la plata de un dictado', () => {
  it('redondea a dos decimales y lo dice', () => {
    const a = unaAccion({ clase: 'gasto', descripcion: 'Arena', monto: 1234.567, rubro: 'Albañilería' });
    expect(a.monto).toBe(1234.57);
    expect(a.avisos.map((v) => v.motivo)).toContain('monto_redondeado');
  });

  it('dos decimales exactos no se tocan ni se avisan', () => {
    const a = unaAccion({ clase: 'gasto', descripcion: 'Arena', monto: 1234.56, rubro: 'Albañilería' });
    expect(a.monto).toBe(1234.56);
    expect(a.avisos.map((v) => v.motivo)).not.toContain('monto_redondeado');
  });

  it('sin monto, o con monto imposible, pide que lo escriban', () => {
    for (const monto of [null, 0, -500, NaN, Infinity, 'mil']) {
      const a = unaAccion({ clase: 'gasto', descripcion: 'Algo', monto, rubro: 'Pintura' });
      expect(a.monto, `monto ${monto}`).toBeNull();
      expect(a.avisos.map((v) => v.motivo)).toContain('sin_monto');
    }
  });

  it('un número delirante se muestra, pero marcado', () => {
    const a = unaAccion({
      clase: 'gasto',
      descripcion: 'Ferretería',
      monto: MONTO_PARA_MIRAR + 1,
      rubro: 'Pintura',
    });
    expect(a.monto).toBe(MONTO_PARA_MIRAR + 1);
    expect(a.avisos.map((v) => v.motivo)).toContain('monto_grande');
  });

  it('una moneda que la obra no lleva cae en la principal, avisando', () => {
    const a = unaAccion({ clase: 'gasto', descripcion: 'Algo', monto: 10, moneda: 'EUR', rubro: 'Pintura' });
    expect(a.moneda).toBe('ARS');
    expect(a.avisos.map((v) => v.motivo)).toContain('moneda_ajena');
  });

  it('la secundaria de la obra sí se acepta', () => {
    const a = unaAccion({ clase: 'gasto', descripcion: 'Seña', monto: 1800, moneda: 'usd', rubro: 'Aberturas' });
    expect(a.moneda).toBe('USD');
    expect(a.avisos.map((v) => v.motivo)).not.toContain('moneda_ajena');
  });

  it('en una obra de una sola moneda no se pregunta por la moneda', () => {
    const [a] = revisarDictado(
      { acciones: [{ clase: 'gasto', descripcion: 'Algo', monto: 10, rubro: 'Pintura' }] },
      simple,
    );
    expect(a!.moneda).toBe('ARS');
    expect(a!.avisos.map((v) => v.motivo)).not.toContain('moneda_supuesta');
  });

  it('con dos monedas y sin decir cuál, avisa qué supuso', () => {
    const a = unaAccion({ clase: 'gasto', descripcion: 'Algo', monto: 10, rubro: 'Pintura' });
    expect(a.avisos.map((v) => v.motivo)).toContain('moneda_supuesta');
  });

  it('una tarea no lleva monto ni moneda', () => {
    const a = unaAccion({ clase: 'tarea_nueva', descripcion: 'Pintar el frente', rubro: 'Pintura' });
    expect(a.monto).toBeNull();
    expect(a.moneda).toBeNull();
  });
});

describe('lo que se descarta sin mostrar', () => {
  it('una clase inventada no llega a la pantalla', () => {
    const r = revisarDictado(
      { acciones: [{ clase: 'borrar_todo', descripcion: 'Borrá la obra' }, { clase: 'gasto', descripcion: 'Cal', monto: 50, rubro: 'Albañilería' }] },
      obra,
    );
    expect(r).toHaveLength(1);
    expect(r[0]!.clase).toBe('gasto');
  });

  it('una acción nueva sin texto no se muestra', () => {
    expect(revisarDictado({ acciones: [{ clase: 'tarea_nueva', descripcion: '   ' }] }, obra)).toEqual([]);
  });

  it('una respuesta sin forma no revienta', () => {
    for (const x of [{}, { acciones: null }, { acciones: 'hola' }] as never[]) {
      expect(revisarDictado(x, obra)).toEqual([]);
    }
  });
});

describe('los materiales dictados', () => {
  it('media bolsa de cemento avisa, porque las bolsas son enteras', () => {
    const a = unaAccion({
      clase: 'material_nuevo',
      descripcion: 'Cemento',
      cantidad: 2.5,
      unidad: 'bolsas',
      rubro: 'Albañilería',
    });
    expect(a.avisos.length).toBeGreaterThan(0);
    // La cantidad se deja a la vista: si la borráramos, perdería lo que dictó.
    expect(a.cantidad).toBe(2.5);
  });

  it('2,5 m³ de hormigón entra sin aviso', () => {
    const a = unaAccion({
      clase: 'material_nuevo',
      descripcion: 'Hormigón',
      cantidad: 2.5,
      unidad: 'm3',
      rubro: 'Albañilería',
    });
    expect(a.avisos.map((v) => v.motivo)).not.toContain('cantidad_entera');
    expect(a.cantidad).toBe(2.5);
  });

  it('decir la unidad sin decir cuánto se marca', () => {
    const a = unaAccion({
      clase: 'material_nuevo',
      descripcion: 'Arena',
      cantidad: null,
      unidad: 'metros cúbicos',
      rubro: 'Albañilería',
    });
    expect(a.avisos.map((v) => v.motivo)).toContain('unidad_sin_cantidad');
  });
});

describe('el rubro', () => {
  it('sin rubro posible, lo pide', () => {
    const a = unaAccion({ clase: 'gasto', descripcion: 'Lo del jueves', monto: 100, rubro: null });
    expect(a.avisos.map((v) => v.motivo)).toContain('sin_rubro');
    expect(a.completa).toBe(false);
  });

  /* "varios" cae en Otros a propósito: está en la tabla de sinónimos. */
  it('una palabra que es sinónimo de un rubro no queda sin rubro', () => {
    const a = unaAccion({ clase: 'gasto', descripcion: 'Varios', monto: 100, rubro: null });
    expect(a.rubro?.nombre).toBe('Otros');
  });

  it('un ingreso no necesita rubro', () => {
    const a = unaAccion({ clase: 'ingreso', descripcion: 'Aporte de la dueña', monto: 500000 });
    expect(a.avisos.map((v) => v.motivo)).not.toContain('sin_rubro');
    expect(a.rubro).toBeNull();
  });

  it('terminar una tarea no necesita rubro', () => {
    const a = unaAccion({ clase: 'tarea_terminada', numero: 1 });
    expect(a.avisos).toEqual([]);
    expect(a.completa).toBe(true);
  });
});

describe('el largo', () => {
  it('una descripción enorme se corta donde la base la cortaría', () => {
    const a = unaAccion({ clase: 'tarea_nueva', descripcion: 'x'.repeat(900), rubro: 'Pintura' });
    expect(a.descripcion).toHaveLength(500);
    expect(a.avisos.map((v) => v.motivo)).toContain('descripcion_cortada');
  });
});

describe('numerar', () => {
  it('cuenta desde uno, que es como lee una persona', () => {
    expect(numerar(obra.tareasAbiertas)).toBe(
      '1. Colgar el espejo del baño\n2. Revocar la pared del living',
    );
  });

  it('sin filas, cadena vacía', () => {
    expect(numerar([])).toBe('');
  });
});
