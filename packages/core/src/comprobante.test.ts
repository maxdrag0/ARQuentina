import { describe, it, expect } from 'vitest';
import { RUBROS_BASE, type Rubro } from './obra';
import { deCentavos, type MonedasDeObra } from './monedas';

import {
  esquemaDeComprobante,
  instruccionesDeComprobante,
  revisarComprobante,
  type ComprobanteLeido,
} from './comprobante';

const rubros: Rubro[] = RUBROS_BASE.map((r, i) => ({
  id: `r-${i}`,
  obraId: null,
  nombre: r.nombre,
  orden: r.orden,
}));

const casaPerez: MonedasDeObra = { principal: 'ARS', secundaria: 'USD', pais: 'AR' };
const quincho: MonedasDeObra = { principal: 'ARS', secundaria: null, pais: 'AR' };
const hoy = new Date(2026, 11, 23);

const leido = (cambios: Partial<ComprobanteLeido> = {}): ComprobanteLeido => ({
  comercio: 'Ferretería San Martín',
  total: 1815,
  moneda: 'ARS',
  fecha: '2026-12-23',
  numero: 'B 0003-00001234',
  rubro: 'Herrería',
  renglones: [
    { descripcion: 'Tornillos x5', importe: 1000 },
    { descripcion: 'Tuercas x5', importe: 500 },
  ],
  ...cambios,
});

const avisos = (c: ComprobanteLeido, m = casaPerez) =>
  revisarComprobante(c, m, rubros, hoy).avisos.map((a) => a.motivo);

describe('leer un comprobante', () => {
  it('propone un egreso con el total que se pagó', () => {
    const r = revisarComprobante(leido(), casaPerez, rubros, hoy);
    expect(r.concepto).toBe('Compra en Ferretería San Martín');
    expect(deCentavos(r.total!, 'ARS')).toBe(1815);
    expect(r.fecha).toBe('2026-12-23');
    expect(r.numero).toBe('B 0003-00001234');
    expect(r.listoParaGuardar).toBe(true);
  });

  /*
    EL CASO QUE JUSTIFICA TODO ESTO.

    En una factura A los renglones van en neto y el total lleva IVA. Si se
    cargaran los renglones, el libro quedaría 21% corto en cada compra, para
    siempre, sin que nada avisara. Se carga el total.
  */
  it('carga el total y NO la suma de los renglones', () => {
    const r = revisarComprobante(leido(), casaPerez, rubros, hoy);
    const suma = 1000 + 500;
    expect(deCentavos(r.total!, 'ARS')).toBe(1815);
    expect(deCentavos(r.total!, 'ARS')).not.toBe(suma);
  });

  it('explica la diferencia en vez de dejar a la persona adivinando', () => {
    const r = revisarComprobante(leido(), casaPerez, rubros, hoy);
    const aviso = r.avisos.find((a) => a.motivo === 'renglones_no_suman');
    expect(aviso?.mensaje).toContain('IVA');
    expect(aviso?.mensaje).toContain('total');
  });

  it('una diferencia que no es IVA se avisa sin inventarle una explicación', () => {
    // El doble del neto no es IVA de nada.
    const r = revisarComprobante(leido({ total: 3000 }), casaPerez, rubros, hoy);
    const aviso = r.avisos.find((a) => a.motivo === 'renglones_no_suman');
    expect(aviso).toBeDefined();
    expect(aviso!.mensaje).not.toContain('IVA');
  });

  it('un ticket donde los renglones sí suman no avisa nada raro', () => {
    const r = revisarComprobante(leido({ total: 1500 }), casaPerez, rubros, hoy);
    expect(r.avisos.map((a) => a.motivo)).not.toContain('renglones_no_suman');
  });

  it('los renglones se guardan como detalle, no se convierten en egresos', () => {
    const r = revisarComprobante(leido(), casaPerez, rubros, hoy);
    expect(r.renglones).toHaveLength(2);
    expect(r.renglones[0]!.descripcion).toBe('Tornillos x5');
  });
});

