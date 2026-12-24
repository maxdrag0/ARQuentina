import { describe, it, expect } from 'vitest';
import { asignarRubros, buscarRubro, normalizar, paraElegir } from './rubros';
import { RUBROS_BASE, type Rubro } from './obra';

/** Los diecisiete base, como los ve una obra recién creada. */
const rubros: Rubro[] = RUBROS_BASE.map((r, i) => ({
  id: `r-${i}`,
  obraId: null,
  nombre: r.nombre,
  orden: r.orden,
}));

const nombreDe = (texto: string | null | undefined) => buscarRubro(texto, rubros).rubro?.nombre ?? null;

describe('normalizar', () => {
  it('saca acentos, mayúsculas y puntuación', () => {
    expect(normalizar('Albañilería')).toBe('albanileria');
    expect(normalizar('  PISOS Y REVESTIMIENTOS  ')).toBe('pisos y revestimientos');
    expect(normalizar('Electricidad!!')).toBe('electricidad');
    expect(normalizar('Hormigón/Estructura')).toBe('hormigon estructura');
  });
});

describe('el nombre tal cual', () => {
  it('encuentra el rubro sin importar cómo esté escrito', () => {
    expect(nombreDe('Plomería')).toBe('Plomería');
    expect(nombreDe('plomeria')).toBe('Plomería');
    expect(nombreDe('PLOMERIA')).toBe('Plomería');
    expect(nombreDe('Pisos y revestimientos')).toBe('Pisos y revestimientos');
  });
});

describe('cómo le dice la gente', () => {
  /*
    Nadie escribe «Pisos y revestimientos» ni «Estructura y hormigón». Escriben
    «ceramicos» y «losa».
  */
  it.each([
    ['electrico', 'Electricidad'],
    ['electricista', 'Electricidad'],
    ['tablero', 'Electricidad'],
    ['plomero', 'Plomería'],
    ['cloacas', 'Plomería'],
    ['gasista', 'Gas'],
    ['albanil', 'Albañilería'],
    ['revoque', 'Albañilería'],
    ['ceramicos', 'Pisos y revestimientos'],
    ['porcelanato', 'Pisos y revestimientos'],
    ['pastina', 'Pisos y revestimientos'],
    ['losa', 'Estructura y hormigón'],
    ['columnas', 'Estructura y hormigón'],
    ['platea', 'Estructura y hormigón'],
    ['excavacion', 'Movimiento de suelos'],
    ['escombros', 'Movimiento de suelos'],
    ['placard', 'Carpintería'],
    ['rejas', 'Herrería'],
    ['ventanas', 'Aberturas'],
    ['vidrios', 'Aberturas'],
    ['hidrofugo', 'Impermeabilización'],
    ['direccion de obra', 'Honorarios'],
    ['planos', 'Honorarios'],
    ['split', 'Climatización'],
    ['calefaccion', 'Climatización'],
    ['latex', 'Pintura'],
    ['varios', 'Otros'],
  ])('«%s» cae en %s', (escrito, esperado) => {
    expect(nombreDe(escrito)).toBe(esperado);
  });

  it('también dentro de una frase', () => {
    expect(nombreDe('instalacion electrica del primer piso')).toBe('Electricidad');
    expect(nombreDe('colocar los ceramicos del baño')).toBe('Pisos y revestimientos');
  });

  /*
    Que sea palabra entera y no un pedazo: «luz» no tiene que pegar adentro de
    «deslumbrante», ni «gas» adentro de «gastos».
  */
  it('no pega adentro de otra palabra', () => {
    // «gas» adentro de «gastos» no es el rubro Gas, y «luz» adentro de
    // «deslumbrante» no es Electricidad.
    expect(nombreDe('revisar los gastos')).toBe(null);
    expect(nombreDe('un frente deslumbrante')).toBe(null);
    expect(nombreDe('revisar el presupuesto')).toBe(null);
    // Pero la palabra sola sí.
    expect(nombreDe('gas')).toBe('Gas');
    expect(nombreDe('luz')).toBe('Electricidad');
  });
});

describe('lo que cae en dos rubros se pregunta, no se adivina', () => {
  /*
    El caso que más se repite en una obra: el cableado del aire lo hace el
    electricista pero es parte de la climatización, y cada estudio lo carga
    distinto. Elegir uno en silencio es peor que preguntar: el error aparece
    recién cuando alguien suma lo gastado por rubro.
  */
  it('el cableado del aire queda dudoso con los dos candidatos', () => {
    const r = buscarRubro('cableado del aire', rubros);
    expect(r.dudoso).toBe(true);
    expect(r.rubro).toBe(null);
    expect(r.candidatos.map((c) => c.nombre).sort()).toEqual(['Climatización', 'Electricidad']);
  });

  it.each([
    ['membrana', ['Impermeabilización', 'Techos']],
    ['zingueria', ['Herrería', 'Techos']],
    ['contrapiso', ['Albañilería', 'Pisos y revestimientos']],
    ['termotanque', ['Gas', 'Plomería']],
    ['caldera', ['Climatización', 'Gas']],
    ['mesada', ['Carpintería', 'Pisos y revestimientos']],
  ])('«%s» queda dudoso', (escrito, esperados) => {
    const r = buscarRubro(escrito, rubros);
    expect(r.dudoso, escrito).toBe(true);
    expect(r.candidatos.map((c) => c.nombre).sort()).toEqual(esperados);
  });

  it('lo dudoso gana sobre el alias, que es el error que queremos evitar', () => {
    // «membrana» está en los alias de impermeabilización. Si el alias ganara,
    // se guardaría ahí sin preguntar y nadie se enteraría.
    expect(buscarRubro('poner la membrana', rubros).rubro).toBe(null);
    expect(buscarRubro('poner la membrana', rubros).dudoso).toBe(true);
  });
});

