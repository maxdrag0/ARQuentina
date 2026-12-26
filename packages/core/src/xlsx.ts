/*
  Leer y escribir planillas de Excel, sin depender de una biblioteca grande.

  ── Por qué está escrito a mano ───────────────────────────────────────────

  Las dos bibliotecas conocidas arrastran un desempaquetador de zip con un
  Zip Slip de severidad alta: un archivo preparado puede escribir fuera de la
  carpeta donde se lo descomprime. Y lo que esta app va a abrir son planillas
  que sube cualquiera que tenga el link de una obra. Eso pone la falla
  exactamente en el camino del ataque.

  `fflate` descomprime **en memoria** y no toca el disco, así que ese ataque
  no existe acá: no hay ruta de archivo que envenenar. Lo que queda es leer
  XML de una forma que conocemos, para columnas que nosotros mismos
  definimos en la planilla base.

  ── Qué NO hace ───────────────────────────────────────────────────────────

  No es un lector de Excel completo. No entiende fórmulas (lee el último
  valor calculado, que es lo que Excel guarda), ni fechas como fechas, ni
  formatos. Todo sale como texto y lo interpretan las funciones que ya
  existen: `leerCantidad` sabe leer "1.234,5" mejor que cualquier conversión
  automática, porque sabe que acá la coma es el decimal.

  Un .xlsx es un zip con XML adentro. Nada más que eso.
*/

import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';

/** Tope de filas. Una lista de obra no tiene diez mil renglones; un archivo
    preparado para hacernos quedar sin memoria, sí. */
export const MAXIMO_DE_FILAS = 5_000;

/** Tope de lo que puede pesar la planilla ya descomprimida. Un zip de 1 MB
    puede volverse 1 GB al abrirlo, que es un ataque con nombre propio. */
const MAXIMO_DESCOMPRIMIDO = 20 * 1024 * 1024;

export class PlanillaIlegible extends Error {
  constructor(message: string, readonly motivo: string) {
    super(message);
    this.name = 'PlanillaIlegible';
  }
}

// ──────────────────────────────────────────────────────────── leer

/**
 * Las filas de la primera hoja, como texto.
 *
 * Las celdas vacías vienen como cadena vacía y los huecos del medio se
 * respetan: si alguien borró la columna B, la C sigue siendo la tercera.
 */
export interface HojaLeida {
  /** Como la nombró quien armó la planilla. Vacío si el archivo no lo dice. */
  nombre: string;
  filas: string[][];
}

/**
 * Todas las hojas del libro, en el orden en que están en Excel.
 *
 * Importa el orden y importa el nombre: una planilla nuestra trae una hoja
 * "Tareas" y otra "Materiales", y saber cuál es cuál es lo que evita cargar
 * materiales como si fueran tareas.
 */
export function leerHojas(bytes: Uint8Array): HojaLeida[] {
  const archivos = abrir(bytes);
  const compartidas = leerCadenasCompartidas(archivos['xl/sharedStrings.xml']);

  const hojas: HojaLeida[] = [];
  for (const { nombre, ruta } of hojasDelLibro(archivos)) {
    const contenido = archivos[ruta];
    if (!contenido) continue;
    hojas.push({ nombre, filas: leerFilas(strFromU8(contenido), compartidas) });
  }

  if (hojas.length === 0) {
    throw new PlanillaIlegible('La planilla no tiene ninguna hoja.', 'sin_hoja');
  }
  return hojas;
}

/** Las filas de la primera hoja. Para cuando no importa cuál es. */
export function leerPlanilla(bytes: Uint8Array): string[][] {
  return leerHojas(bytes)[0]!.filas;
}

