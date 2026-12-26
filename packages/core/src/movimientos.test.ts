import { describe, it, expect } from 'vitest';
import {
  anular,
  estaAnulado,
  porcentajeEjecutado,
  saldos,
  totales,
  CONCEPTO_MAXIMO,
  validarMovimiento,
  type Movimiento,
} from './movimientos';
import {
  aCentavos,
  deCentavos,
  montoSugerido,
  type MonedasDeObra,
} from './monedas';

const casaPerez: MonedasDeObra = { principal: 'ARS', secundaria: 'USD', pais: 'AR' };
const quincho: MonedasDeObra = { principal: 'ARS', secundaria: null, pais: 'AR' };

const ars = (n: number) => aCentavos(n, 'ARS');
const usd = (n: number) => aCentavos(n, 'USD');

const mov = (m: Partial<Movimiento> & Pick<Movimiento, 'tipo' | 'patas'>): Movimiento => ({
  id: crypto.randomUUID(),
  fecha: '2026-12-01',
  concepto: 'algo',
  ...m,
});

/*
  Los movimientos de la Casa Pérez, los mismos que están escritos en
  docs/FLUJO-DE-UNA-OBRA.md. Si alguien cambia el documento y no el código, o
  al revés, estos tests se caen.
*/
const libroCasaPerez: Movimiento[] = [
  mov({ tipo: 'presupuesto', fecha: '2026-12-01', concepto: 'Presupuesto inicial', patas: [{ moneda: 'ARS', monto: ars(18_000_000) }] }),
  mov({ tipo: 'presupuesto', fecha: '2026-12-01', concepto: 'Presupuesto inicial', patas: [{ moneda: 'USD', monto: usd(12_000) }] }),
  mov({ tipo: 'egreso', fecha: '2026-12-05', concepto: 'Anticipo albañilería', patas: [{ moneda: 'ARS', monto: -ars(2_400_000) }] }),
  mov({ tipo: 'egreso', fecha: '2026-12-12', concepto: 'Cerámicos', patas: [{ moneda: 'ARS', monto: -ars(1_150_000) }] }),
  mov({
    tipo: 'cambio',
    fecha: '2026-12-16',
    concepto: 'Venta de dólares',
    cotizacion: 1245,
    patas: [
      { moneda: 'USD', monto: -usd(2_000) },
      { moneda: 'ARS', monto: ars(2_490_000) },
    ],
  }),
  mov({ tipo: 'egreso', fecha: '2026-12-17', concepto: 'Honorarios', patas: [{ moneda: 'ARS', monto: -ars(900_000) }] }),
  mov({ tipo: 'ingreso', fecha: '2026-12-18', concepto: 'Aporte del cliente', patas: [{ moneda: 'ARS', monto: ars(3_000_000) }] }),
  mov({ tipo: 'egreso', fecha: '2026-12-19', concepto: 'Arena y cemento', patas: [{ moneda: 'ARS', monto: -ars(385_400) }] }),
];

describe('la Casa Pérez cierra', () => {
  it('deja los saldos que dice el flujo', () => {
    const s = saldos(libroCasaPerez, casaPerez);
    expect(deCentavos(s.ARS!, 'ARS')).toBe(18_654_600);
    expect(deCentavos(s.USD!, 'USD')).toBe(10_000);
  });

  it('entró y salió lo que dice el flujo', () => {
    const t = totales(libroCasaPerez, casaPerez);
    expect(deCentavos(t.ARS!.entro, 'ARS')).toBe(23_490_000);
    expect(deCentavos(t.ARS!.salio, 'ARS')).toBe(4_835_400);
    expect(deCentavos(t.USD!.entro, 'USD')).toBe(12_000);
    expect(deCentavos(t.USD!.salio, 'USD')).toBe(2_000);
  });

  it('va 21% ejecutada en pesos', () => {
    expect(porcentajeEjecutado(libroCasaPerez, casaPerez, 'ARS')).toBe(21);
  });

  it('todos sus movimientos son válidos', () => {
    for (const m of libroCasaPerez) {
      expect(validarMovimiento(m, casaPerez), m.concepto).toEqual({ ok: true });
    }
  });
});

