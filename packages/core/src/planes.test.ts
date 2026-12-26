import { describe, it, expect } from 'vitest';
import {
  DIAS_DE_ESPERA,
  esAdminEfectivo,
  levantarSuspensiones,
  limites,
  obrasAdministradas,
  puedeBajarDeAdmin,
  puedeCrearObra,
  puedeInterpretar,
  puedePromoverAAdmin,
  puedeSumarAdmin,
  puedeSumarGente,
  puedeTomarElSlot,
  suspenderPorBajaDePlan,
  type Membresia,
  type Obra,
} from './planes';

const MAXI = 'u-maxi';
const LAURA = 'u-laura';

const obra = (id: string, dia: number, archivada = false): Obra => ({
  id,
  creadaEn: new Date(2026, 0, dia),
  archivadaEn: archivada ? new Date(2026, 11, 1) : null,
});

const admin = (obraId: string, usuarioId = MAXI, suspendida = false): Membresia => ({
  obraId,
  usuarioId,
  rol: 'admin',
  adminSuspendidoEn: suspendida ? new Date(2026, 5, 1) : null,
  slotTomadoEn: null,
});

const miembro = (obraId: string, usuarioId = MAXI): Membresia => ({
  obraId,
  usuarioId,
  rol: 'miembro',
  adminSuspendidoEn: null,
  slotTomadoEn: null,
});

describe('qué cuenta para el límite', () => {
  it('cuenta las obras que administrás, no las que creaste', () => {
    const obras = [obra('a', 1), obra('b', 2), obra('c', 3)];
    // La 'c' la creó otro y a Maxi lo nombraron administrador. Cuenta igual.
    const ms = [admin('a'), admin('b'), admin('c')];
    expect(obrasAdministradas(ms, obras, MAXI)).toBe(3);
  });

  it('entrar como miembro no cuenta para nada', () => {
    const obras = [obra('a', 1), obra('b', 2), obra('c', 3), obra('d', 4)];
    const ms = [admin('a'), admin('b'), miembro('c'), miembro('d')];
    expect(obrasAdministradas(ms, obras, MAXI)).toBe(2);
  });

  it('archivar una obra libera el lugar', () => {
    const obras = [obra('a', 1), obra('b', 2, true)];
    expect(obrasAdministradas([admin('a'), admin('b')], obras, MAXI)).toBe(1);
  });

  it('una administración suspendida no ocupa lugar', () => {
    const obras = [obra('a', 1), obra('b', 2)];
    expect(obrasAdministradas([admin('a'), admin('b', MAXI, true)], obras, MAXI)).toBe(1);
  });
});

describe('crear una obra', () => {
  it('con plan gratis llega hasta 2', () => {
    expect(puedeCrearObra(limites('gratis'), 1).ok).toBe(true);
    expect(puedeCrearObra(limites('gratis'), 2).ok).toBe(false);
  });

  it('con plan pago no hay tope', () => {
    expect(puedeCrearObra(limites('pago'), 400).ok).toBe(true);
  });

  it('el mensaje dice cuántas tiene y qué puede hacer', () => {
    const r = puedeCrearObra(limites('gratis'), 2);
    if (r.ok) throw new Error('tenía que fallar');
    expect(r.mensaje).toContain('2');
    expect(r.mensaje).toContain('Archivá');
  });
});

describe('nombrar administrador a otro', () => {
  /*
    El agujero: alguien con plan pago reparte administraciones a cuentas
    gratis, o alguien gratis con sus 2 obras acepta ser administrador de una
    tercera y queda con 3.
  */
  it('mira el plan y el contador del otro, no los de quien nombra', () => {
    const r = puedePromoverAAdmin('Laura', limites('gratis'), 2);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.mensaje).toContain('Laura');
    expect(r.mensaje).toContain('miembro');
  });

  it('deja si al otro le queda lugar', () => {
    expect(puedePromoverAAdmin('Laura', limites('gratis'), 1).ok).toBe(true);
  });

  it('con el otro en plan pago, siempre deja', () => {
    expect(puedePromoverAAdmin('Laura', limites('pago'), 97).ok).toBe(true);
  });
});

describe('dejar de pagar con diez obras', () => {
  const obras = Array.from({ length: 10 }, (_, i) => obra(`o${i}`, i + 1));
  const ms = obras.map((o) => admin(o.id));

  it('conserva exactamente el tope del plan nuevo', () => {
    const r = suspenderPorBajaDePlan(ms, obras, MAXI, limites('gratis'));
    expect(r.conservadas).toHaveLength(2);
    expect(r.suspendidas).toHaveLength(8);
  });

  it('conserva las dos más viejas por fecha de creación', () => {
    const r = suspenderPorBajaDePlan(ms, obras, MAXI, limites('gratis'));
    expect(r.conservadas).toEqual(['o0', 'o1']);
  });

  it('no toca las membresías que recibe', () => {
    const copia = JSON.parse(JSON.stringify(ms));
    suspenderPorBajaDePlan(ms, obras, MAXI, limites('gratis'));
    expect(JSON.parse(JSON.stringify(ms))).toEqual(copia);
  });

  it('no mete mano en las obras de otra gente', () => {
    const mezcla = [...ms, admin('o0', LAURA), admin('o5', LAURA)];
    const r = suspenderPorBajaDePlan(mezcla, obras, MAXI, limites('gratis'));
    expect(r.conservadas.concat(r.suspendidas)).toHaveLength(10);
  });

  it('ignora las archivadas', () => {
    const conArchivadas = [obra('a', 1, true), obra('b', 2), obra('c', 3)];
    const r = suspenderPorBajaDePlan(
      [admin('a'), admin('b'), admin('c')],
      conArchivadas,
      MAXI,
      limites('gratis'),
    );
    expect(r.conservadas).toEqual(['b', 'c']);
    expect(r.suspendidas).toEqual([]);
  });

  it('volver a pagar las descongela todas de una vez', () => {
    const congeladas = [
      admin('o0'),
      admin('o1'),
      ...obras.slice(2).map((o) => admin(o.id, MAXI, true)),
    ];
    expect(levantarSuspensiones(congeladas, MAXI)).toHaveLength(8);
  });
});

