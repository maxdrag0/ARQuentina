import { describe, it, expect } from 'vitest';
import {
  cuantosNecesitanRevision,
  esquemaDeSalida,
  instrucciones,
  revisar,
  sePuedeConfirmarDeUna,
  type RespuestaCruda,
} from './importar.js';
import { RUBROS_BASE, type Rubro } from './obra.js';

const rubros: Rubro[] = RUBROS_BASE.map((r, i) => ({
  id: `r-${i}`,
  obraId: null,
  nombre: r.nombre,
  orden: r.orden,
}));

/*
  Respuestas grabadas a mano, con la forma exacta que garantiza el esquema.
  Así se testea la revisión sin gastar una llamada ni esperar.
*/

describe('la lista de Laura', () => {
  /*
    Lo que dictó en el audio de docs/FLUJO-DE-UNA-OBRA.md, tal como Claude lo
    devolvería. Es el caso que el producto promete resolver.
  */
  const respuesta: RespuestaCruda = {
    items: [
      { descripcion: 'Cambiar toda la instalación eléctrica', rubro: 'Electricidad' },
      { descripcion: 'Colocar cerámicos en el baño chico', rubro: 'Pisos y revestimientos' },
      { descripcion: 'Pintar living y comedor', rubro: 'Pintura' },
      { descripcion: 'Arreglar la pérdida de agua de la cocina', rubro: 'Plomería' },
      { descripcion: 'Sacar los escombros del fondo', rubro: 'Movimiento de suelos' },
      { descripcion: 'Hablar con el cliente del presupuesto', rubro: null },
    ],
  };

  it('cae entera en su rubro', () => {
    const items = revisar(respuesta, 'tareas', rubros);
    expect(items.map((x) => x.rubro?.nombre ?? null)).toEqual([
      'Electricidad',
      'Pisos y revestimientos',
      'Pintura',
      'Plomería',
      'Movimiento de suelos',
      null,
    ]);
  });

  it('solo pide revisar lo que no es una tarea de obra', () => {
    const items = revisar(respuesta, 'tareas', rubros);
    expect(cuantosNecesitanRevision(items)).toBe(1);
    expect(items.at(-1)!.avisos[0]!.motivo).toBe('sin_rubro');
  });

  it('no se puede confirmar de una porque falta un rubro', () => {
    expect(sePuedeConfirmarDeUna(revisar(respuesta, 'tareas', rubros))).toBe(false);
  });
});