describe('los montos no derivan', () => {
  /*
    El motivo de que los montos sean enteros. Con `number` y decimales esto
    da 1.0000000000000007 y un libro de plata que deriva no sirve.
  */
  it('cien centavos sumados de a uno dan un peso exacto', () => {
    const cien = Array.from({ length: 100 }, () =>
      mov({ tipo: 'ingreso', concepto: 'un centavo', patas: [{ moneda: 'ARS', monto: 1 }] }),
    );
    expect(saldos(cien, quincho).ARS).toBe(100);
    expect(deCentavos(saldos(cien, quincho).ARS!, 'ARS')).toBe(1);
  });

  it('suma y resta de montos grandes cierra en cero', () => {
    const ida = mov({ tipo: 'ingreso', concepto: 'entra', patas: [{ moneda: 'ARS', monto: ars(18_654_600.37) }] });
    const vuelta = mov({ tipo: 'egreso', concepto: 'sale', patas: [{ moneda: 'ARS', monto: -ars(18_654_600.37) }] });
    expect(saldos([ida, vuelta], quincho).ARS).toBe(0);
  });

  it('lee los montos como se escriben acá', () => {
    expect(aCentavos('1.234,56', 'ARS')).toBe(123456);
    expect(aCentavos('1234,56', 'ARS')).toBe(123456);
    expect(aCentavos(1234.56, 'ARS')).toBe(123456);
    expect(aCentavos('18.000.000', 'ARS')).toBe(1_800_000_000);
  });

  it('una moneda sin decimales no los lleva', () => {
    expect(aCentavos(1500, 'CLP')).toBe(1500);
    expect(deCentavos(1500, 'CLP')).toBe(1500);
  });

  it('rechaza lo que no es un monto', () => {
    expect(() => aCentavos('dos mil', 'ARS')).toThrow();
  });
});

describe('la cotización sugiere, no decide', () => {
  it('US$2.000 a 1.245 sugiere $2.490.000', () => {
    const sugerido = montoSugerido(-usd(2_000), 1245, 'USD', 'ARS');
    expect(deCentavos(sugerido, 'ARS')).toBe(2_490_000);
  });

  /*
    La pata en pesos NO se deriva de la de dólares. Si el cambista dio otra
    cosa, se guarda lo que de verdad entró, y el movimiento sigue siendo
    válido: lo que el libro registra es la plata, no la aritmética.
  */
  it('acepta un cambio donde el cambista dio menos de lo sugerido', () => {
    const real = mov({
      tipo: 'cambio',
      concepto: 'Venta de dólares',
      cotizacion: 1245,
      patas: [
        { moneda: 'USD', monto: -usd(2_000) },
        { moneda: 'ARS', monto: ars(2_480_000) },
      ],
    });
    expect(validarMovimiento(real, casaPerez)).toEqual({ ok: true });
    expect(deCentavos(saldos([real], casaPerez).ARS!, 'ARS')).toBe(2_480_000);
  });
});