/*
  Abrir el zip sin gastar la memoria que el archivo pida.

  El tope se controla DOS veces y las dos hacen falta:

  1. En `filter`, que fflate llama con los datos del índice del zip antes de
     descomprimir cada cosa. Ahí está `originalSize`, que es cuánto dice el
     archivo que va a pesar. Sumándolo entrada por entrada, una bomba zip se
     rechaza sin descomprimir ni un byte.

  2. Después, sobre lo que realmente salió. El índice lo escribe quien armó el
     archivo, así que puede mentir: declarar un kilobyte y traer un giga. El
     segundo chequeo es el que no se le puede mentir.

  Esto estaba al revés y era un agujero de verdad: el tope existía pero corría
  después de `unzipSync`, o sea después de gastar la memoria que se quería
  evitar. Medido: un zip de 390 KB alojaba 401 MB antes de que saltara el
  error. Con el tope de 5 MB que acepta el formulario, eso daba varios giga —
  suficiente para voltear una función de Vercel con una subida.
*/
function abrir(bytes: Uint8Array): Record<string, Uint8Array> {
  let archivos: Record<string, Uint8Array>;
  let declarado = 0;

  try {
    archivos = unzipSync(bytes, {
      filter: (archivo) => {
        declarado += archivo.originalSize;
        if (declarado > MAXIMO_DESCOMPRIMIDO) {
          throw new PlanillaIlegible('La planilla es demasiado grande.', 'muy_grande');
        }
        return true;
      },
    });
  } catch (e) {
    /* El tope es un rechazo nuestro, no un zip ilegible: no hay que taparlo. */
    if (e instanceof PlanillaIlegible) throw e;
    throw new PlanillaIlegible(
      'No pudimos abrir el archivo. ¿Seguro que es una planilla de Excel?',
      'no_es_zip',
    );
  }

  let real = 0;
  for (const contenido of Object.values(archivos)) {
    real += contenido.length;
    if (real > MAXIMO_DESCOMPRIMIDO) {
      throw new PlanillaIlegible('La planilla es demasiado grande.', 'muy_grande');
    }
  }
  return archivos;
}

/*
  Qué hojas tiene el libro, con qué nombre y en qué archivo.

  El orden y los nombres están en workbook.xml; el archivo de cada una, en
  sus rels. Excel casi siempre las llama sheet1.xml, sheet2.xml, pero una
  planilla que pasó por Google Sheets o por LibreOffice puede numerarlas de
  otra forma, así que no se puede dar por hecho.
*/
function hojasDelLibro(archivos: Record<string, Uint8Array>): Array<{ nombre: string; ruta: string }> {
  const libro = archivos['xl/workbook.xml'];
  const rels = archivos['xl/_rels/workbook.xml.rels'];

  if (libro && rels) {
    const textoRels = strFromU8(rels);
    const destinos = new Map<string, string>();
    for (const r of textoRels.matchAll(/<Relationship\b[^>]*>/g)) {
      const id = /Id="([^"]+)"/.exec(r[0])?.[1];
      const destino = /Target="([^"]+)"/.exec(r[0])?.[1];
      if (id && destino) destinos.set(id, destino);
    }

    const encontradas: Array<{ nombre: string; ruta: string }> = [];
    for (const h of strFromU8(libro).matchAll(/<sheet\b[^>]*\/?>/g)) {
      const id = /r:id="([^"]+)"/.exec(h[0])?.[1];
      const nombre = desescapar(/name="([^"]*)"/.exec(h[0])?.[1] ?? '');
      const destino = id ? destinos.get(id) : undefined;
      if (!destino) continue;
      const ruta = `xl/${destino.replace(/^\/?(xl\/)?/, '')}`;
      if (archivos[ruta]) encontradas.push({ nombre, ruta });
    }
    if (encontradas.length > 0) return encontradas;
  }

  /* Sin workbook.xml legible, lo que haya en worksheets y sin nombre. */
  return Object.keys(archivos)
    .filter((n) => n.startsWith('xl/worksheets/') && n.endsWith('.xml'))
    .sort()
    .map((ruta) => ({ nombre: '', ruta }));
}

