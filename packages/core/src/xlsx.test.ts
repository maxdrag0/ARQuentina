import { describe, it, expect } from 'vitest';
import { unzipSync, strFromU8, strToU8, zipSync } from 'fflate';
import {
  MAXIMO_DE_FILAS,
  PlanillaIlegible,
  armarLibro,
  letraDeColumna,
  leerPlanilla,
  numeroDeColumna,
} from './xlsx';

/* Una hoja como la que escribe Excel de verdad: cadenas compartidas, huecos,
   celdas vacías con etiqueta propia, fórmulas y entidades. */
function comoLaEscribeExcel(opciones: {
  compartidas?: string[];
  filas: string[];
}): Uint8Array {
  const { compartidas = [], filas } = opciones;
  const archivos: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8('<Types/>'),
    'xl/workbook.xml': strToU8(
      '<workbook xmlns:r="x"><sheets><sheet name="Hoja1" sheetId="1" r:id="rId1"/></sheets></workbook>',
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      '<Relationships><Relationship Id="rId1" Type="t" Target="worksheets/sheet1.xml"/></Relationships>',
    ),
    'xl/worksheets/sheet1.xml': strToU8(`<worksheet><sheetData>${filas.join('')}</sheetData></worksheet>`),
  };
  if (compartidas.length > 0) {
    archivos['xl/sharedStrings.xml'] = strToU8(
      `<sst>${compartidas.map((c) => `<si><t>${c}</t></si>`).join('')}</sst>`,
    );
  }
  return zipSync(archivos);
}

describe('leer una planilla', () => {
  it('lee las cadenas compartidas, que es como guarda Excel el texto repetido', () => {
    /*
      Excel no repite un texto que está en varias celdas: lo guarda una vez y
      la celda apunta con un número. Un lector que no lo sepa devuelve "0" y
      "1" en vez de palabras, y nadie entiende por qué su planilla entró vacía.
    */
    const bytes = comoLaEscribeExcel({
      compartidas: ['Plomería', 'Colocar el termotanque'],
      filas: ['<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>'],
    });
    expect(leerPlanilla(bytes)).toEqual([['Plomería', 'Colocar el termotanque']]);
  });

  it('respeta los huecos: la columna C sigue siendo la tercera', () => {
    /*
      Si alguien deja la del medio vacía, Excel no escribe esa celda. Un
      lector que empuje todo a la izquierda mete la cantidad en la columna de
      la unidad, y entran 25 "bolsas de nada".
    */
    const bytes = comoLaEscribeExcel({
      filas: ['<row r="1"><c r="A1" t="inlineStr"><is><t>uno</t></is></c><c r="C1" t="inlineStr"><is><t>tres</t></is></c></row>'],
    });
    expect(leerPlanilla(bytes)).toEqual([['uno', '', 'tres']]);
  });

  it('pega los pedazos de un texto con formatos distintos', () => {
    /*
      "12 **bolsas**" queda partido en dos <t>. Quedarse con el primero
      devuelve "12 " y se pierde la unidad.
    */
    const bytes = zipSync({
      'xl/worksheets/sheet1.xml': strToU8('<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row></sheetData></worksheet>'),
      'xl/sharedStrings.xml': strToU8('<sst><si><r><t>12 </t></r><r><t>bolsas</t></r></si></sst>'),
    });
    expect(leerPlanilla(bytes)).toEqual([['12 bolsas']]);
  });

  it('desarma las entidades de XML', () => {
    const bytes = comoLaEscribeExcel({
      compartidas: ['Hierro &amp; acero', 'Perfil &lt; 3mm', 'Caf&#233;'],
      filas: ['<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>'],
    });
    expect(leerPlanilla(bytes)).toEqual([['Hierro & acero', 'Perfil < 3mm', 'Café']]);
  });

  it('lee números y el resultado de una fórmula', () => {
    const bytes = comoLaEscribeExcel({
      filas: ['<row r="1"><c r="A1"><v>25</v></c><c r="B1" t="str"><f>A1*2</f><v>50</v></c></row>'],
    });
    expect(leerPlanilla(bytes)).toEqual([['25', '50']]);
  });

  it('encuentra la hoja aunque no se llame sheet1', () => {
    /*
      Una planilla que pasó por Google Sheets o LibreOffice puede traer otro
      nombre. El orden de verdad está en workbook.xml.
    */
    const bytes = zipSync({
      'xl/workbook.xml': strToU8('<workbook xmlns:r="x"><sheets><sheet name="Tareas" sheetId="1" r:id="rId9"/></sheets></workbook>'),
      'xl/_rels/workbook.xml.rels': strToU8('<Relationships><Relationship Id="rId9" Type="t" Target="worksheets/otraHoja.xml"/></Relationships>'),
      'xl/worksheets/otraHoja.xml': strToU8('<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>acá estoy</t></is></c></row></sheetData></worksheet>'),
    });
    expect(leerPlanilla(bytes)).toEqual([['acá estoy']]);
  });

  it('un archivo que no es una planilla se rechaza con palabras', () => {
    const r = () => leerPlanilla(strToU8('esto es un .txt al que le cambiaron el nombre'));
    expect(r).toThrow(PlanillaIlegible);
    expect(r).toThrow(/planilla de Excel/);
  });

  it('corta en el tope de filas en vez de quedarse sin memoria', () => {
    const muchas = Array.from(
      { length: MAXIMO_DE_FILAS + 50 },
      (_, i) => `<row r="${i + 1}"><c r="A${i + 1}" t="inlineStr"><is><t>x</t></is></c></row>`,
    );
    expect(leerPlanilla(comoLaEscribeExcel({ filas: muchas }))).toHaveLength(MAXIMO_DE_FILAS);
  });
});