describe('cuando no se sabe', () => {
  it('devuelve null sin inventar', () => {
    expect(buscarRubro('revisar con el cliente', rubros)).toEqual({
      rubro: null,
      dudoso: false,
      candidatos: [],
    });
  });

  it('vacío, null y espacios no rompen', () => {
    for (const x of ['', '   ', null, undefined, '!!!']) {
      expect(buscarRubro(x, rubros).rubro, String(x)).toBe(null);
    }
  });

  it('un rubro propio de la obra también se encuentra', () => {
    const conPropio = [...rubros, { id: 'r-99', obraId: 'obra-1', nombre: 'Piscina', orden: 200 }];
    expect(buscarRubro('Piscina', conPropio).rubro?.nombre).toBe('Piscina');
  });
});

describe('una lista entera', () => {
  it('usa el rubro que sugirió la IA cuando sirve', () => {
    const r = asignarRubros(
      [{ descripcion: 'Cablear el tablero', rubroSugerido: 'electrico' }],
      rubros,
    );
    expect(r[0]!.rubro?.nombre).toBe('Electricidad');
  });

  /*
    Cuando la IA no mandó rubro, la pista suele estar en la descripción. Es el
    caso de la lista ancha y mal escrita que el arquitecto pega de un WhatsApp.
  */
  it('si la IA no mandó rubro, lo busca en la descripción', () => {
    const r = asignarRubros([{ descripcion: 'Colocar los porcelanatos del living' }], rubros);
    expect(r[0]!.rubro?.nombre).toBe('Pisos y revestimientos');
  });

  it('si la sugerencia no sirve, igual mira la descripción', () => {
    const r = asignarRubros(
      [{ descripcion: 'Pintar el frente', rubroSugerido: 'no se' }],
      rubros,
    );
    expect(r[0]!.rubro?.nombre).toBe('Pintura');
  });

  it('una sugerencia dudosa no se tapa con la descripción', () => {
    const r = asignarRubros(
      [{ descripcion: 'Trabajo de techo', rubroSugerido: 'membrana' }],
      rubros,
    );
    expect(r[0]!.dudoso).toBe(true);
    expect(r[0]!.rubro).toBe(null);
  });

  it('mantiene lo que ya traía cada item', () => {
    const r = asignarRubros([{ descripcion: 'Pintar', rubroSugerido: 'pintor' }], rubros);
    expect(r[0]!.descripcion).toBe('Pintar');
    expect(r[0]!.rubroSugerido).toBe('pintor');
  });

  /*
    La lista de la Casa Pérez, como la dictó Laura en el audio. Es el caso que
    el producto promete resolver.
  */
  it('acomoda una lista escrita a las apuradas', () => {
    const lista = [
      { descripcion: 'cambiar toda la instalacion electrica' },
      { descripcion: 'poner ceramicos en el baño chico' },
      { descripcion: 'pintar living y comedor' },
      { descripcion: 'arreglar la perdida de agua de la cocina' },
      { descripcion: 'sacar los escombros del fondo' },
      { descripcion: 'hablar con el cliente del presupuesto' },
    ];
    const r = asignarRubros(lista, rubros);
    expect(r.map((x) => x.rubro?.nombre ?? 'sin rubro')).toEqual([
      'Electricidad',
      'Pisos y revestimientos',
      'Pintura',
      'Plomería',
      'Movimiento de suelos',
      'sin rubro',
    ]);
    expect(r.filter((x) => x.dudoso)).toHaveLength(0);
  });
});

describe('los rubros de un selector', () => {
  const rubro = (nombre: string, orden: number): Rubro => ({
    id: nombre, obraId: null, nombre, orden,
  });

  it('van alfabéticos, no en el orden de la obra', () => {
    /*
      En la lista de tareas el orden de la obra cuenta una historia. En un
      selector de diecisiete renglones no: quien lo abre ya sabe qué palabra
      busca y tiene que encontrarla con el ojo.
    */
    const comoVienenDeLaBase = [
      rubro('Albañilería', 10), rubro('Plomería', 20), rubro('Electricidad', 30),
      rubro('Pintura', 50), rubro('Carpintería', 60),
    ];
    expect(paraElegir(comoVienenDeLaBase).map((r) => r.nombre)).toEqual([
      'Albañilería', 'Carpintería', 'Electricidad', 'Pintura', 'Plomería',
    ]);
  });

  it('"Otros" queda último aunque empiece con O', () => {
    /* No es un nombre, es el cajón de lo que no entró en ninguno. */
    const lista = [rubro('Pintura', 50), rubro('Otros', 999), rubro('Albañilería', 10)];
    expect(paraElegir(lista).map((r) => r.nombre)).toEqual(['Albañilería', 'Pintura', 'Otros']);
  });

  it('ordena con las reglas del castellano, no con las de ASCII', () => {
    /*
      En ASCII la Ñ cae después de la Z y "Álamo" después de "Zapata". Nadie
      busca así.
    */
    const lista = [rubro('Zinguería', 1), rubro('Ñandubay', 2), rubro('Áridos', 3)];
    expect(paraElegir(lista).map((r) => r.nombre)).toEqual(['Áridos', 'Ñandubay', 'Zinguería']);
  });

  it('no toca la lista que recibe', () => {
    const lista = [rubro('Pintura', 50), rubro('Albañilería', 10)];
    paraElegir(lista);
    expect(lista.map((r) => r.nombre)).toEqual(['Pintura', 'Albañilería']);
  });
});
