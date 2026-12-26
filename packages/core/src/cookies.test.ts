import { describe, it, expect } from 'vitest';
import { leerPreferencias } from './cookies';

/*
  Lo que llega en una cookie lo escribe el navegador. Estas pruebas son por lo
  que llega mal, que es lo único interesante: lo que llega bien se ve a simple
  vista.
*/
describe('leer las preferencias de la cookie', () => {
  it('sin cookie, no hay preferencias', () => {
    expect(leerPreferencias(undefined)).toEqual({});
    expect(leerPreferencias('')).toEqual({});
  });

  it('lee lo que está bien escrito', () => {
    expect(leerPreferencias('{"tareas":"todas","materiales":"comprados","anulados":true}')).toEqual({
      tareas: 'todas',
      materiales: 'comprados',
      anulados: true,
    });
  });

  it('lo que no es JSON no revienta', () => {
    expect(leerPreferencias('esto no es json')).toEqual({});
    expect(leerPreferencias('{"roto":')).toEqual({});
  });

  it('un filtro que no existe se descarta, y el resto se queda', () => {
    expect(leerPreferencias('{"tareas":"inventado","materiales":"comprados"}')).toEqual({
      materiales: 'comprados',
    });
  });

  it('un tipo cambiado se descarta', () => {
    expect(leerPreferencias('{"anulados":"si","tareas":1}')).toEqual({});
  });

  it('JSON que no es un objeto no revienta', () => {
    expect(leerPreferencias('[1,2,3]')).toEqual({});
    expect(leerPreferencias('null')).toEqual({});
    expect(leerPreferencias('"hola"')).toEqual({});
  });
});