/*
  Las cadenas compartidas.

  Excel no repite un texto que aparece en varias celdas: lo guarda una vez acá
  y la celda apunta con un número. Un `<si>` puede estar partido en varios
  `<t>` cuando el texto tiene partes con formatos distintos ("12 **bolsas**"),
  y hay que pegarlos: quedarse con el primero devolvería "12 " a secas.
*/
function leerCadenasCompartidas(archivo: Uint8Array | undefined): string[] {
  if (!archivo) return [];
  const texto = strFromU8(archivo);
  const cadenas: string[] = [];

  for (const si of texto.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
    let junto = '';
    for (const t of (si[1] ?? '').matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)) junto += t[1] ?? '';
    cadenas.push(desescapar(junto));
  }
  return cadenas;
}

function leerFilas(xml: string, compartidas: readonly string[]): string[][] {
  const filas: string[][] = [];

  for (const fila of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    if (filas.length >= MAXIMO_DE_FILAS) break;

    const celdas: string[] = [];
    for (const c of (fila[1] ?? '').matchAll(/<c([^>]*)>([\s\S]*?)<\/c>/g)) {
      const atributos = c[1] ?? '';
      const cuerpo = c[2] ?? '';

      /* La letra de la columna dice en qué posición va, aunque falten celdas. */
      const ref = /r="([A-Z]+)\d+"/.exec(atributos)?.[1];
      const donde = ref ? numeroDeColumna(ref) : celdas.length;
      while (celdas.length < donde) celdas.push('');

      celdas[donde] = valorDeCelda(atributos, cuerpo, compartidas);
    }

    /* Las celdas sin contenido no aparecen en el XML: <c r="B2"/> tampoco. */
    for (const c of (fila[1] ?? '').matchAll(/<c([^>]*)\/>/g)) {
      const ref = /r="([A-Z]+)\d+"/.exec(c[1] ?? '')?.[1];
      if (!ref) continue;
      const donde = numeroDeColumna(ref);
      while (celdas.length <= donde) celdas.push('');
    }

    filas.push(celdas);
  }

  return filas;
}

function valorDeCelda(atributos: string, cuerpo: string, compartidas: readonly string[]): string {
  const tipo = /t="([^"]+)"/.exec(atributos)?.[1];

  if (tipo === 'inlineStr') {
    let junto = '';
    for (const t of cuerpo.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)) junto += t[1] ?? '';
    return desescapar(junto).trim();
  }

  const v = /<v>([\s\S]*?)<\/v>/.exec(cuerpo)?.[1] ?? '';

  if (tipo === 's') {
    const i = Number(v);
    return (compartidas[i] ?? '').trim();
  }

  /* `str` es el resultado de una fórmula; el resto son números y booleanos. */
  return desescapar(v).trim();
}

/** "A" → 0, "B" → 1, "AA" → 26. */
export function numeroDeColumna(letras: string): number {
  let n = 0;
  for (const letra of letras) n = n * 26 + (letra.charCodeAt(0) - 64);
  return n - 1;
}

/** 0 → "A", 26 → "AA". El inverso, para escribir. */
export function letraDeColumna(indice: number): string {
  let n = indice + 1;
  let letras = '';
  while (n > 0) {
    const resto = (n - 1) % 26;
    letras = String.fromCharCode(65 + resto) + letras;
    n = Math.floor((n - 1) / 26);
  }
  return letras;
}

const ENTIDADES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
};

function desescapar(texto: string): string {
  return texto.replace(/&(#x?[0-9a-fA-F]+|[a-z]+);/g, (entera, cuerpo: string) => {
    if (cuerpo.startsWith('#x') || cuerpo.startsWith('#X')) {
      return String.fromCodePoint(parseInt(cuerpo.slice(2), 16));
    }
    if (cuerpo.startsWith('#')) return String.fromCodePoint(Number(cuerpo.slice(1)));
    return ENTIDADES[cuerpo] ?? entera;
  });
}

