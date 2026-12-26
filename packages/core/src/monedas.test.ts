import { describe, it, expect } from 'vitest';
import {
  DECIMALES_MAXIMOS,
  deCentavos,
  diaEn,
  MONEDAS,
  aCentavos,
  decimalesDe,
  montoEscribible,
  admiteCambioDeMoneda,
  configuracionValida,
  formatear,
  localeDeLaObra,
  monedaSugerida,
  monedasDeLaObra,
  patasValidas,
  puedeCambiarMonedaPrincipal,
  puedeQuitarMonedaSecundaria,
  puedeRegistrarCambio,
  type MonedasDeObra,
  aDecimalSQL,
  PAISES,
  formatearFecha,
} from './monedas';

const casaPerez: MonedasDeObra = { principal: 'ARS', secundaria: 'USD', pais: 'AR' };
const quincho: MonedasDeObra = { principal: 'ARS', secundaria: null, pais: 'AR' };

describe('qué moneda se propone', () => {
  it('sale del país de la obra', () => {
    expect(monedaSugerida('AR')).toBe('ARS');
    expect(monedaSugerida('UY')).toBe('UYU');
    expect(monedaSugerida('ES')).toBe('EUR');
  });

  /*
    Un arquitecto español que dirige una obra en Rosario tiene que ver pesos
    argentinos propuestos. El país de la obra gana siempre.
  */
  it('el país de la obra le gana al del teléfono', () => {
    expect(monedaSugerida('AR', 'ES')).toBe('ARS');
    expect(monedaSugerida('ES', 'AR')).toBe('EUR');
  });

  it('sin país de obra todavía, usa el del teléfono', () => {
    expect(monedaSugerida(null, 'CL')).toBe('CLP');
  });

  it('sin nada, propone pesos argentinos', () => {
    expect(monedaSugerida()).toBe('ARS');
  });

  it('un país que no conocemos cae en dólares', () => {
    expect(monedaSugerida('JP')).toBe('USD');
  });
});

describe('cómo se escriben los números', () => {
  it('una obra argentina se lee a la argentina', () => {
    expect(formatear(18654600, 'ARS', casaPerez)).toBe('$18.654.600');
  });

  it('los dólares de una obra argentina llevan US$', () => {
    expect(formatear(10000, 'USD', casaPerez)).toBe('US$10.000');
  });

  it('los negativos van con el signo adelante', () => {
    expect(formatear(-1440000, 'ARS', casaPerez)).toContain('1.440.000');
    expect(formatear(-1440000, 'ARS', casaPerez)).toMatch(/^-/);
  });

  /*
    El punto de que el locale salga de la obra y no del que mira: los mismos
    pesos argentinos, leídos desde una obra en Estados Unidos, se escribirían
    distinto. No queremos eso, queremos que la obra mande.
  */
  it('el formato lo decide la obra, no quien mira', () => {
    const obraEnUsa: MonedasDeObra = { principal: 'USD', secundaria: null, pais: 'US' };
    expect(formatear(1234567, 'USD', obraEnUsa)).toBe('$1,234,567');
    expect(formatear(1234567, 'USD', casaPerez)).toBe('US$1.234.567');
  });

  /*
    La pantalla nunca puede decir un número distinto del que está guardado.
    Antes, 1500,50 salía como "$1.501": el formulario deja escribir centavos,
    así que redondear en pantalla era mostrar una plata que no era la del
    libro.
  */
  it('muestra los centavos cuando los hay', () => {
    expect(formatear(1500.5, 'ARS', casaPerez)).toBe('$1.500,50');
    expect(formatear(1234.56, 'ARS', casaPerez)).toBe('$1.234,56');
  });

  it('un monto redondo sale sin coma, que es lo normal en una obra', () => {
    expect(formatear(25050700, 'ARS', casaPerez)).toBe('$25.050.700');
    expect(formatear(0, 'ARS', casaPerez)).toBe('$0');
  });

  it('con conDecimales salen aunque sean ceros', () => {
    expect(formatear(1500, 'ARS', casaPerez, { conDecimales: true })).toBe('$1.500,00');
  });

  it('un negativo con centavos también los muestra', () => {
    expect(formatear(-1234.56, 'ARS', casaPerez)).toBe('-$1.234,56');
  });

  it('una moneda sin decimales no los inventa', () => {
    const obraChilena: MonedasDeObra = { principal: 'CLP', secundaria: null, pais: 'CL' };
    expect(formatear(1500, 'CLP', obraChilena, { conDecimales: true })).not.toContain(',00');
  });

  it('el locale sale del país', () => {
    expect(localeDeLaObra('AR')).toBe('es-AR');
    expect(localeDeLaObra('BR')).toBe('pt-BR');
    expect(localeDeLaObra(null)).toBe('es-AR');
  });
});

