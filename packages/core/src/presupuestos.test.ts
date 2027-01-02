import { describe, expect, it } from 'vitest';
import { aCentavos } from './monedas';
import {
  administraPresupuestos,
  costoDe,
  pagadoAntesDe,
  pagadoDe,
  porcentajeUsado,
  puedeImputar,
  resumir,
  rotuloDeVisibilidad,
  rotuloDelRenglon,
  saldoDe,
  validarPresupuestoNuevo,
  validarRenglon,
  vePresupuesto,
  type Presupuesto,
  type Renglon,
} from './presupuestos';

const UNA_MONEDA = { principal: 'ARS', secundaria: null };
const DOS_MONEDAS = { principal: 'ARS', secundaria: 'USD' };

const CREADOR = 'u-creador';
const SOCIO = 'u-socio';
const CLIENTE = 'u-cliente';

let n = 0;
const renglon = (r: Partial<Renglon> & Pick<Renglon, 'tipo' | 'monto'>): Renglon => ({
  id: `r${n++}`,
  motivo: 'lo que sea',
  fecha: '2027-01-02',
  ...r,
});

const presupuesto = (p: Partial<Presupuesto> = {}): Presupuesto => ({
  id: 'p1',
  nombre: 'Plomería',
  moneda: 'ARS',
  visibleParaTodos: false,
  renglones: [],
  imputado: 0,
  ...p,
});

// ──────────────────────────────────────────────────────────── quién ve