function escapar(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    /*
      Los caracteres de control rompen el XML de Excel y no se ven. Vienen
      pegados cuando alguien copia de un PDF.
    */
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}

// ──────────────────────────────────────────────────────────── escribir

export interface ColumnaDePlanilla {
  titulo: string;
  /** Cuántos caracteres de ancho. Sin esto Excel la abre con todo cortado. */
  ancho: number;
}

/**
 * Arma la planilla base: el encabezado, el ancho de las columnas, y las filas
 * de ejemplo que explican mejor que cualquier instructivo.
 *
 * Se usan cadenas en línea (`inlineStr`) en vez de la tabla de cadenas
 * compartidas. Excel acepta las dos; esta no necesita un archivo aparte que
 * mantener en sincronía, y una planilla de veinte filas no gana nada
 * compartiendo texto.
 */
export interface HojaDePlanilla {
  nombre: string;
  titulo: string;
  /** La línea que explica qué hacer. Va debajo del título. */
  instruccion: string;
  columnas: readonly ColumnaDePlanilla[];
  ejemplos: ReadonlyArray<readonly string[]>;
  /** Cuántas filas vacías dejar listas abajo del encabezado. */
  filasEnBlanco?: number;
}

/**
 * Arma el libro con todas sus hojas.
 *
 * Una sola planilla con una hoja por clase, en vez de un archivo por clase:
 * la gente la baja una vez, la guarda, y la vuelve a usar sin preguntarse
 * cuál de las dos era. Y una obra se piensa junta —esto hay que hacerlo,
 * esto hay que comprarlo—, así que separarlas en dos archivos obliga a
 * partir en dos algo que nadie piensa partido.
 *
 * Se usan cadenas en línea (`inlineStr`) en vez de la tabla de cadenas
 * compartidas. Excel acepta las dos; esta no necesita un archivo aparte que
 * mantener en sincronía, y una planilla de veinte filas no gana nada
 * compartiendo texto.
 */
export function armarLibro(hojas: readonly HojaDePlanilla[]): Uint8Array {
  if (hojas.length === 0) throw new Error('Un libro necesita al menos una hoja.');

  const archivos: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(contentTypes(hojas.length)),
    '_rels/.rels': strToU8(RELS),
    'xl/workbook.xml': strToU8(workbook(hojas)),
    'xl/_rels/workbook.xml.rels': strToU8(relsDelLibro(hojas.length)),
    'xl/styles.xml': strToU8(ESTILOS),
  };

  hojas.forEach((hoja, i) => {
    archivos[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(armarHoja(hoja));
  });

  return zipSync(archivos, { level: 6 });
}

function armarHoja(opciones: HojaDePlanilla): string {
  const { titulo, instruccion, columnas, ejemplos, filasEnBlanco = 40 } = opciones;

  /*
    Los ejemplos van ARRIBA del encabezado, y es a propósito.

    El lector empieza a leer recién después de la fila del encabezado, así que
    lo de arriba no entra nunca. Si los ejemplos fueran abajo, quien baja la
    planilla, escribe sus veinte tareas y la sube, importaría también
    "Colocar el termotanque" sin haberlo pedido. Y no se puede resolver
    salteando esos textos: alguna obra de verdad va a tener que colocar un
    termotanque.
  */
  const filas: Array<{ celdas: readonly string[]; estilo: number }> = [];
  filas.push({ celdas: [titulo], estilo: ESTILO.titulo });
  filas.push({ celdas: [instruccion], estilo: ESTILO.ayuda });
  filas.push({ celdas: [], estilo: ESTILO.normal });
  for (const ejemplo of ejemplos) filas.push({ celdas: ejemplo, estilo: ESTILO.ejemplo });
  filas.push({ celdas: columnas.map((c) => c.titulo), estilo: ESTILO.encabezado });
  for (let i = 0; i < filasEnBlanco; i++) filas.push({ celdas: [], estilo: ESTILO.normal });

  /* El ancla va debajo del encabezado, que ahora está más abajo. */
  const filaDelEncabezado = 3 + ejemplos.length + 1;

  const cuerpo = filas
    .map((fila, i) => {
      const numero = i + 1;
      const celdas = fila.celdas
        .map((valor, j) =>
          valor === ''
            ? ''
            : `<c r="${letraDeColumna(j)}${numero}" s="${fila.estilo}" t="inlineStr"><is><t xml:space="preserve">${escapar(valor)}</t></is></c>`,
        )
        .join('');
      return `<row r="${numero}">${celdas}</row>`;
    })
    .join('');

  const anchos = columnas
    .map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.ancho}" customWidth="1"/>`)
    .join('');

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    /* La vista queda anclada bajo el encabezado: al bajar, los títulos se ven. */
    `<sheetViews><sheetView workbookViewId="0" showGridLines="0">` +
    `<pane ySplit="${filaDelEncabezado}" topLeftCell="A${filaDelEncabezado + 1}" activePane="bottomLeft" state="frozen"/>` +
    `</sheetView></sheetViews>` +
    `<cols>${anchos}</cols><sheetData>${cuerpo}</sheetData></worksheet>`
  );
}