describe('configurar las monedas', () => {
  it('con una sola moneda alcanza', () => {
    expect(configuracionValida('ARS', null).ok).toBe(true);
  });

  it('la secundaria no puede ser la misma', () => {
    const r = configuracionValida('ARS', 'ARS');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.mensaje).toContain('distinta');
  });

  it('rechaza una moneda que no conocemos', () => {
    expect(configuracionValida('XYZ', null).ok).toBe(false);
    expect(configuracionValida('ARS', 'XYZ').ok).toBe(false);
  });

  it('cualquier par de monedas conocidas vale', () => {
    expect(configuracionValida('EUR', 'USD').ok).toBe(true);
    expect(configuracionValida('BRL', 'ARS').ok).toBe(true);
  });
});

describe('obra de una sola moneda', () => {
  it('no ofrece cambios de moneda', () => {
    expect(admiteCambioDeMoneda(quincho)).toBe(false);
    expect(admiteCambioDeMoneda(casaPerez)).toBe(true);
  });

  it('rechaza registrar un cambio y explica cómo habilitarlo', () => {
    const r = puedeRegistrarCambio(quincho);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.mensaje).toContain('una sola moneda');
  });

  it('lista una sola moneda', () => {
    expect(monedasDeLaObra(quincho)).toEqual(['ARS']);
    expect(monedasDeLaObra(casaPerez)).toEqual(['ARS', 'USD']);
  });
});

describe('las patas de un movimiento', () => {
  it('acepta las monedas de la obra', () => {
    expect(patasValidas([{ moneda: 'ARS', monto: -385400 }], casaPerez).ok).toBe(true);
    expect(
      patasValidas(
        [{ moneda: 'USD', monto: -2000 }, { moneda: 'ARS', monto: 2490000 }],
        casaPerez,
      ).ok,
    ).toBe(true);
  });

  it('rechaza una moneda ajena y dice cuáles lleva la obra', () => {
    const r = patasValidas([{ moneda: 'EUR', monto: 100 }], casaPerez);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.mensaje).toContain('EUR');
    expect(r.mensaje).toContain('ARS y USD');
  });

  it('en una obra de una moneda, la segunda no entra', () => {
    expect(patasValidas([{ moneda: 'USD', monto: 100 }], quincho).ok).toBe(false);
  });
});

describe('cambiar las monedas después', () => {
  it('se puede mientras no haya movimientos', () => {
    expect(puedeCambiarMonedaPrincipal(false).ok).toBe(true);
  });

  it('con movimientos cargados, no', () => {
    const r = puedeCambiarMonedaPrincipal(true);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.mensaje).toContain('reinterpretaría');
  });

  it('la secundaria se saca si nadie la usó', () => {
    expect(puedeQuitarMonedaSecundaria(false).ok).toBe(true);
    expect(puedeQuitarMonedaSecundaria(true).ok).toBe(false);
  });
});

describe('nunca más de dos decimales', () => {
  it('cuenta los decimales como se escriben acá', () => {
    expect(decimalesDe('1.234,56')).toBe(2);
    expect(decimalesDe('1234,5')).toBe(1);
    expect(decimalesDe('18.000.000')).toBe(0);
    expect(decimalesDe(1234.56)).toBe(2);
    expect(decimalesDe(1234)).toBe(0);
  });

  it('acepta hasta dos', () => {
    expect(montoEscribible('1.234,56', 'ARS').ok).toBe(true);
    expect(montoEscribible(1234.5, 'ARS').ok).toBe(true);
    expect(montoEscribible(1234, 'ARS').ok).toBe(true);
  });

  it('rechaza tres y le dice cuántos puede poner', () => {
    const r = montoEscribible('1234,567', 'ARS');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motivo).toBe('demasiados_decimales');
    expect(r.mensaje).toContain('2');
  });

  it('una moneda sin decimales no acepta ninguno', () => {
    const r = montoEscribible('1500,50', 'CLP');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.mensaje).toContain('no lleva decimales');
  });

  /*
    aCentavos redondea en vez de fallar: lo necesita el camino de la IA, donde
    el número sale de un audio y nadie lo escribió. El aviso al usuario lo da
    montoEscribible, que el formulario llama antes.
  */
  it('aCentavos redondea, para lo que viene de un audio', () => {
    expect(aCentavos(1234.567, 'ARS')).toBe(123457);
    expect(aCentavos(1234.564, 'ARS')).toBe(123456);
  });

  it('ninguna moneda de la tabla lleva más de dos', () => {
    for (const m of Object.values(MONEDAS)) {
      expect(m.decimales, m.codigo).toBeLessThanOrEqual(DECIMALES_MAXIMOS);
    }
  });
});