describe('quién ve un presupuesto', () => {
  const cerrado = { creadorDeLaObra: CREADOR, visibleParaTodos: false, accesos: [] };

  it('el creador de la obra lo ve siempre', () => {
    expect(vePresupuesto(cerrado, CREADOR, true)).toBe(true);
  });

  it('un administrador invitado NO lo ve', () => {
    // Es el punto del pedido: admin no alcanza, hay que tener acceso a ESE presupuesto.
    expect(vePresupuesto(cerrado, SOCIO, true)).toBe(false);
  });

  it('lo ve quien tiene acceso dado a mano', () => {
    const conAcceso = { ...cerrado, accesos: [SOCIO] };
    expect(vePresupuesto(conAcceso, SOCIO, true)).toBe(true);
    expect(vePresupuesto(conAcceso, CLIENTE, true)).toBe(false);
  });

  it('abierto a todos lo ve cualquiera de la obra', () => {
    const abierto = { ...cerrado, visibleParaTodos: true };
    expect(vePresupuesto(abierto, CLIENTE, true)).toBe(true);
  });

  it('"todos" son los de la obra, no cualquiera', () => {
    const abierto = { ...cerrado, visibleParaTodos: true };
    expect(vePresupuesto(abierto, 'u-de-afuera', false)).toBe(false);
  });

  it('ni el creador lo ve si lo sacaron de la obra', () => {
    expect(vePresupuesto(cerrado, CREADOR, false)).toBe(false);
  });

  it('solo el creador de la obra los administra', () => {
    expect(administraPresupuestos(CREADOR, CREADOR)).toBe(true);
    expect(administraPresupuestos(CREADOR, SOCIO)).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────── plata

describe('el costo y el saldo', () => {
  it('el costo es el original más los ajustes', () => {
    const renglones = [
      renglon({ tipo: 'original', monto: aCentavos(2_000_000, 'ARS') }),
      renglon({ tipo: 'ajuste', monto: aCentavos(300_000, 'ARS') }),
    ];
    expect(costoDe(renglones)).toBe(aCentavos(2_300_000, 'ARS'));
  });

  it('una quita baja el costo', () => {
    const renglones = [
      renglon({ tipo: 'original', monto: aCentavos(2_000_000, 'ARS') }),
      renglon({ tipo: 'ajuste', monto: aCentavos(-500_000, 'ARS') }),
    ];
    expect(costoDe(renglones)).toBe(aCentavos(1_500_000, 'ARS'));
  });

  it('lo pagado antes no toca el costo', () => {
    const renglones = [
      renglon({ tipo: 'original', monto: aCentavos(2_000_000, 'ARS') }),
      renglon({ tipo: 'pagado_antes', monto: aCentavos(500_000, 'ARS') }),
    ];
    expect(costoDe(renglones)).toBe(aCentavos(2_000_000, 'ARS'));
    expect(pagadoAntesDe(renglones)).toBe(aCentavos(500_000, 'ARS'));
  });

  it('un renglón anulado deja de contar', () => {
    const renglones = [
      renglon({ tipo: 'original', monto: aCentavos(2_000_000, 'ARS') }),
      renglon({ tipo: 'ajuste', monto: aCentavos(300_000, 'ARS'), anuladoEn: '2027-01-02' }),
    ];
    expect(costoDe(renglones)).toBe(aCentavos(2_000_000, 'ARS'));
  });

  it('el saldo resta lo pagado antes y lo imputado', () => {
    const p = presupuesto({
      renglones: [
        renglon({ tipo: 'original', monto: aCentavos(2_000_000, 'ARS') }),
        renglon({ tipo: 'pagado_antes', monto: aCentavos(500_000, 'ARS') }),
      ],
      imputado: aCentavos(700_000, 'ARS'),
    });
    expect(pagadoDe(p)).toBe(aCentavos(1_200_000, 'ARS'));
    expect(saldoDe(p)).toBe(aCentavos(800_000, 'ARS'));
  });

  it('el saldo puede quedar en negativo', () => {
    // En una obra se paga de más y después se negocia el adicional. Un número
    // que se niega a ser negativo esconde justo eso.
    const p = presupuesto({
      renglones: [renglon({ tipo: 'original', monto: aCentavos(1_000_000, 'ARS') })],
      imputado: aCentavos(1_250_000, 'ARS'),
    });
    expect(saldoDe(p)).toBe(aCentavos(-250_000, 'ARS'));
  });

  it('un adicional devuelve el saldo a positivo', () => {
    const p = presupuesto({
      renglones: [
        renglon({ tipo: 'original', monto: aCentavos(1_000_000, 'ARS') }),
        renglon({ tipo: 'ajuste', monto: aCentavos(400_000, 'ARS') }),
      ],
      imputado: aCentavos(1_250_000, 'ARS'),
    });
    expect(saldoDe(p)).toBe(aCentavos(150_000, 'ARS'));
  });

  it('el porcentaje pasa de 100 sin recortarse', () => {
    const p = presupuesto({
      renglones: [renglon({ tipo: 'original', monto: aCentavos(1_000_000, 'ARS') })],
      imputado: aCentavos(1_250_000, 'ARS'),
    });
    expect(porcentajeUsado(p)).toBe(125);
  });

  it('sin costo no hay porcentaje', () => {
    expect(porcentajeUsado(presupuesto())).toBeNull();
  });

  it('los centavos no derivan', () => {
    // 0.1 + 0.2 en JavaScript da 0.30000000000000004. En centavos enteros, no.
    const p = presupuesto({
      renglones: [
        renglon({ tipo: 'original', monto: aCentavos('0,10', 'ARS') }),
        renglon({ tipo: 'ajuste', monto: aCentavos('0,20', 'ARS') }),
      ],
    });
    expect(costoDe(p.renglones)).toBe(30);
  });
});

// ──────────────────────────────────────────────────────────── resumen

describe('el resumen de la tarjeta', () => {
  it('agrupa por moneda y no suma monedas distintas', () => {
    const ps = [
      presupuesto({
        id: 'a',
        moneda: 'ARS',
        renglones: [renglon({ tipo: 'original', monto: aCentavos(1_000_000, 'ARS') })],
      }),
      presupuesto({
        id: 'b',
        moneda: 'ARS',
        renglones: [renglon({ tipo: 'original', monto: aCentavos(500_000, 'ARS') })],
        imputado: aCentavos(200_000, 'ARS'),
      }),
      presupuesto({
        id: 'c',
        moneda: 'USD',
        renglones: [renglon({ tipo: 'original', monto: aCentavos(10_000, 'USD') })],
      }),
    ];
    expect(resumir(ps)).toEqual([
      { moneda: 'ARS', cuantos: 2, costo: aCentavos(1_500_000, 'ARS'), saldo: aCentavos(1_300_000, 'ARS') },
      { moneda: 'USD', cuantos: 1, costo: aCentavos(10_000, 'USD'), saldo: aCentavos(10_000, 'USD') },
    ]);
  });

  it('sin presupuestos no hay renglones', () => {
    expect(resumir([])).toEqual([]);
  });
});

// ─────────────────────────────────────────────────────────────── cargar

describe('cargar un presupuesto', () => {
  const base = { nombre: 'Plomería', moneda: 'ARS', costo: 200_000_00, saldo: 200_000_00 };

  it('el caso normal', () => {
    expect(validarPresupuestoNuevo(base, UNA_MONEDA).ok).toBe(true);
  });

  it('con algo ya pagado', () => {
    expect(validarPresupuestoNuevo({ ...base, saldo: 150_000_00 }, UNA_MONEDA).ok).toBe(true);
  });

  it('sin nombre no va', () => {
    const r = validarPresupuestoNuevo({ ...base, nombre: '   ' }, UNA_MONEDA);
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.motivo).toBe('sin_nombre');
  });

  it('el nombre tiene tope', () => {
    const r = validarPresupuestoNuevo({ ...base, nombre: 'x'.repeat(121) }, UNA_MONEDA);
    expect(r.ok === false && r.motivo).toBe('nombre_muy_largo');
  });

  it('una moneda que la obra no lleva se rechaza con palabras', () => {
    const r = validarPresupuestoNuevo({ ...base, moneda: 'USD' }, UNA_MONEDA);
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.mensaje).toContain('ARS');
  });

  it('la segunda moneda de la obra sí vale', () => {
    expect(validarPresupuestoNuevo({ ...base, moneda: 'USD' }, DOS_MONEDAS).ok).toBe(true);
  });

  it('costo cero no es un presupuesto', () => {
    const r = validarPresupuestoNuevo({ ...base, costo: 0, saldo: 0 }, UNA_MONEDA);
    expect(r.ok === false && r.motivo).toBe('costo_cero');
  });

  it('no puede quedar más de lo que cuesta', () => {
    const r = validarPresupuestoNuevo({ ...base, saldo: 300_000_00 }, UNA_MONEDA);
    expect(r.ok === false && r.motivo).toBe('saldo_mayor_al_costo');
  });

  it('los montos van en centavos enteros', () => {
    const r = validarPresupuestoNuevo({ ...base, costo: 1234.5 }, UNA_MONEDA);
    expect(r.ok === false && r.motivo).toBe('monto_no_entero');
  });
});

// ────────────────────────────────────────────────────────────── renglón

describe('cargar un renglón', () => {
  it('un adicional', () => {
    expect(validarRenglon({ tipo: 'ajuste', monto: 300_000_00, motivo: 'Cambio de grifería' }).ok).toBe(true);
  });

  it('una quita', () => {
    expect(validarRenglon({ tipo: 'ajuste', monto: -300_000_00, motivo: 'Se sacó el toilette' }).ok).toBe(true);
  });

  it('un original en negativo no existe', () => {
    const r = validarRenglon({ tipo: 'original', monto: -100, motivo: 'x' });
    expect(r.ok === false && r.motivo).toBe('signo_al_reves');
  });

  it('sin motivo no va: queda escrito en el presupuesto', () => {
    const r = validarRenglon({ tipo: 'ajuste', monto: 100, motivo: '' });
    expect(r.ok === false && r.motivo).toBe('sin_motivo');
  });

  it('cero no dice nada', () => {
    const r = validarRenglon({ tipo: 'ajuste', monto: 0, motivo: 'x' });
    expect(r.ok === false && r.motivo).toBe('monto_cero');
  });

  it('el motivo tiene tope', () => {
    const r = validarRenglon({ tipo: 'ajuste', monto: 100, motivo: 'x'.repeat(301) });
    expect(r.ok === false && r.motivo).toBe('motivo_muy_largo');
  });
});

// ─────────────────────────────────────────────────────────── imputar

describe('descontar un egreso', () => {
  it('misma moneda, se descuenta', () => {
    expect(puedeImputar(presupuesto(), 'ARS').ok).toBe(true);
  });

  it('otra moneda, no', () => {
    const r = puedeImputar(presupuesto(), 'USD');
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.mensaje).toContain('Plomería');
  });

  it('pasarse del saldo no es un error', () => {
    // Se descuenta igual y el presupuesto queda en negativo: esa es la señal
    // de que hace falta un adicional.
    const p = presupuesto({
      renglones: [renglon({ tipo: 'original', monto: aCentavos(100, 'ARS') })],
    });
    expect(puedeImputar(p, 'ARS').ok).toBe(true);
  });
});

// ───────────────────────────────────────────────────────────── rótulos

describe('cómo se lee en la pantalla', () => {
  it('el signo del ajuste decide la palabra', () => {
    expect(rotuloDelRenglon({ tipo: 'ajuste', monto: 100 })).toBe('Adicional');
    expect(rotuloDelRenglon({ tipo: 'ajuste', monto: -100 })).toBe('Quita');
    expect(rotuloDelRenglon({ tipo: 'original', monto: 100 })).toBe('Presupuesto original');
  });

  it('quién lo ve, en palabras', () => {
    expect(rotuloDeVisibilidad({ visibleParaTodos: true, accesos: [] })).toBe(
      'Lo ven todos los de la obra',
    );
    expect(rotuloDeVisibilidad({ visibleParaTodos: false, accesos: [] })).toBe('Solo vos');
    expect(rotuloDeVisibilidad({ visibleParaTodos: false, accesos: [SOCIO] })).toBe(
      'Vos y una persona más',
    );
    expect(rotuloDeVisibilidad({ visibleParaTodos: false, accesos: [SOCIO, CLIENTE] })).toBe(
      'Vos y 2 personas más',
    );
  });
});