function workbook(hojas: readonly HojaDePlanilla[]): string {
  const lista = hojas
    /* Excel corta los nombres de hoja en 31 caracteres y rechaza el archivo
       si viene más largo. */
    .map((h, i) => `<sheet name="${escapar(h.nombre).slice(0, 31)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join('');

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets>${lista}</sheets></workbook>`
  );
}

/* Los índices tienen que coincidir con el orden de `cellXfs` en ESTILOS. */
const ESTILO = { normal: 0, titulo: 1, ayuda: 2, encabezado: 3, ejemplo: 4 } as const;

/* Una entrada por hoja: si falta una, Excel dice que el archivo está dañado. */
function contentTypes(cuantasHojas: number): string {
  const hojas = Array.from({ length: cuantasHojas }, (_, i) =>
    `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
  ).join('');

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    hojas +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    `</Types>`
  );
}

const RELS =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
  `</Relationships>`;

function relsDelLibro(cuantasHojas: number): string {
  const hojas = Array.from({ length: cuantasHojas }, (_, i) =>
    `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
  ).join('');

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    hojas +
    /* Los estilos van después de las hojas para que su rId no pise a ninguna. */
    `<Relationship Id="rId${cuantasHojas + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `</Relationships>`
  );
}

/*
  Los colores son los de la app: tinta, oro, apagado. Una planilla que se
  descarga de ARQuentina tiene que parecerse a ARQuentina; es lo primero que
  el cliente de una obra ve del producto cuando se la reenvían por mail.
*/
const ESTILOS =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
  `<fonts count="5">` +
  `<font><sz val="11"/><name val="Calibri"/></font>` +
  `<font><b/><sz val="14"/><color rgb="FF17252C"/><name val="Calibri"/></font>` +
  `<font><sz val="9"/><color rgb="FF5C6B70"/><name val="Calibri"/></font>` +
  `<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>` +
  `<font><i/><sz val="11"/><color rgb="FF5C6B70"/><name val="Calibri"/></font>` +
  `</fonts>` +
  `<fills count="4">` +
  `<fill><patternFill patternType="none"/></fill>` +
  `<fill><patternFill patternType="gray125"/></fill>` +
  `<fill><patternFill patternType="solid"><fgColor rgb="FF17252C"/><bgColor indexed="64"/></patternFill></fill>` +
  `<fill><patternFill patternType="solid"><fgColor rgb="FFFBF6EA"/><bgColor indexed="64"/></patternFill></fill>` +
  `</fills>` +
  `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
  `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
  `<cellXfs count="5">` +
  `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
  `<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>` +
  `<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>` +
  `<xf numFmtId="0" fontId="3" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
  `<xf numFmtId="0" fontId="4" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
  `</cellXfs>` +
  `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>` +
  `</styleSheet>`;