describe('la forma de un movimiento', () => {
  const malo = (m: Partial<Movimiento> & Pick<Movimiento, 'tipo' | 'patas'>, motivo: string) => {
    const r = validarMovimiento(mov(m), casaPerez);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motivo).toBe(motivo);
  };

  it('un egreso en positivo es un error de signo', () => {
    malo({ tipo: 'egreso', patas: [{ moneda: 'ARS', monto: ars(1000) }] }, 'signo_al_reves');
  });

  it('un ingreso en negativo también', () => {
    malo({ tipo: 'ingreso', patas: [{ moneda: 'ARS', monto: -ars(1000) }] }, 'signo_al_reves');
  });

  it('un cambio necesita dos patas', () => {
    malo({ tipo: 'cambio', cotizacion: 1245, patas: [{ moneda: 'USD', monto: -usd(2000) }] }, 'cambio_mal_formado');
  });

  it('un cambio necesita una pata de cada signo', () => {
    malo(
      {
        tipo: 'cambio',
        cotizacion: 1245,
        patas: [
          { moneda: 'USD', monto: -usd(2000) },
          { moneda: 'ARS', monto: -ars(2_490_000) },
        ],
      },
      'cambio_mal_formado',
    );
  });

  it('un cambio sin cotización no entra', () => {
    malo(
      {
        tipo: 'cambio',
        patas: [
          { moneda: 'USD', monto: -usd(2000) },
          { moneda: 'ARS', monto: ars(2_490_000) },
        ],
      },
      'sin_cotizacion',
    );
  });

  it('un egreso con cotización tampoco', () => {
    malo({ tipo: 'egreso', cotizacion: 1245, patas: [{ moneda: 'ARS', monto: -ars(1000) }] }, 'cotizacion_de_mas');
  });

  it('un egreso con dos patas tampoco', () => {
    malo(
      {
        tipo: 'egreso',
        patas: [
          { moneda: 'ARS', monto: -ars(1000) },
          { moneda: 'USD', monto: -usd(10) },
        ],
      },
      'patas_de_mas',
    );
  });

  it('cero no es un movimiento', () => {
    malo({ tipo: 'ingreso', patas: [{ moneda: 'ARS', monto: 0 }] }, 'monto_cero');
  });

  it('un monto con decimales de centavo no entra', () => {
    malo({ tipo: 'ingreso', patas: [{ moneda: 'ARS', monto: 100.5 }] }, 'monto_no_entero');
  });

  it('sin concepto no entra', () => {
    const r = validarMovimiento(
      mov({ tipo: 'egreso', concepto: '   ', patas: [{ moneda: 'ARS', monto: -ars(1000) }] }),
      casaPerez,
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motivo).toBe('sin_concepto');
  });

  /*
    El tope del concepto lo impone también la base (migración 011). Está en el
    validador para que el rechazo llegue como una frase y no como un error de
    Postgres.
  */
  it('un concepto de 300 caracteres entra', () => {
    const r = validarMovimiento(
      mov({
        tipo: 'egreso',
        concepto: 'a'.repeat(CONCEPTO_MAXIMO),
        patas: [{ moneda: 'ARS', monto: -ars(1000) }],
      }),
      casaPerez,
    );
    expect(r.ok).toBe(true);
  });

  it('uno de 301 no, y lo dice con el número', () => {
    const r = validarMovimiento(
      mov({
        tipo: 'egreso',
        concepto: 'a'.repeat(CONCEPTO_MAXIMO + 1),
        patas: [{ moneda: 'ARS', monto: -ars(1000) }],
      }),
      casaPerez,
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motivo).toBe('concepto_muy_largo');
    expect(r.mensaje).toContain(String(CONCEPTO_MAXIMO + 1));
  });

  it('una moneda que la obra no lleva no entra', () => {
    malo({ tipo: 'egreso', patas: [{ moneda: 'EUR', monto: -aCentavos(100, 'EUR') }] }, 'moneda_ajena_a_la_obra');
  });

  it('la misma moneda dos veces en un movimiento no entra', () => {
    malo(
      {
        tipo: 'cambio',
        cotizacion: 1245,
        patas: [
          { moneda: 'ARS', monto: -ars(1000) },
          { moneda: 'ARS', monto: ars(1000) },
        ],
      },
      'moneda_repetida',
    );
  });
});

describe('una obra de una sola moneda', () => {
  it('no acepta cambios', () => {
    const r = validarMovimiento(
      mov({
        tipo: 'cambio',
        cotizacion: 1245,
        patas: [
          { moneda: 'USD', monto: -usd(2000) },
          { moneda: 'ARS', monto: ars(2_490_000) },
        ],
      }),
      quincho,
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motivo).toBe('obra_de_una_moneda');
  });

  it('solo informa el saldo de su moneda', () => {
    const s = saldos(libroCasaPerez.slice(0, 1), quincho);
    expect(Object.keys(s)).toEqual(['ARS']);
  });
});

