import { describe, it, expect } from 'vitest';
import {
  DIAS_DE_PRUEBA,
  darCortesia,
  diasDePruebaQueQuedan,
  enPrueba,
  esCortesia,
  extenderPlanPago,
  limitesDe,
  nuevaCuenta,
  pagaDeVerdad,
  planEfectivo,
  quitarCortesia,
  suspenderPorBajaDePlan,
  type Cuenta,
  type Membresia,
  type Obra,
} from './planes.js';

const dia = 24 * 60 * 60 * 1000;
const el = (iso: string) => new Date(iso);
const mas = (d: Date, dias: number) => new Date(d.getTime() + dias * dia);

const NACE = el('2026-12-23T12:00:00Z');

const cuenta = (c: Partial<Cuenta> = {}): Cuenta => ({
  id: 'u1',
  creadoEn: NACE,
  ...nuevaCuenta(NACE),
  ...c,
});

describe('todo el que se registra tiene un mes gratis', () => {
  it('nace con plan pago por 30 días', () => {
    const c = cuenta();
    expect(c.tipoCuenta).toBe('normal');
    expect(c.plan).toBe('pago');
    expect(c.planHasta).toEqual(mas(NACE, DIAS_DE_PRUEBA));
    expect(planEfectivo(c, NACE)).toBe('pago');
  });

  it('con el mes corriendo tiene todas las funciones', () => {
    const c = cuenta();
    const l = limitesDe(c, mas(NACE, 15));
    expect(l.maxObrasAdministradas).toBe(null);
    expect(l.audio).toBe(true);
    expect(l.botCompleto).toBe(true);
  });

  it('dice cuántos días le quedan', () => {
    const c = cuenta();
    expect(diasDePruebaQueQuedan(c, NACE)).toBe(30);
    expect(diasDePruebaQueQuedan(c, mas(NACE, 23))).toBe(7);
    expect(diasDePruebaQueQuedan(c, mas(NACE, 29.5))).toBe(1);
  });

  it('cuando se acaba cae a gratis sola, sin que nadie haga nada', () => {
    const c = cuenta();
    expect(planEfectivo(c, mas(NACE, 29))).toBe('pago');
    expect(planEfectivo(c, mas(NACE, 31))).toBe('gratis');
    expect(limitesDe(c, mas(NACE, 31)).maxObrasAdministradas).toBe(2);
    expect(diasDePruebaQueQuedan(c, mas(NACE, 31))).toBe(null);
  });

  /*
    El borde exacto: el último instante del mes todavía es pago, el primero
    después ya es gratis.
  */
  it('el borde del día 30', () => {
    const c = cuenta();
    const vence = c.planHasta!;
    expect(planEfectivo(c, new Date(vence.getTime() - 1))).toBe('pago');
    expect(planEfectivo(c, vence)).toBe('gratis');
  });

  /*
    Un mes de regalo NO es una venta. Si contara como conversión, el número
    que hace falta para poner el precio mentiría desde el primer usuario.
  */
  it('la prueba no cuenta como cuenta que paga', () => {
    const c = cuenta();
    expect(enPrueba(c, mas(NACE, 10))).toBe(true);
    expect(pagaDeVerdad(c, mas(NACE, 10))).toBe(false);
  });

  it('cuando paga de verdad, sí cuenta', () => {
    const c = extenderPlanPago(cuenta(), mas(NACE, 90));
    expect(enPrueba(c, mas(NACE, 40))).toBe(false);
    expect(pagaDeVerdad(c, mas(NACE, 40))).toBe(true);
  });
});

