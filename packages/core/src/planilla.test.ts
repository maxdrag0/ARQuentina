import { describe, it, expect } from 'vitest';
import {
  COLUMNAS,
  EJEMPLOS,
  INSTRUCCION_DE_PLANILLA,
  PlanillaSinColumnas,
  TITULO_DE_PLANILLA,
  comoSeCompara,
  leerFilasDePlanilla,
} from './planilla';
import { armarPlanilla, leerPlanilla } from './xlsx';

const TAREAS = [
  ['Tareas de la obra'],
  [INSTRUCCION_DE_PLANILLA],
  [],
  ['Plomería', 'Colocar el termotanque'],
  ['Rubro', 'Tarea'],
  ['Pintura', 'Dos manos en el living'],
  ['', 'Lijar las aberturas'],
];

describe('encontrar el encabezado', () => {
  it('lo busca en vez de dar por hecho que está en la primera fila', () => {
    /*
      La planilla que generamos tiene título, instrucción y ejemplos arriba.
      Y alguien puede agregar el nombre de la obra en la fila 1.
    */
    const r = leerFilasDePlanilla(TAREAS, 'tareas');
    expect(r.filaDelEncabezado).toBe(4);
    expect(r.cruda.items.map((i) => i.descripcion)).toEqual([
      'Dos manos en el living',
      'Lijar las aberturas',
    ]);
  });

  it('NO importa lo que está arriba del encabezado', () => {
    /* El ejemplo de la planilla base. Es lo que todo esto evita. */
    const r = leerFilasDePlanilla(TAREAS, 'tareas');
    expect(r.cruda.items.map((i) => i.descripcion)).not.toContain('Colocar el termotanque');
  });

  it('sin la columna obligatoria avisa con palabras, no con un error', () => {
    const filas = [['Rubro', 'Precio'], ['Plomería', '1000']];
    expect(() => leerFilasDePlanilla(filas, 'tareas')).toThrow(PlanillaSinColumnas);
    expect(() => leerFilasDePlanilla(filas, 'tareas')).toThrow(/planilla base/);
  });

  it('acepta que le cambien el nombre a la columna', () => {
    /*
      Mucha gente ya tiene su planilla con "Descripción" o "Detalle". Pedirle
      que renombre la columna para poder importar es pedirle que haga el
      trabajo a mano igual.
    */
    for (const comoLaLlaman of ['Descripción', 'DETALLE', 'trabajo', 'Item']) {
      const r = leerFilasDePlanilla([['Rubro', comoLaLlaman], ['Gas', 'Probar la instalación']], 'tareas');
      expect(r.cruda.items[0]?.descripcion).toBe('Probar la instalación');
    }
  });

  it('acepta que estén en otro orden', () => {
    const r = leerFilasDePlanilla([['Tarea', 'Rubro'], ['Pintar el frente', 'Pintura']], 'tareas');
    expect(r.cruda.items[0]).toMatchObject({ descripcion: 'Pintar el frente', rubro: 'Pintura' });
  });

  it('sin la columna de rubro importa igual: el rubro es opcional', () => {
    /*
      Que el rubro falte no puede frenar la importación. Para eso existe la
      asignación automática, y para eso la pantalla deja elegirlo después.
    */
    const r = leerFilasDePlanilla([['Tarea'], ['Colocar el piso flotante']], 'tareas');
    expect(r.cruda.items).toHaveLength(1);
    expect(r.cruda.items[0]?.rubro).toBeNull();
  });

  it('cuenta las columnas que no reconoció, por si alguien se equivocó al escribir', () => {
    const r = leerFilasDePlanilla([['Rubro', 'Tarea', 'Responsable'], ['Gas', 'Probar', 'Juan']], 'tareas');
    expect(r.columnasIgnoradas).toEqual(['Responsable']);
  });
});

describe('las filas', () => {
  it('una fila sin descripción no entra, aunque tenga rubro', () => {
    /*
      Pasa siempre: alguien escribe el rubro de la próxima tanda y se va a
      almorzar. Importarla crearía una tarea sin nombre.
    */
    const r = leerFilasDePlanilla(
      [['Rubro', 'Tarea'], ['Plomería', 'Colocar canillas'], ['Pintura', ''], ['', '']],
      'tareas',
    );
    expect(r.cruda.items).toHaveLength(1);
    expect(r.vacias).toBe(1); // la de "Pintura" sin tarea
  });

  it('respeta los espacios de más', () => {
    const r = leerFilasDePlanilla([['Rubro', 'Tarea'], ['  Gas  ', '  Probar  ']], 'tareas');
    expect(r.cruda.items[0]).toMatchObject({ descripcion: 'Probar', rubro: 'Gas' });
  });
});