describe('al escribirlo para la base', () => {
  it('arma el decimal con dos lugares', () => {
    expect(aDecimalSQL(1800000000, 'ARS')).toBe('18000000.00');
    expect(aDecimalSQL(123, 'ARS')).toBe('1.23');
    expect(aDecimalSQL(5, 'ARS')).toBe('0.05');
  });

  it('respeta el signo', () => {
    expect(aDecimalSQL(-38540000, 'ARS')).toBe('-385400.00');
    expect(aDecimalSQL(-5, 'ARS')).toBe('-0.05');
  });

  it('el cero es cero', () => {
    expect(aDecimalSQL(0, 'ARS')).toBe('0.00');
  });

  /* El peso chileno y el guaraní no llevan decimales. */
  it('una moneda sin decimales no inventa un punto', () => {
    expect(aDecimalSQL(1500000, 'CLP')).toBe('1500000');
    expect(aDecimalSQL(-200, 'PYG')).toBe('-200');
  });

  /*
    Lo que esto existe para evitar: 0.1 + 0.2 da 0.30000000000000004 en
    JavaScript, y un libro de plata que deriva de eso no cierra nunca.
  */
  it('no pasa por punto flotante', () => {
    expect(aDecimalSQL(aCentavos('0,10', 'ARS') + aCentavos('0,20', 'ARS'), 'ARS'))
      .toBe('0.30');
  });

  /* El entero seguro de JS son noventa billones de pesos. Avisa antes de mentir. */
  it('rechaza lo que ya no es entero seguro', () => {
    expect(() => aDecimalSQL(Number.MAX_SAFE_INTEGER + 2, 'ARS')).toThrow();
    expect(() => aDecimalSQL(1.5, 'ARS')).toThrow();
  });

  it('vuelve de un monto escrito como lo escribe la gente', () => {
    expect(aDecimalSQL(aCentavos('18.000.000', 'ARS'), 'ARS')).toBe('18000000.00');
    expect(aDecimalSQL(aCentavos('1.234,56', 'ARS'), 'ARS')).toBe('1234.56');
  });
});

describe('la lista de países', () => {
  /*
    Si un país aparece en la pantalla pero no tiene moneda configurada, la obra
    se crea con la moneda equivocada y nadie se entera hasta que alguien mira
    un saldo. Esto lo cruza contra lo que de verdad hay.
  */
  it('todos los que se ofrecen tienen moneda conocida', () => {
    for (const p of PAISES) {
      const moneda = monedaSugerida(p.codigo);
      expect(MONEDAS[moneda], `${p.nombre} sugiere ${moneda}`).toBeDefined();
    }
  });

  it('todos tienen cómo escribir los números', () => {
    for (const p of PAISES) {
      // Sin locale propio cae en es-AR, y los números de Brasil se verían mal.
      expect(localeDeLaObra(p.codigo), p.nombre).not.toBe(
        p.codigo === 'AR' ? '' : 'es-AR',
      );
    }
  });

  it('Argentina está y es la primera', () => {
    expect(PAISES[0]?.codigo).toBe('AR');
  });

  it('no hay códigos repetidos', () => {
    expect(new Set(PAISES.map((p) => p.codigo)).size).toBe(PAISES.length);
  });
});

describe('las fechas', () => {
  const hoy = new Date(2026, 11, 23); // 23 de diciembre de 2026

  it('se leen como las lee alguien de acá', () => {
    expect(formatearFecha('2026-12-23', hoy)).toBe('23/12');
  });

  /*
    Sin `hoy` la fecha sale entera. Es el camino seguro: no lee el reloj, así
    que es pura, se puede prerenderizar y el test no se rompe el 1 de enero.
  */
  it('sin referencia de hoy sale entera, y no mira el reloj', () => {
    expect(formatearFecha('2026-12-23')).toBe('23/12/2026');
    expect(formatearFecha('2025-03-04')).toBe('04/03/2025');
  });

  it('da lo mismo la llamen cuando la llamen', () => {
    // Si leyera el reloj, estas dos podrían diferir según el día.
    expect(formatearFecha('2026-12-23')).toBe(formatearFecha('2026-12-23'));
  });

  it('muestra el año solo cuando no es este', () => {
    expect(formatearFecha('2025-03-04', hoy)).toBe('04/03/2025');
    expect(formatearFecha('2027-01-10', hoy)).toBe('10/01/2027');
  });

  /*
    Lo que esto evita: `new Date('2026-12-23')` es medianoche UTC, y en
    Argentina —tres horas atrás— eso es el 22 a las nueve de la noche. El
    gasto de hoy aparecería como de ayer, y nadie entendería por qué.
  */
  it('no corre un día para atrás', () => {
    expect(formatearFecha('2026-01-01', hoy)).toBe('01/01');
    expect(formatearFecha('2026-03-01', hoy)).toBe('01/03');
    // Y el primero de enero tampoco se va al año anterior.
    expect(formatearFecha('2026-01-01', hoy)).not.toContain('2025');
  });

  it('aguanta una fecha con hora pegada', () => {
    expect(formatearFecha('2026-12-23T15:04:05Z', hoy)).toBe('23/12');
  });

  it('lo que no es una fecha vuelve como vino, sin romper la pantalla', () => {
    expect(formatearFecha('')).toBe('');
    expect(formatearFecha('cuando sea')).toBe('cuando sea');
  });
});

