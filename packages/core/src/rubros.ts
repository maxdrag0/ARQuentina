/*
  De un nombre de rubro escrito por cualquiera al rubro de la obra.

  La IA devuelve el rubro como texto: «electrico», «Plomeria», «aire
  acondicionado». Nadie escribe «Pisos y revestimientos» tal cual. Esto hace la
  traducción, y —lo que importa más— **avisa cuando no está seguro** en vez de
  elegir al azar.

  Por qué vive acá y no en el prompt: un prompt no se puede testear sin gastar
  plata y sin esperar. Esto corre en milisegundos y tiene los casos escritos.
*/

import type { Rubro } from './obra';

/** Sin acentos, sin mayúsculas, sin puntuación. «Albañilería» → «albanileria». */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/*
  Cómo le dice la gente a cada rubro. La clave es el nombre del rubro base
  normalizado; los valores son lo que de verdad escribe un arquitecto apurado o
  lo que devuelve la IA.

  No están los plurales ni el nombre mismo: eso lo resuelve el emparejado.
*/
const COMO_LE_DICEN: Readonly<Record<string, readonly string[]>> = {
  albanileria: ['albanil', 'mamposteria', 'revoque', 'revoques', 'carpeta', 'contrapiso', 'pared', 'paredes', 'ladrillos'],
  plomeria: ['plomero', 'agua', 'sanitarios', 'sanitario', 'cloacas', 'cloacal', 'desague', 'desagues', 'griferia', 'canerias de agua'],
  electricidad: ['electrico', 'electrica', 'electricista', 'luz', 'tablero', 'bocas', 'cableado', 'instalacion electrica'],
  gas: ['gasista', 'instalacion de gas', 'canerias de gas'],
  pintura: ['pintor', 'pintar', 'latex', 'esmalte', 'enduido'],
  carpinteria: ['carpintero', 'muebles', 'mueble', 'placard', 'placares', 'placards', 'mesada de madera'],
  herreria: ['herrero', 'rejas', 'reja', 'baranda', 'barandas', 'porton', 'portones'],
  techos: ['techo', 'cubierta', 'cubiertas', 'zingueria', 'canaleta', 'canaletas'],
  aberturas: ['abertura', 'ventanas', 'ventana', 'puertas', 'puerta', 'vidrios', 'vidrio', 'herrajes'],
  'pisos y revestimientos': ['pisos', 'piso', 'ceramicos', 'ceramico', 'porcelanato', 'porcelanatos', 'pastina', 'zocalo', 'zocalos', 'revestimiento', 'revestimientos', 'azulejos'],
  'movimiento de suelos': ['excavacion', 'excavaciones', 'relleno', 'compactacion', 'escombros', 'retiro de escombros', 'nivelacion'],
  'estructura y hormigon': ['hormigon', 'estructura', 'losa', 'losas', 'columnas', 'columna', 'vigas', 'viga', 'fundacion', 'fundaciones', 'platea', 'encofrado'],
  climatizacion: ['aire', 'aires', 'aire acondicionado', 'split', 'splits', 'calefaccion', 'radiadores', 'radiador', 'conductos', 'losa radiante'],
  impermeabilizacion: ['membrana', 'membranas', 'hidrofugo', 'aislacion', 'juntas'],
  limpieza: ['limpieza de obra', 'limpieza fina', 'retiro final'],
  honorarios: ['honorario', 'direccion de obra', 'proyecto', 'planos', 'municipalidad', 'tramites', 'tramite', 'gestoria'],
  otros: ['varios', 'otro', 'sin rubro', 'general'],
};

/*
  Términos que de verdad caen en dos rubros. Acá NO se elige: se marca dudoso y
  la pantalla pregunta.

  El caso que más se repite: el cableado de un aire acondicionado lo hace el
  electricista pero es parte de la climatización, y cada estudio lo carga
  distinto. Elegir uno en silencio es peor que preguntar, porque el error
  aparece recién cuando alguien suma lo gastado por rubro.
*/
const AMBIGUOS: Readonly<Record<string, readonly string[]>> = {
  'cableado del aire': ['electricidad', 'climatizacion'],
  'cableado de los aires': ['electricidad', 'climatizacion'],
  'instalacion del aire': ['electricidad', 'climatizacion'],
  membrana: ['techos', 'impermeabilizacion'],
  membranas: ['techos', 'impermeabilizacion'],
  zingueria: ['techos', 'herreria'],
  mesada: ['carpinteria', 'pisos y revestimientos'],
  mesadas: ['carpinteria', 'pisos y revestimientos'],
  contrapiso: ['albanileria', 'pisos y revestimientos'],
  carpeta: ['albanileria', 'pisos y revestimientos'],
  'bacha de cocina': ['plomeria', 'carpinteria'],
  'termotanque': ['plomeria', 'gas'],
  'calefon': ['plomeria', 'gas'],
  'caldera': ['climatizacion', 'gas'],
};

