import { describe, it, expect } from 'vitest';
import { CALIDAD, LADO_MAXIMO, TIPOS_QUE_ACEPTAMOS, medidasParaSubir } from './fotos';

describe('achicar una foto para subirla', () => {
  /* Lo que saca un iPhone: 4032 × 3024. */
  it('achica una foto de celular manteniendo la proporción', () => {
    const r = medidasParaSubir({ ancho: 4032, alto: 3024 });
    expect(Math.max(r.ancho, r.alto)).toBe(LADO_MAXIMO);
    expect(r.ancho / r.alto).toBeCloseTo(4032 / 3024, 2);
  });

  it('una foto vertical también, por el lado largo', () => {
    const r = medidasParaSubir({ ancho: 3024, alto: 4032 });
    expect(r.alto).toBe(LADO_MAXIMO);
    expect(r.ancho).toBe(1200);
  });

  it('una foto que ya es chica se deja como está', () => {
    expect(medidasParaSubir({ ancho: 800, alto: 600 })).toEqual({ ancho: 800, alto: 600 });
    expect(medidasParaSubir({ ancho: LADO_MAXIMO, alto: 900 }))
      .toEqual({ ancho: LADO_MAXIMO, alto: 900 });
  });

  it('devuelve enteros, que es lo único que entiende un canvas', () => {
    const r = medidasParaSubir({ ancho: 4001, alto: 3001 });
    expect(Number.isInteger(r.ancho)).toBe(true);
    expect(Number.isInteger(r.alto)).toBe(true);
  });

  /*
    Un ticket largo y angosto: 600 × 4000. Al achicarlo por el lado largo, el
    ancho se va a 240. Nunca a cero, que rompería el canvas.
  */
  it('un ticket largo y angosto no queda en cero de ancho', () => {
    const r = medidasParaSubir({ ancho: 600, alto: 4000 });
    expect(r.alto).toBe(LADO_MAXIMO);
    expect(r.ancho).toBeGreaterThan(0);
  });

  it('una proporción extrema igual deja al menos un píxel', () => {
    const r = medidasParaSubir({ ancho: 2, alto: 20000 });
    expect(r.ancho).toBeGreaterThanOrEqual(1);
    expect(r.alto).toBe(LADO_MAXIMO);
  });

  it('se le puede pedir otro tamaño', () => {
    expect(Math.max(...Object.values(medidasParaSubir({ ancho: 4032, alto: 3024 }, 800))))
      .toBe(800);
  });

  it('lo que no son medidas se rechaza en vez de producir un canvas roto', () => {
    expect(() => medidasParaSubir({ ancho: 0, alto: 100 })).toThrow();
    expect(() => medidasParaSubir({ ancho: -10, alto: 100 })).toThrow();
    expect(() => medidasParaSubir({ ancho: NaN, alto: 100 })).toThrow();
  });
});

describe('qué archivos se ofrecen', () => {
  /*
    EL QUE IMPORTA. En un formulario web iOS convierte el HEIC a JPEG solo,
    pero si uno lo lista entre los aceptados lo rompe: macOS Safari deja de
    convertir, y desde Safari 17 les pone nombre .heic a archivos que son PNG
    o JPG. Aceptarlo explícitamente empeora las dos puntas.
  */
  it('no ofrece HEIC, que es lo que hace que iOS lo convierta solo', () => {
    expect(TIPOS_QUE_ACEPTAMOS).not.toContain('heic');
    expect(TIPOS_QUE_ACEPTAMOS).not.toContain('heif');
  });

  it('no usa el comodín, que deja entrar cualquier cosa', () => {
    expect(TIPOS_QUE_ACEPTAMOS).not.toContain('image/*');
  });

  it('acepta lo que de verdad llega de un celular', () => {
    expect(TIPOS_QUE_ACEPTAMOS).toContain('image/jpeg');
    expect(TIPOS_QUE_ACEPTAMOS).toContain('image/png');
  });

  it('la calidad deja leer los números sin inflar el archivo', () => {
    expect(CALIDAD).toBeGreaterThan(0.7);
    expect(CALIDAD).toBeLessThan(1);
  });
});