describe('los materiales', () => {
  it('lee cantidad y unidad', () => {
    const r = leerFilasDePlanilla(
      [['Rubro', 'Material', 'Cantidad', 'Unidad'], ['Albañilería', 'Cemento', '40', 'bolsa']],
      'materiales',
    );
    expect(r.cruda.items[0]).toMatchObject({
      descripcion: 'Cemento', rubro: 'Albañilería', cantidad: 40, unidad: 'bolsa',
    });
  });

  it('la coma es el decimal, que es lo que escribe la gente acá', () => {
    /*
      Para Excel en inglés "1.500" es mil quinientos. Acá es uno coma cinco.
      Leerlo al revés pide 1500 bolsas de cemento en vez de 1,5 metros de
      hormigón, y eso lo paga alguien.
    */
    const r = leerFilasDePlanilla(
      [['Material', 'Cantidad'], ['Hormigón', '2,5'], ['Arena', '1.250'], ['Cal', '12,75']],
      'materiales',
    );
    expect(r.cruda.items.map((i) => i.cantidad)).toEqual([2.5, 1250, 12.75]);
  });

  it('una cantidad que no es un número queda en null en vez de NaN', () => {
    /*
      NaN se cuela hasta la base y ahí es un error de Postgres. null llega a
      la pantalla de confirmación, que lo marca y pide que lo completen.
    */
    const r = leerFilasDePlanilla(
      [['Material', 'Cantidad'], ['Arena', 'las que entren']],
      'materiales',
    );
    expect(r.cruda.items[0]?.cantidad).toBeNull();
  });

  it('sin cantidad ni unidad entra igual', () => {
    const r = leerFilasDePlanilla([['Material'], ['Clavos']], 'materiales');
    expect(r.cruda.items[0]).toMatchObject({ descripcion: 'Clavos', cantidad: null, unidad: null });
  });
});

describe('comparar títulos de columna', () => {
  it('ignora mayúsculas, tildes y lo que no es letra', () => {
    expect(comoSeCompara('Descripción')).toBe(comoSeCompara('DESCRIPCION'));
    expect(comoSeCompara('  Cantidad: ')).toBe(comoSeCompara('cantidad'));
  });
});

describe('la planilla base que se baja, leída de vuelta', () => {
  /*
    El círculo completo: se genera el archivo que baja la persona y se lo
    vuelve a leer como si lo hubiera subido sin tocar. Tiene que dar cero
    items —solo hay ejemplos y filas vacías— y no tirar ningún error.
  */
  for (const clase of ['tareas', 'materiales'] as const) {
    it(`la de ${clase} se lee sola y no importa los ejemplos`, () => {
      const bytes = armarPlanilla({
        nombreDeLaHoja: clase === 'tareas' ? 'Tareas' : 'Materiales',
        titulo: TITULO_DE_PLANILLA[clase],
        instruccion: INSTRUCCION_DE_PLANILLA,
        columnas: COLUMNAS[clase],
        ejemplos: EJEMPLOS[clase],
        filasEnBlanco: 5,
      });

      const r = leerFilasDePlanilla(leerPlanilla(bytes), clase);
      expect(r.cruda.items).toEqual([]);
      expect(r.columnasIgnoradas).toEqual([]);
    });

    it(`la de ${clase} importa lo que se escriba abajo del encabezado`, () => {
      const bytes = armarPlanilla({
        nombreDeLaHoja: 'Hoja',
        titulo: TITULO_DE_PLANILLA[clase],
        instruccion: INSTRUCCION_DE_PLANILLA,
        columnas: COLUMNAS[clase],
        ejemplos: EJEMPLOS[clase],
        filasEnBlanco: 0,
      });

      const filas = [...leerPlanilla(bytes).map((f) => [...f])];
      filas.push(clase === 'tareas' ? ['Techos', 'Revisar la canaleta'] : ['Techos', 'Membrana', '3', 'rollo']);

      const r = leerFilasDePlanilla(filas, clase);
      expect(r.cruda.items).toHaveLength(1);
      expect(r.cruda.items[0]?.rubro).toBe('Techos');
    });
  }
});