export interface RubroEncontrado {
  /** El rubro, o null si no se pudo decidir. */
  rubro: Rubro | null;
  /**
   * La IA o la persona no fueron claras y hay más de un rubro posible. La
   * pantalla lo marca y pregunta; nunca se guarda así sin que alguien mire.
   */
  dudoso: boolean;
  /** Los candidatos, cuando es dudoso. Para que la pantalla ofrezca los dos. */
  candidatos: Rubro[];
}

const nada: RubroEncontrado = { rubro: null, dudoso: false, candidatos: [] };

/**
 * Busca el rubro por nombre. Primero exacto, después por cómo le dice la
 * gente, y si el término cae en dos, lo marca dudoso.
 *
 * `texto` puede ser el rubro que devolvió la IA o la descripción de la tarea:
 * si la IA no mandó rubro, se busca en la descripción, que es donde suele
 * estar la pista.
 */
export function buscarRubro(texto: string | null | undefined, rubros: readonly Rubro[]): RubroEncontrado {
  if (!texto?.trim()) return nada;
  const buscado = normalizar(texto);
  if (!buscado) return nada;

  const porNombre = new Map(rubros.map((r) => [normalizar(r.nombre), r]));
  const traer = (nombres: readonly string[]): Rubro[] =>
    nombres.map((n) => porNombre.get(n)).filter((r): r is Rubro => Boolean(r));

  // 1. El nombre tal cual, o contenido en el texto.
  const exacto = porNombre.get(buscado);
  if (exacto) return { rubro: exacto, dudoso: false, candidatos: [exacto] };

  // 2. ¿Es un término que cae en dos rubros? Esto va ANTES del emparejado por
  //    alias: «membrana» aparece en los alias de impermeabilización, y elegir
  //    ese sin preguntar es justo el error que queremos evitar.
  for (const [termino, nombres] of Object.entries(AMBIGUOS)) {
    if (buscado === termino || buscado.includes(termino)) {
      const candidatos = traer(nombres);
      if (candidatos.length >= 2) return { rubro: null, dudoso: true, candidatos };
    }
  }

  // 3. El nombre de un rubro mencionado adentro del texto.
  const mencionado = rubros.find((r) => {
    const n = normalizar(r.nombre);
    return n.length > 3 && buscado.includes(n);
  });
  if (mencionado) return { rubro: mencionado, dudoso: false, candidatos: [mencionado] };

  // 4. Cómo le dice la gente. El alias más largo gana: «instalacion electrica»
  //    antes que «electrico», que podría estar adentro de otra frase.
  const pegaron: { rubro: Rubro; largo: number }[] = [];
  for (const [nombreRubro, alias] of Object.entries(COMO_LE_DICEN)) {
    const rubro = porNombre.get(nombreRubro);
    if (!rubro) continue;
    for (const a of alias) {
      const esPalabra = new RegExp(`(^|\\s)${a}($|\\s)`).test(buscado);
      if (esPalabra) pegaron.push({ rubro, largo: a.length });
    }
  }
  if (pegaron.length) {
    pegaron.sort((x, y) => y.largo - x.largo);
    const mejor = pegaron[0]!;
    const empatados = pegaron.filter((p) => p.largo === mejor.largo && p.rubro.id !== mejor.rubro.id);
    if (empatados.length) {
      return { rubro: null, dudoso: true, candidatos: [mejor.rubro, ...empatados.map((e) => e.rubro)] };
    }
    return { rubro: mejor.rubro, dudoso: false, candidatos: [mejor.rubro] };
  }

  return nada;
}

/**
 * Para una lista entera. Cuando la IA no mandó rubro, busca en la descripción
 * antes de darse por vencida.
 */
export function asignarRubros<T extends { descripcion: string; rubroSugerido?: string | null }>(
  items: readonly T[],
  rubros: readonly Rubro[],
): (T & RubroEncontrado)[] {
  return items.map((item) => {
    const porSugerencia = buscarRubro(item.rubroSugerido, rubros);
    if (porSugerencia.rubro || porSugerencia.dudoso) return { ...item, ...porSugerencia };
    return { ...item, ...buscarRubro(item.descripcion, rubros) };
  });
}

/*
  Los rubros como van en un selector, que no es como van en la lista.

  En la lista de tareas el orden es el de la obra: primero se mueve el suelo,
  después la estructura, al final la limpieza. Ese orden cuenta una historia y
  por eso está en la columna `orden`.

  En un selector no sirve para nada. Quien lo abre ya sabe qué palabra busca y
  la busca con el ojo, no con el calendario: en una lista de diecisiete
  renglones donde "Pintura" está quinta sin razón visible, hay que leerlos
  todos. Alfabético se recorre de un vistazo.

  "Otros" queda último aunque empiece con O: no es un nombre, es el cajón
  donde va lo que no entró en ninguno, y en el medio de la lista parece una
  especialidad más.
*/
export function paraElegir(rubros: readonly Rubro[]): Rubro[] {
  const esCajon = (r: Rubro) => r.nombre.trim().toLowerCase() === 'otros';

  return [...rubros].sort((a, b) => {
    if (esCajon(a) !== esCajon(b)) return esCajon(a) ? 1 : -1;
    return a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' });
  });
}