describe('armar la planilla base y volver a leerla', () => {
  const planilla = () =>
    armarLibro([{
      nombre: 'Tareas',
      titulo: 'Tareas de la obra',
      instruccion: 'Escribí abajo del encabezado.',
      columnas: [
        { titulo: 'Rubro', ancho: 24 },
        { titulo: 'Tarea', ancho: 60 },
      ],
      ejemplos: [
        ['Plomería', 'Colocar el termotanque'],
        ['Pintura', 'Dos manos en el living'],
      ],
      filasEnBlanco: 3,
    }]);

  it('lo que se escribe es lo que se lee', () => {
    /*
      La prueba que importa de todo este archivo. El lector y el escritor
      están escritos a mano los dos; si alguno se equivoca con las letras de
      columna o con el escapado, acá se cae.
    */
    const filas = leerPlanilla(planilla());

    expect(filas[0]).toEqual(['Tareas de la obra']);
    expect(filas[1]).toEqual(['Escribí abajo del encabezado.']);
    expect(filas[3]).toEqual(['Plomería', 'Colocar el termotanque']);
    expect(filas[4]).toEqual(['Pintura', 'Dos manos en el living']);
    expect(filas[5]).toEqual(['Rubro', 'Tarea']);
  });

  it('los ejemplos quedan ARRIBA del encabezado, que es lo que impide importarlos', () => {
    /*
      Si estuvieran abajo, quien baja la planilla, escribe sus veinte tareas y
      la sube, importaría también "Colocar el termotanque" sin pedirlo. Y no
      alcanza con saltear esos textos: alguna obra de verdad va a tener que
      colocar un termotanque.
    */
    const filas = leerPlanilla(planilla());
    const encabezado = filas.findIndex((f) => f[0] === 'Rubro' && f[1] === 'Tarea');
    const ejemplo = filas.findIndex((f) => f[1] === 'Colocar el termotanque');

    expect(encabezado).toBeGreaterThan(0);
    expect(ejemplo).toBeGreaterThan(-1);
    expect(ejemplo).toBeLessThan(encabezado);
  });

  it('deja filas en blanco abajo, listas para escribir', () => {
    /* título + instrucción + vacía + 2 ejemplos + encabezado + 3 blancos */
    expect(leerPlanilla(planilla())).toHaveLength(9);
  });

  it('es un zip con las partes que Excel pide', () => {
    const partes = Object.keys(unzipSync(planilla()));
    expect(partes).toContain('[Content_Types].xml');
    expect(partes).toContain('_rels/.rels');
    expect(partes).toContain('xl/workbook.xml');
    expect(partes).toContain('xl/_rels/workbook.xml.rels');
    expect(partes).toContain('xl/styles.xml');
    expect(partes).toContain('xl/worksheets/sheet1.xml');
  });

  it('escapa lo que rompería el XML en vez de generar un archivo corrupto', () => {
    const bytes = armarLibro([{
      nombre: 'Hoja',
      titulo: 'Hierro & acero <3mm>',
      instruccion: 'Escribí abajo del encabezado.',
      columnas: [{ titulo: 'Rubro', ancho: 10 }],
      ejemplos: [['Caño "A" & codo']],
      filasEnBlanco: 0,
    }]);

    const xml = strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml']!);
    expect(xml).not.toMatch(/<t[^>]*>[^<]*&(?!amp;|lt;|gt;|#)/);
    expect(leerPlanilla(bytes)[0]).toEqual(['Hierro & acero <3mm>']);
    expect(leerPlanilla(bytes)[3]).toEqual(['Caño "A" & codo']);
  });

  it('los caracteres de control se van, que es lo que pasa al copiar de un PDF', () => {
    const bytes = armarLibro([{
      nombre: 'Hoja',
      titulo: 'T',
      instruccion: 'Escribí abajo del encabezado.',
      columnas: [{ titulo: 'Rubro', ancho: 10 }],
      ejemplos: [['Caño\u0001 de PVC']],
      filasEnBlanco: 0,
    }]);
    expect(leerPlanilla(bytes)[3]).toEqual(['Caño de PVC']);
  });

  it('la hoja no pasa los 31 caracteres que admite Excel', () => {
    const bytes = armarLibro([{
      nombre: 'Un nombre larguísimo que no entra de ninguna manera',
      titulo: 'T',
      instruccion: 'Escribí abajo del encabezado.',
      columnas: [{ titulo: 'A', ancho: 10 }],
      ejemplos: [],
      filasEnBlanco: 0,
    }]);
    const nombre = /name="([^"]*)"/.exec(strFromU8(unzipSync(bytes)['xl/workbook.xml']!))?.[1] ?? '';
    expect(nombre.length).toBeLessThanOrEqual(31);
  });
});