describe('lo que no se deja pasar', () => {
  it('sin total no se puede guardar', () => {
    const r = revisarComprobante(leido({ total: null }), casaPerez, rubros, hoy);
    expect(r.total).toBeNull();
    expect(r.listoParaGuardar).toBe(false);
    expect(r.avisos.map((a) => a.motivo)).toContain('sin_total');
  });

  it('nunca se calcula el total sumando renglones', () => {
    const r = revisarComprobante(leido({ total: null }), casaPerez, rubros, hoy);
    // Tiene renglones que suman 1500, y aun así el total queda en null.
    expect(r.renglones).toHaveLength(2);
    expect(r.total).toBeNull();
  });

  it('un total de cero o negativo no es un total', () => {
    expect(avisos(leido({ total: 0 }))).toContain('total_invalido');
    expect(avisos(leido({ total: -500 }))).toContain('total_invalido');
    expect(revisarComprobante(leido({ total: 0 }), casaPerez, rubros, hoy).listoParaGuardar)
      .toBe(false);
  });

  it('sin fecha no se puede guardar', () => {
    const r = revisarComprobante(leido({ fecha: null }), casaPerez, rubros, hoy);
    expect(r.listoParaGuardar).toBe(false);
    expect(r.avisos.map((a) => a.motivo)).toContain('sin_fecha');
  });

  it('una fecha mal escrita se trata como ausente', () => {
    expect(avisos(leido({ fecha: '23 de diciembre' }))).toContain('sin_fecha');
    expect(avisos(leido({ fecha: '04/03/2026' }))).toContain('sin_fecha');
  });

  /*
    Que tenga forma de fecha no la hace una fecha. "2026-13-45" pasa cualquier
    chequeo de forma, y `new Date(2026, 12, 45)` no se queja: rueda al 14 de
    enero de 2027. Una foto movida donde el 1 se lee como 7 produce esto.
  */
  it('una fecha imposible no se cuela rodando al mes siguiente', () => {
    for (const imposible of ['2026-13-45', '2026-02-30', '2026-00-10', '2026-12-32']) {
      const r = revisarComprobante(leido({ fecha: imposible }), casaPerez, rubros, hoy);
      expect(r.avisos.map((a) => a.motivo), imposible).toContain('sin_fecha');
      expect(r.fecha, imposible).toBe('');
      expect(r.listoParaGuardar, imposible).toBe(false);
    }
  });

  it('el 29 de febrero existe en año bisiesto y no en otro', () => {
    expect(avisos(leido({ fecha: '2028-02-29' }))).not.toContain('sin_fecha');
    expect(avisos(leido({ fecha: '2026-02-29' }))).toContain('sin_fecha');
  });

  /*
    Entre 2026 y 2028 hay un trazo de diferencia en una foto movida, y un
    gasto con fecha de dentro de dos años se va al final de la lista y no lo
    encuentra nadie.
  */
  it('una fecha que todavía no llegó se marca', () => {
    expect(avisos(leido({ fecha: '2028-03-04' }))).toContain('fecha_futura');
    expect(avisos(leido({ fecha: '2026-12-24' }))).toContain('fecha_futura');
  });

  it('la de hoy no se marca', () => {
    expect(avisos(leido({ fecha: '2026-12-23' }))).not.toContain('fecha_futura');
  });

  it('sin saber qué día es hoy, no se opina de la fecha', () => {
    const r = revisarComprobante(leido({ fecha: '2028-03-04' }), casaPerez, rubros);
    expect(r.avisos.map((a) => a.motivo)).not.toContain('fecha_futura');
    // Y sigue siendo pura: dos llamadas, lo mismo.
    expect(r.avisos).toEqual(revisarComprobante(leido({ fecha: '2028-03-04' }), casaPerez, rubros).avisos);
  });

  it('una moneda que la obra no lleva se marca y no se mete sola', () => {
    const r = revisarComprobante(leido({ moneda: 'EUR' }), casaPerez, rubros, hoy);
    expect(r.avisos.map((a) => a.motivo)).toContain('moneda_ajena');
    // Cae en la principal de la obra, no en la del comprobante.
    expect(r.moneda).toBe('ARS');
  });

  it('en una obra de una sola moneda, un comprobante en dólares se marca', () => {
    expect(avisos(leido({ moneda: 'USD' }), quincho)).toContain('moneda_ajena');
    // Y en una que sí lleva dólares, no.
    expect(avisos(leido({ moneda: 'USD' }), casaPerez)).not.toContain('moneda_ajena');
  });

  it('sin moneda usa la principal de la obra, sin avisar', () => {
    const r = revisarComprobante(leido({ moneda: null }), casaPerez, rubros, hoy);
    expect(r.moneda).toBe('ARS');
    expect(r.avisos.map((a) => a.motivo)).not.toContain('moneda_ajena');
  });

  /*
    Una foto de una pared no es una compra. Si la IA devuelve todo vacío, no
    se propone nada: inventar un egreso de una foto cualquiera sería meter
    plata falsa en la obra.
  */
  it('una foto que no es un comprobante no propone nada guardable', () => {
    const r = revisarComprobante(
      { comercio: null, total: null, moneda: null, fecha: null, numero: null, rubro: null, renglones: [] },
      casaPerez, rubros, hoy,
    );
    expect(r.listoParaGuardar).toBe(false);
    expect(r.concepto).toBe('Compra');
    expect(r.renglones).toEqual([]);
  });
});