describe('cuando Claude propone un rubro con otro nombre', () => {
  it('lo traduce al de la obra', () => {
    const items = revisar(
      { items: [{ descripcion: 'Cablear el tablero', rubro: 'electrico' }] },
      'tareas',
      rubros,
    );
    expect(items[0]!.rubro?.nombre).toBe('Electricidad');
    expect(items[0]!.avisos).toEqual([]);
  });

  it('si propone uno que no existe, busca en la descripción', () => {
    const items = revisar(
      { items: [{ descripcion: 'Colocar los porcelanatos del living', rubro: 'Pisos de cerámica' }] },
      'tareas',
      rubros,
    );
    expect(items[0]!.rubro?.nombre).toBe('Pisos y revestimientos');
  });

  /*
    Si Claude nombra un rubro real y exacto, se le hace caso. El prompt le pide
    justamente eso: que entre dos posibles elija el más probable. Preguntar
    igual volvería la importación insoportable, porque «membrana» aparece en
    muchas líneas que de verdad son impermeabilización.
  */
  it('si nombra un rubro exacto, se le hace caso', () => {
    const items = revisar(
      { items: [{ descripcion: 'Poner la membrana del techo', rubro: 'Impermeabilización' }] },
      'tareas',
      rubros,
    );
    expect(items[0]!.rubro?.nombre).toBe('Impermeabilización');
    expect(items[0]!.dudoso).toBe(false);
    expect(items[0]!.avisos).toEqual([]);
  });

  /*
    Donde sí se pregunta: cuando no nombró un rubro sino el término del oficio
    que cae en dos, o cuando no se animó y la pista de la descripción es
    ambigua. Ahí nadie resolvió nada y adivinar sería inventar.
  */
  it('si devuelve el término ambiguo en vez de un rubro, pregunta', () => {
    const items = revisar(
      { items: [{ descripcion: 'Trabajo de cubierta', rubro: 'membrana' }] },
      'tareas',
      rubros,
    );
    expect(items[0]!.dudoso).toBe(true);
    expect(items[0]!.rubro).toBe(null);
    expect(items[0]!.avisos[0]!.motivo).toBe('rubro_dudoso');
    expect(items[0]!.avisos[0]!.mensaje).toContain('Techos');
  });

  it('si no se animó y la descripción es ambigua, pregunta', () => {
    const items = revisar(
      { items: [{ descripcion: 'Revisar el termotanque', rubro: null }] },
      'tareas',
      rubros,
    );
    expect(items[0]!.dudoso).toBe(true);
    expect(items[0]!.avisos[0]!.mensaje).toContain('Plomería');
    expect(items[0]!.avisos[0]!.mensaje).toContain('Gas');
  });

  it('guarda lo que había propuesto, para poder revisar después si erró', () => {
    const items = revisar(
      { items: [{ descripcion: 'Cablear', rubro: 'electrico' }] },
      'tareas',
      rubros,
    );
    expect(items[0]!.rubroSugerido).toBe('electrico');
  });
});

describe('materiales', () => {
  const respuesta: RespuestaCruda = {
    items: [
      { descripcion: 'Cemento', rubro: 'Albañilería', cantidad: 30, unidad: 'bolsas' },
      { descripcion: 'Hormigón H21', rubro: 'Estructura y hormigón', cantidad: 2.5, unidad: 'm³' },
      { descripcion: 'Cerámico 60x60', rubro: 'Pisos y revestimientos', cantidad: 42.75, unidad: 'm2' },
      { descripcion: 'Arena', rubro: 'Albañilería', cantidad: null, unidad: null },
    ],
  };

  it('acepta las cantidades que su unidad admite', () => {
    const items = revisar(respuesta, 'materiales', rubros);
    expect(items.every((x) => x.avisos.length === 0)).toBe(true);
    expect(sePuedeConfirmarDeUna(items)).toBe(true);
  });

  it('guarda la unidad normalizada', () => {
    const items = revisar(respuesta, 'materiales', rubros);
    expect(items.map((x) => x.unidad)).toEqual(['bolsa', 'm3', 'm2', null]);
  });

  it('«arena, la que haga falta» pasa sin cantidad', () => {
    const items = revisar(respuesta, 'materiales', rubros);
    expect(items.at(-1)!.cantidad).toBe(null);
    expect(items.at(-1)!.avisos).toEqual([]);
  });

  /*
    Si el audio decía «una bolsa y media de pastina», sale 1,5 bolsas. La app
    no lo tira: lo deja a la vista con el aviso, porque si le borráramos el
    número la persona tendría que acordarse de lo que dictó.
  */
  it('1,5 bolsas queda a la vista con el aviso, no se borra', () => {
    const items = revisar(
      { items: [{ descripcion: 'Pastina', rubro: 'Pisos y revestimientos', cantidad: 1.5, unidad: 'bolsas' }] },
      'materiales',
      rubros,
    );
    expect(items[0]!.cantidad).toBe(1.5);
    expect(items[0]!.avisos[0]!.motivo).toBe('se_pide_entera');
    expect(items[0]!.avisos[0]!.mensaje).toContain('2');
  });

  it('una unidad sin cantidad se marca', () => {
    const items = revisar(
      { items: [{ descripcion: 'Arena', rubro: 'Albañilería', cantidad: null, unidad: 'm³' }] },
      'materiales',
      rubros,
    );
    expect(items[0]!.avisos[0]!.motivo).toBe('unidad_sin_cantidad');
  });

  it('una unidad del corralón del barrio no bloquea', () => {
    const items = revisar(
      { items: [{ descripcion: 'Ladrillos', rubro: 'Albañilería', cantidad: 2, unidad: 'cajones' }] },
      'materiales',
      rubros,
    );
    expect(items[0]!.avisos).toEqual([]);
    expect(items[0]!.unidad).toBe('cajones');
  });

  it('en tareas no se valida cantidad aunque venga', () => {
    const items = revisar(
      { items: [{ descripcion: 'Pintar', rubro: 'Pintura', cantidad: 1.5, unidad: 'bolsas' }] },
      'tareas',
      rubros,
    );
    expect(items[0]!.avisos).toEqual([]);
  });
});