describe('las letras de las columnas', () => {
  it('van y vuelven', () => {
    for (const [letras, numero] of [['A', 0], ['B', 1], ['Z', 25], ['AA', 26], ['AZ', 51], ['BA', 52]] as const) {
      expect(numeroDeColumna(letras)).toBe(numero);
      expect(letraDeColumna(numero)).toBe(letras);
    }
  });
});

/*
  Bombas zip.

  Esto no es un caso hipotético: el tope de 20 MB existía desde el principio
  pero corría DESPUÉS de `unzipSync`, o sea después de gastar la memoria que
  quería evitar. Medido con `probar-bomba.mjs`: 390 KB de archivo alojaban
  401 MB antes de que saltara el error.

  Las dos de acá abajo son las dos formas de la misma bomba. La honesta
  declara en el índice del zip lo que pesa, y se frena mirando ese número. La
  que miente declara mil bytes y trae cien megas, que es exactamente lo que
  evade un tope que solo mire lo declarado: para esa hace falta el segundo
  chequeo, sobre lo que realmente salió.
*/
describe('planillas preparadas para hacer daño', () => {
  /*
    Un zip chiquito que al abrirlo pesa 30 MB: arriba del tope de 20 y abajo
    de lo que tarda en comprimirse una vez. Se arma una sola vez porque
    comprimir treinta megas de ceros no es gratis ni en una prueba.
  */
  const bomba = zipSync({
    '[Content_Types].xml': new Uint8Array(0),
    'relleno.bin': new Uint8Array(30 * 1024 * 1024),
  });

  it('rechaza una bomba que declara lo que pesa', () => {
    try {
      leerPlanilla(bomba);
      expect.unreachable('tendría que haber tirado PlanillaIlegible');
    } catch (e) {
      expect(e).toBeInstanceOf(PlanillaIlegible);
      expect((e as PlanillaIlegible).motivo).toBe('muy_grande');
    }
  });

  it('no se la puede colar mintiendo el tamaño en el índice del zip', () => {
    const bytes = Uint8Array.from(bomba);
    const v = new DataView(bytes.buffer);
    let tocados = 0;
    for (let i = 0; i < bytes.length - 30; i++) {
      const firma = v.getUint32(i, true);
      /* El tamaño descomprimido va en el encabezado local y en el índice. */
      if (firma === 0x04034b50) { v.setUint32(i + 22, 1024, true); tocados++; }
      if (firma === 0x02014b50) { v.setUint32(i + 24, 1024, true); tocados++; }
    }
    expect(tocados).toBeGreaterThan(0);

    /* Da igual con qué motivo lo rechace: lo que importa es que no pase. */
    expect(() => leerPlanilla(bytes)).toThrow(PlanillaIlegible);
  });

  it('un archivo que no es un zip no revienta, avisa', () => {
    expect(() => leerPlanilla(strToU8('esto es un .txt renombrado'))).toThrow(PlanillaIlegible);
  });
});