describe('el rubro y el concepto', () => {
  it('usa el comercio cuando lo hay', () => {
    expect(revisarComprobante(leido(), casaPerez, rubros, hoy).concepto)
      .toBe('Compra en Ferretería San Martín');
  });

  it('sin comercio no inventa uno', () => {
    expect(revisarComprobante(leido({ comercio: null }), casaPerez, rubros, hoy).concepto)
      .toBe('Compra');
    expect(revisarComprobante(leido({ comercio: '   ' }), casaPerez, rubros, hoy).concepto)
      .toBe('Compra');
  });

  it('sin rubro pide que elijan, pero deja guardar', () => {
    const r = revisarComprobante(leido({ rubro: null, comercio: 'Comercio' }), casaPerez, rubros, hoy);
    expect(r.avisos.map((a) => a.motivo)).toContain('sin_rubro');
    // El rubro falta, pero la plata ya salió: se guarda igual.
    expect(r.listoParaGuardar).toBe(true);
  });

  it('reconoce un rubro de la lista', () => {
    const r = revisarComprobante(leido({ rubro: 'Plomería' }), casaPerez, rubros, hoy);
    expect(r.rubro?.nombre).toBe('Plomería');
  });
});

describe('lo que se le pide a la IA', () => {
  it('le dice que el total es el final y no la suma', () => {
    const t = esquemaDeComprobante().properties.total.description;
    expect(t).toContain('IVA');
    expect(t).toContain('NO');
  });

  it('las instrucciones explican la factura A', () => {
    const i = instruccionesDeComprobante(rubros, casaPerez);
    expect(i).toContain('factura A');
    expect(i).toContain('TOTAL');
    expect(i).toContain('Nunca lo calcules sumando renglones');
  });

  it('avisa que acá el día va antes que el mes', () => {
    const i = instruccionesDeComprobante(rubros, casaPerez);
    expect(i).toContain('4 de marzo');
  });

  it('le pasa las monedas de la obra y los rubros', () => {
    expect(instruccionesDeComprobante(rubros, casaPerez)).toContain('ARS o USD');
    expect(instruccionesDeComprobante(rubros, quincho)).toContain('ARS');
    expect(instruccionesDeComprobante(rubros, casaPerez)).toContain(RUBROS_BASE[0]!.nombre);
  });

  it('le dice qué hacer si la foto no es un comprobante', () => {
    const i = instruccionesDeComprobante(rubros, casaPerez);
    expect(i).toContain('no sea un comprobante');
    expect(i).toContain('No inventes una compra');
  });
});