describe('cuentas de cortesía', () => {
  it('tienen todas las funciones para siempre', () => {
    const c = darCortesia(cuenta());
    expect(esCortesia(c)).toBe(true);
    expect(c.planHasta).toBe(null);
    for (const dias of [0, 30, 365, 3650]) {
      expect(planEfectivo(c, mas(NACE, dias)), `día ${dias}`).toBe('pago');
    }
  });

  it('no tienen límite de obras ni de nada', () => {
    const l = limitesDe(darCortesia(cuenta()), mas(NACE, 3650));
    expect(l.maxObrasAdministradas).toBe(null);
    expect(l.maxMiembrosPorObra).toBe(null);
    expect(l.audio).toBe(true);
    expect(l.botCompleto).toBe(true);
  });

  it('no están en prueba: la prueba vence y esto no', () => {
    expect(enPrueba(darCortesia(cuenta()), mas(NACE, 10))).toBe(false);
    expect(diasDePruebaQueQuedan(darCortesia(cuenta()), mas(NACE, 10))).toBe(null);
  });

  /*
    Lo más importante de todo esto: una cuenta de cortesía NO cuenta como
    cliente que paga. Si contara, el panel mostraría ventas que no existen y
    el precio se pondría sobre un número inventado.
  */
  it('NO cuentan como cuentas que pagan', () => {
    const c = darCortesia(cuenta());
    expect(pagaDeVerdad(c, mas(NACE, 10))).toBe(false);
    expect(pagaDeVerdad(c, mas(NACE, 365))).toBe(false);
  });

  it('una cuenta vencida que recibe cortesía vuelve a tener todo', () => {
    const vencida = cuenta();
    const despues = mas(NACE, 60);
    expect(planEfectivo(vencida, despues)).toBe('gratis');
    expect(planEfectivo(darCortesia(vencida), despues)).toBe('pago');
  });

  it('no mutan la cuenta original', () => {
    const original = cuenta();
    darCortesia(original);
    expect(original.tipoCuenta).toBe('normal');
  });
});

describe('sacarle la cortesía', () => {
  it('la deja normal y en gratis', () => {
    const c = quitarCortesia(darCortesia(cuenta()));
    expect(c.tipoCuenta).toBe('normal');
    expect(planEfectivo(c, mas(NACE, 10))).toBe('gratis');
  });

  it('no le devuelve el mes de prueba ya consumido', () => {
    const c = quitarCortesia(darCortesia(cuenta()));
    expect(enPrueba(c, mas(NACE, 10))).toBe(false);
  });

  /*
    Lo que de verdad importa: sacarle la cortesía a alguien que administra diez
    obras tiene que dejarle las dos más viejas, igual que cuando alguien deja
    de pagar. Las dos reglas componen sin código extra.
  */
  it('al sacarla, si administraba diez obras le quedan las dos más viejas', () => {
    const obras: Obra[] = Array.from({ length: 10 }, (_, i) => ({
      id: `o${i}`,
      creadaEn: mas(NACE, i),
      archivadaEn: null,
    }));
    const membresias: Membresia[] = obras.map((o) => ({
      obraId: o.id,
      usuarioId: 'u1',
      rol: 'admin',
      adminSuspendidoEn: null,
      slotTomadoEn: null,
    }));

    const c = quitarCortesia(darCortesia(cuenta()));
    const plan = limitesDe(c, mas(NACE, 10));
    expect(plan.maxObrasAdministradas).toBe(2);

    const r = suspenderPorBajaDePlan(membresias, obras, 'u1', plan);
    expect(r.conservadas).toEqual(['o0', 'o1']);
    expect(r.suspendidas).toHaveLength(8);
  });
});

describe('extender el plan a mano, sin cobrar', () => {
  it('soporte le pone una fecha y anda hasta ahí', () => {
    const c = extenderPlanPago(cuenta(), el('2027-06-30T00:00:00Z'));
    expect(planEfectivo(c, el('2027-03-01T00:00:00Z'))).toBe('pago');
    expect(planEfectivo(c, el('2027-07-01T00:00:00Z'))).toBe('gratis');
  });

  it('a diferencia de la cortesía, esto sí vence', () => {
    const extendida = extenderPlanPago(cuenta(), mas(NACE, 90));
    const cortesia = darCortesia(cuenta());
    expect(planEfectivo(extendida, mas(NACE, 100))).toBe('gratis');
    expect(planEfectivo(cortesia, mas(NACE, 100))).toBe('pago');
  });
});

describe('una cuenta normal no puede quedar paga para siempre por accidente', () => {
  /*
    El agujero que esto cierra: «pago» con `planHasta` en null. En la base hay
    una restricción que lo rechaza; acá se trata como gratis, que es lo seguro.
    Pago sin vencimiento existe solo como cortesía, y la cortesía se da a mano
    y queda registrada.
  */
  it('plan pago sin fecha de vencimiento se trata como gratis', () => {
    const rota = cuenta({ plan: 'pago', planHasta: null });
    expect(planEfectivo(rota, NACE)).toBe('gratis');
    expect(pagaDeVerdad(rota, NACE)).toBe(false);
  });
});