describe('anular, no borrar', () => {
  const original = mov({ tipo: 'egreso', concepto: 'Cargado dos veces', patas: [{ moneda: 'ARS', monto: -ars(1000) }] });

  it('devuelve una copia y no toca la original', () => {
    const r = anular(original, 'u1', 'Lo cargué dos veces', '2026-12-20T10:00:00Z');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(estaAnulado(r.movimiento)).toBe(true);
    expect(r.movimiento.motivoAnulado).toBe('Lo cargué dos veces');
    expect(estaAnulado(original)).toBe(false);
  });

  it('un anulado no cuenta en el saldo', () => {
    const r = anular(original, 'u1', 'Lo cargué dos veces');
    if (!r.ok) throw new Error('no anuló');
    expect(saldos([r.movimiento], quincho).ARS).toBe(0);
    expect(totales([r.movimiento], quincho).ARS!.salio).toBe(0);
  });

  it('no se anula dos veces', () => {
    const r = anular(original, 'u1', 'Lo cargué dos veces');
    if (!r.ok) throw new Error('no anuló');
    const otra = anular(r.movimiento, 'u2', 'De nuevo');
    expect(otra.ok).toBe(false);
    if (otra.ok) return;
    expect(otra.motivo).toBe('ya_anulado');
  });

  it('pide motivo', () => {
    const r = anular(original, 'u1', '   ');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motivo).toBe('sin_motivo');
  });
});

describe('el presupuesto puede quedar en negativo', () => {
  /*
    El Quincho Ferreyra de las pantallas: −$1.440.000 y 112% ejecutado. En una
    obra se paga igual y después entra la plata.
  */
  const quinchoFerreyra: Movimiento[] = [
    mov({ tipo: 'presupuesto', concepto: 'Presupuesto inicial', patas: [{ moneda: 'ARS', monto: ars(12_000_000) }] }),
    mov({ tipo: 'egreso', concepto: 'Materiales', patas: [{ moneda: 'ARS', monto: -ars(8_000_000) }] }),
    mov({ tipo: 'egreso', concepto: 'Mano de obra', patas: [{ moneda: 'ARS', monto: -ars(5_440_000) }] }),
  ];

  it('da el saldo en negativo sin recortarlo', () => {
    expect(deCentavos(saldos(quinchoFerreyra, quincho).ARS!, 'ARS')).toBe(-1_440_000);
  });

  it('pasa de 100% sin recortarlo', () => {
    expect(porcentajeEjecutado(quinchoFerreyra, quincho, 'ARS')).toBe(112);
  });

  it('sin nada que haya entrado, no hay porcentaje que calcular', () => {
    expect(porcentajeEjecutado([], quincho, 'ARS')).toBe(null);
  });

  /*
    Cada moneda se pasa de cero por su cuenta. Que sobren dólares NO compensa
    que falten pesos: son dos plata distintas hasta que alguien las cambie.
  */
  it('una moneda en negativo no se compensa con la otra', () => {
    const mezcla: Movimiento[] = [
      mov({ tipo: 'presupuesto', concepto: 'inicial', patas: [{ moneda: 'USD', monto: usd(50_000) }] }),
      mov({ tipo: 'presupuesto', concepto: 'inicial', patas: [{ moneda: 'ARS', monto: ars(1_000_000) }] }),
      mov({ tipo: 'egreso', concepto: 'pago', patas: [{ moneda: 'ARS', monto: -ars(3_000_000) }] }),
    ];
    const s = saldos(mezcla, casaPerez);
    expect(deCentavos(s.ARS!, 'ARS')).toBe(-2_000_000);
    expect(deCentavos(s.USD!, 'USD')).toBe(50_000);
    expect(porcentajeEjecutado(mezcla, casaPerez, 'ARS')).toBe(300);
    expect(porcentajeEjecutado(mezcla, casaPerez, 'USD')).toBe(0);
  });
});
