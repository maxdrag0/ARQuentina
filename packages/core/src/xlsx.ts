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
export function leerPlanilla(bytes: Uint8Array): string[][] {
  let archivos: Record<string, Uint8Array>;
  try {
    archivos = unzipSync(bytes);
  } catch {
    throw new PlanillaIlegible(
      'No pudimos abrir el archivo. ¿Seguro que es una planilla de Excel?',
      'no_es_zip',
    );
  }

  let total = 0;
  for (const contenido of Object.values(archivos)) {
    total += contenido.length;
    if (total > MAXIMO_DESCOMPRIMIDO) {
      throw new PlanillaIlegible('La planilla es demasiado grande.', 'muy_grande');
    }
  }

  const hoja = archivos[rutaDeLaPrimeraHoja(archivos)];
  if (!hoja) {
    throw new PlanillaIlegible('La planilla no tiene ninguna hoja.', 'sin_hoja');
  }

  const compartidas = leerCadenasCompartidas(archivos['xl/sharedStrings.xml']);
  return leerFilas(strFromU8(hoja), compartidas);
}

/*
  Qué hoja es la primera.

  Excel casi siempre la llama sheet1.xml, pero no siempre: una planilla que
  pasó por Google Sheets o por LibreOffice puede tener otro nombre. El orden
  de verdad está en workbook.xml, y el nombre del archivo en sus rels.
*/
function rutaDeLaPrimeraHoja(archivos: Record<string, Uint8Array>): string {
  const libro = archivos['xl/workbook.xml'];
  const rels = archivos['xl/_rels/workbook.xml.rels'];

  if (libro && rels) {
    const idDeLaPrimera = /<sheet[^>]*r:id="([^"]+)"/.exec(strFromU8(libro))?.[1];
    if (idDeLaPrimera) {
      const texto = strFromU8(rels);
      const busca = new RegExp(`Id="${idDeLaPrimera}"[^>]*Target="([^"]+)"`);
      const destino = busca.exec(texto)?.[1] ?? /Target="([^"]+)"[^>]*Id="/.exec(texto)?.[1];
      if (destino) {
        const limpio = destino.replace(/^\/?(xl\/)?/, '');
        if (archivos[`xl/${limpio}`]) return `xl/${limpio}`;
      }
    }
  }

  if (archivos['xl/worksheets/sheet1.xml']) return 'xl/worksheets/sheet1.xml';
  return Object.keys(archivos).find((n) => n.startsWith('xl/worksheets/')) ?? '';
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
export function armarPlanilla(opciones: {
  nombreDeLaHoja: string;
  titulo: string;
  /** La línea que explica qué hacer. Va debajo del título. */
  instruccion: string;
  columnas: readonly ColumnaDePlanilla[];
  ejemplos: ReadonlyArray<readonly string[]>;
  /** Cuántas filas vacías dejar listas abajo de los ejemplos. */
  filasEnBlanco?: number;
}): Uint8Array {
  const { nombreDeLaHoja, titulo, instruccion, columnas, ejemplos, filasEnBlanco = 40 } = opciones;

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

  const hoja =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    /* La vista queda anclada bajo el encabezado: al bajar, los títulos se ven. */
    `<sheetViews><sheetView workbookViewId="0" showGridLines="0">` +
    `<pane ySplit="${filaDelEncabezado}" topLeftCell="A${filaDelEncabezado + 1}" activePane="bottomLeft" state="frozen"/>` +
    `</sheetView></sheetViews>` +
    `<cols>${anchos}</cols><sheetData>${cuerpo}</sheetData></worksheet>`;

  const libro =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets><sheet name="${escapar(nombreDeLaHoja).slice(0, 31)}" sheetId="1" r:id="rId1"/></sheets>` +
    `</workbook>`;

  return zipSync(
    {
      '[Content_Types].xml': strToU8(CONTENT_TYPES),
      '_rels/.rels': strToU8(RELS),
      'xl/workbook.xml': strToU8(libro),
      'xl/_rels/workbook.xml.rels': strToU8(RELS_LIBRO),
      'xl/styles.xml': strToU8(ESTILOS),
      'xl/worksheets/sheet1.xml': strToU8(hoja),
    },
    { level: 6 },
  );
}

/* Los índices tienen que coincidir con el orden de `cellXfs` en ESTILOS. */
const ESTILO = { normal: 0, titulo: 1, ayuda: 2, encabezado: 3, ejemplo: 4 } as const;

const CONTENT_TYPES =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
  `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
  `<Default Extension="xml" ContentType="application/xml"/>` +
  `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
  `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
  `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
  `</Types>`;

const RELS =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
  `</Relationships>`;

const RELS_LIBRO =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
  `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
  `</Relationships>`;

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