describe('lo que llega mal', () => {
  it('descripciones vacías se descartan', () => {
    const items = revisar(
      { items: [{ descripcion: '  ', rubro: 'Pintura' }, { descripcion: 'Pintar', rubro: 'Pintura' }] },
      'tareas',
      rubros,
    );
    expect(items).toHaveLength(1);
  });

  it('una lista vacía no rompe y no se puede confirmar', () => {
    expect(revisar({ items: [] }, 'tareas', rubros)).toEqual([]);
    expect(sePuedeConfirmarDeUna([])).toBe(false);
  });

  it('le recorta los espacios a la descripción', () => {
    const items = revisar({ items: [{ descripcion: '  Pintar el frente  ', rubro: 'Pintura' }] }, 'tareas', rubros);
    expect(items[0]!.descripcion).toBe('Pintar el frente');
  });
});

describe('el esquema de salida', () => {
  it('no deja pasar campos de más', () => {
    const e = esquemaDeSalida('tareas');
    expect(e.additionalProperties).toBe(false);
    expect(e.properties.items.items.additionalProperties).toBe(false);
  });

  it('las tareas no piden cantidad ni unidad', () => {
    const e = esquemaDeSalida('tareas');
    expect(e.properties.items.items.required).toEqual(['descripcion', 'rubro']);
    expect(e.properties.items.items.properties).not.toHaveProperty('cantidad');
  });

  it('los materiales sí', () => {
    const e = esquemaDeSalida('materiales');
    expect(e.properties.items.items.required).toEqual(['descripcion', 'rubro', 'cantidad', 'unidad']);
    expect(e.properties.items.items.properties).toHaveProperty('cantidad');
  });

  it('el rubro y la cantidad pueden venir en null', () => {
    const e = esquemaDeSalida('materiales');
    expect(e.properties.items.items.properties.rubro.type).toEqual(['string', 'null']);
  });
});

describe('las instrucciones', () => {
  it('le pasan los rubros de la obra, los propios incluidos', () => {
    const conPropio = [...rubros, { id: 'r-99', obraId: 'obra-1', nombre: 'Piscina', orden: 200 }];
    const texto = instrucciones('tareas', conPropio);
    expect(texto).toContain('- Piscina');
    expect(texto).toContain('- Albañilería');
  });

  it('a los materiales les explica la cantidad; a las tareas no', () => {
    expect(instrucciones('materiales', rubros)).toContain('Nunca la inventes');
    expect(instrucciones('tareas', rubros)).not.toContain('Nunca la inventes');
  });

  /*
    Lo que NO se le pide: resolver una ambigüedad del oficio. Para eso está
    rubros.ts, que pregunta.
  */
  it('le dice que no se preocupe por los rubros ambiguos', () => {
    expect(instrucciones('tareas', rubros)).toContain('no es tu problema resolver la ambigüedad');
  });

  it('le prohíbe inventar', () => {
    const texto = instrucciones('tareas', rubros);
    expect(texto).toContain('No agregues');
    expect(texto).toContain('Devolvé la lista vacía');
  });
});