describe('qué día es, para quien está en la obra', () => {
  /*
    EL CASO QUE JUSTIFICA LA FUNCIÓN.

    Una tarea dada por hecha a las 21:30 en Argentina es 00:30 UTC del día
    siguiente. Con toISOString() la pantalla decía 24/12 y la tarea se había
    terminado el 23. En una obra se discute "esto lo terminamos el martes": el
    registro tiene que decir martes.
  */
  it('las nueve y media de la noche en Argentina siguen siendo hoy', () => {
    // 23/12/2026 21:30 en Argentina = 24/12/2026 00:30 UTC.
    const momento = new Date('2026-12-24T00:30:00Z');
    expect(momento.toISOString().slice(0, 10)).toBe('2026-12-24');
    expect(diaEn(momento, 'AR')).toBe('2026-12-23');
  });

  it('la medianoche justa ya es el día nuevo', () => {
    // 24/12/2026 00:00 en Argentina = 03:00 UTC.
    expect(diaEn(new Date('2026-12-24T03:00:00Z'), 'AR')).toBe('2026-12-24');
    // Un minuto antes todavía es el 23.
    expect(diaEn(new Date('2026-12-24T02:59:00Z'), 'AR')).toBe('2026-12-23');
  });

  it('del otro lado del mundo el día va para adelante', () => {
    /*
      A las 23:00 UTC, en España ya es el día siguiente. El error al revés del
      de Argentina, y la misma función lo cubre.
    */
    const momento = new Date('2026-12-23T23:00:00Z');
    expect(diaEn(momento, 'ES')).toBe('2026-12-24');
    expect(diaEn(momento, 'AR')).toBe('2026-12-23');
  });

  it('devuelve siempre AAAA-MM-DD, que es lo que la base y formatearFecha esperan', () => {
    for (const pais of PAISES) {
      expect(diaEn(new Date('2026-07-04T15:00:00Z'), pais.codigo)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('se puede encadenar con formatearFecha sin pasar por new Date(texto)', () => {
    const dia = diaEn(new Date('2026-12-24T00:30:00Z'), 'AR');
    expect(formatearFecha(dia)).toBe('23/12/2026');
  });

  /* Un país que no conocemos cae en UTC, no se rompe ni inventa una zona. */
  it('un país desconocido no rompe', () => {
    expect(diaEn(new Date('2026-12-24T00:30:00Z'), 'XX')).toBe('2026-12-24');
    expect(diaEn(new Date('2026-12-24T00:30:00Z'), '')).toBe('2026-12-24');
  });

  it('todos los países de la lista tienen una zona que existe', () => {
    for (const pais of PAISES) {
      expect(pais.zona, pais.nombre).toMatch(/^[A-Z][A-Za-z]+\//);
      // Si la zona no existiera, Intl tiraría RangeError.
      expect(() =>
        new Intl.DateTimeFormat('en-CA', { timeZone: pais.zona }).format(new Date()),
      ).not.toThrow();
    }
  });
});

describe('en qué unidad habla formatear', () => {
  /*
    Fijado porque ya me equivoqué una vez: el resto del código maneja la plata
    en centavos, así que pasarle centavos a esto es el error natural, y sale
    cien veces más grande sin que nada se queje.
  */
  it('recibe UNIDADES, no centavos', () => {
    expect(formatear(1000, 'ARS', { pais: 'AR' })).toBe('$1.000');
    expect(formatear(385400, 'ARS', { pais: 'AR' })).toBe('$385.400');
    // Si recibiera centavos, 385400 tendría que dar $3.854.
    expect(formatear(385400, 'ARS', { pais: 'AR' })).not.toBe('$3.854');
  });

  it('encadena con deCentavos, que es el camino correcto desde centavos', () => {
    const centavos = aCentavos('385400,00', 'ARS');
    expect(formatear(deCentavos(centavos, 'ARS'), 'ARS', { pais: 'AR' })).toBe('$385.400');
  });
});
