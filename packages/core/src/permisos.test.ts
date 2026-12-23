import { describe, it, expect } from 'vitest';
import { limites, type Membresia } from './planes.js';
import { puede, type Accion, type Contexto } from './permisos.js';

const membresia = (rol: 'admin' | 'miembro', suspendida = false): Membresia => ({
  obraId: 'o1',
  usuarioId: 'u1',
  rol,
  adminSuspendidoEn: suspendida ? new Date() : null,
  slotTomadoEn: null,
});

const ctx = (m: Membresia | null, plan = limites('pago'), esCreador = true): Contexto => ({
  membresia: m,
  plan,
  esCreador,
});

const ESCRITURAS: Accion[] = [
  'cargarMovimiento',
  'anularMovimiento',
  'crearTareaOMaterial',
  'cerrarTarea',
  'marcarMaterialComprado',
  'importar',
  'invitar',
  'nombrarAdmin',
];

describe('quién está adentro', () => {
  it('sin membresía no ve nada', () => {
    expect(puede('ver', ctx(null)).ok).toBe(false);
  });
});

describe('el miembro mira y no toca', () => {
  const m = ctx(membresia('miembro'));

  it('ve la obra', () => {
    expect(puede('ver', m).ok).toBe(true);
  });

  it('le pregunta al bot', () => {
    expect(puede('botConsultar', m).ok).toBe(true);
  });

  it.each(ESCRITURAS)('no puede %s', (accion) => {
    expect(puede(accion, m).ok).toBe(false);
  });

  // Lo decidido el 23/12: cerrar una tarea es solo de administradores.
  it('tampoco puede cerrar una tarea', () => {
    expect(puede('cerrarTarea', m).ok).toBe(false);
  });
});

describe('obra congelada por dejar de pagar', () => {
  const congelada = ctx(membresia('admin', true), limites('gratis'));

  it('se sigue viendo entera', () => {
    expect(puede('ver', congelada).ok).toBe(true);
  });

  it.each(ESCRITURAS)('rechaza %s', (accion) => {
    const r = puede(accion, congelada);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motivo).toBe('administracion_suspendida');
  });

  it('el mensaje explica cómo volver', () => {
    const r = puede('cargarMovimiento', congelada);
    if (r.ok) throw new Error('tenía que fallar');
    expect(r.mensaje).toContain('congelada');
  });
});

describe('lo que separa gratis de pago', () => {
  const gratis = ctx(membresia('admin'), limites('gratis'));
  const pago = ctx(membresia('admin'), limites('pago'));

  it('el audio es pago', () => {
    expect(puede('importarAudio', gratis).ok).toBe(false);
    expect(puede('importarAudio', pago).ok).toBe(true);
  });

  it('cargar por WhatsApp es pago', () => {
    expect(puede('botEscribir', gratis).ok).toBe(false);
    expect(puede('botEscribir', pago).ok).toBe(true);
  });

  it('preguntarle al bot es gratis', () => {
    expect(puede('botConsultar', gratis).ok).toBe(true);
  });

  it('pegar la lista escrita es gratis', () => {
    expect(puede('importar', gratis).ok).toBe(true);
  });
});

describe('archivar', () => {
  it('solo quien la creó', () => {
    expect(puede('archivarObra', ctx(membresia('admin'), limites('pago'), false)).ok).toBe(false);
    expect(puede('archivarObra', ctx(membresia('admin'), limites('pago'), true)).ok).toBe(true);
  });
});