describe('traer una obra de vuelta', () => {
  const marzo = new Date(2026, 2, 1);

  it('se puede si nunca se movió', () => {
    expect(puedeTomarElSlot(admin('a'), marzo).ok).toBe(true);
  });

  it('no se puede antes de los 30 días', () => {
    const m = { ...admin('a'), slotTomadoEn: new Date(2026, 1, 20) };
    const r = puedeTomarElSlot(m, marzo);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.mensaje).toContain('días');
  });

  it('se puede pasados los 30 días', () => {
    const m = { ...admin('a'), slotTomadoEn: new Date(2026, 0, 15) };
    expect(puedeTomarElSlot(m, marzo).ok).toBe(true);
  });

  it('justo en el día 30 se puede', () => {
    const treintaAntes = new Date(marzo.getTime() - DIAS_DE_ESPERA * 24 * 3600 * 1000);
    const m = { ...admin('a'), slotTomadoEn: treintaAntes };
    expect(puedeTomarElSlot(m, marzo).ok).toBe(true);
  });
});

describe('la obra nunca se queda sin administrador', () => {
  it('no deja bajar al único', () => {
    const r = puedeBajarDeAdmin([admin('a'), miembro('a', LAURA)], 'a', MAXI);
    expect(r.ok).toBe(false);
  });

  it('deja si hay otro', () => {
    expect(puedeBajarDeAdmin([admin('a'), admin('a', LAURA)], 'a', MAXI).ok).toBe(true);
  });

  it('un administrador suspendido no sirve de respaldo', () => {
    const r = puedeBajarDeAdmin([admin('a'), admin('a', LAURA, true)], 'a', MAXI);
    expect(r.ok).toBe(false);
  });
});

describe('rol efectivo', () => {
  it('un admin suspendido no es admin efectivo', () => {
    expect(esAdminEfectivo(admin('a', MAXI, true))).toBe(false);
  });
  it('un miembro nunca lo es', () => {
    expect(esAdminEfectivo(miembro('a'))).toBe(false);
  });
  it('sin membresía tampoco', () => {
    expect(esAdminEfectivo(null)).toBe(false);
  });
});

describe('el cupo de interpretaciones de la IA', () => {
  const gratis = limites('gratis');
  const pago = limites('pago');

  it('deja pasar mientras queden', () => {
    expect(puedeInterpretar(gratis, 0).ok).toBe(true);
    expect(puedeInterpretar(gratis, 2).ok).toBe(true);
  });

  it('corta justo en el límite del plan, no uno después', () => {
    expect(gratis.importacionesPorMes).toBe(3);
    expect(puedeInterpretar(gratis, 3).ok).toBe(false);
    expect(puedeInterpretar(gratis, 4).ok).toBe(false);
  });

  it('el plan pago tiene su propio techo, más alto', () => {
    expect(puedeInterpretar(pago, 199).ok).toBe(true);
    expect(puedeInterpretar(pago, 200).ok).toBe(false);
  });

  it('cuando corta, dice las dos salidas que no cuestan plata', () => {
    const r = puedeInterpretar(gratis, 3);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.mensaje).toContain('a mano');
      expect(r.mensaje).toContain('planilla');
    }
  });

  /* Un plan sin tope (si algún día existe) no tiene que romper la cuenta. */
  it('sin tope deja pasar siempre', () => {
    expect(puedeInterpretar({ ...gratis, importacionesPorMes: null }, 9999).ok).toBe(true);
  });
});

describe('cuánta gente y cuántos administradores entran', () => {
  const gratis = limites('gratis');
  const pago = limites('pago');

  it('el plan gratis llega a tres lugares', () => {
    expect(gratis.maxMiembrosPorObra).toBe(3);
    expect(puedeSumarGente(gratis, 2, 0).ok).toBe(true);
    expect(puedeSumarGente(gratis, 3, 0).ok).toBe(false);
  });

  it('una invitación sin usar ya ocupa el lugar', () => {
    /* Si no contara, mandar tres links de una saltearía el tope. */
    expect(puedeSumarGente(gratis, 1, 2).ok).toBe(false);
    expect(puedeSumarGente(gratis, 0, 3).ok).toBe(false);
  });

  it('el plan pago no tiene tope de gente', () => {
    expect(pago.maxMiembrosPorObra).toBe(null);
    expect(puedeSumarGente(pago, 400, 50).ok).toBe(true);
  });

  it('en el plan gratis la obra tiene un solo administrador', () => {
    expect(gratis.maxAdminsPorObra).toBe(1);
    expect(puedeSumarAdmin(gratis, 0).ok).toBe(true);
    expect(puedeSumarAdmin(gratis, 1).ok).toBe(false);
  });

  it('el plan pago no tiene tope de administradores', () => {
    expect(puedeSumarAdmin(pago, 25).ok).toBe(true);
  });

  it('los mensajes dicen el singular y el plural como corresponde', () => {
    const uno = puedeSumarAdmin(gratis, 1);
    expect(uno.ok).toBe(false);
    if (!uno.ok) expect(uno.mensaje).toContain('1 administrador y');

    const varios = puedeSumarAdmin({ ...gratis, maxAdminsPorObra: 2 }, 2);
    expect(varios.ok).toBe(false);
    if (!varios.ok) expect(varios.mensaje).toContain('2 administradores');
  });
});
