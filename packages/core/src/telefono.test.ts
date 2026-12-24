import { describe, it, expect } from 'vitest';
import { codigoDePais, escribirTelefono, esE164, leerTelefono } from './telefono';
import { PAISES } from './monedas';

const e164De = (crudo: string, pais = 'AR') => leerTelefono(crudo, pais).e164;

describe('leer un teléfono argentino', () => {
  it('el mismo celular, escrito de las cuatro formas que usa la gente', () => {
    /*
      Esta es la prueba que importa. Si alguna de estas cuatro diera distinto,
      el bot no reconocería a la persona que le escribe y la trataría como
      desconocida: el teléfono existe para eso y nada más.
    */
    expect(e164De('11 4567-8901')).toBe('+5491145678901');
    expect(e164De('011 15 4567-8901')).toBe('+5491145678901');
    expect(e164De('+54 9 11 4567 8901')).toBe('+5491145678901');
    expect(e164De('54 9 11 4567 8901')).toBe('+5491145678901');
  });

  it('saca el 0 de larga distancia', () => {
    expect(e164De('0341 612-3456')).toBe('+5493416123456');
    expect(e164De('341 612-3456')).toBe('+5493416123456');
  });

  it('saca el 15, con área de dos, tres y cuatro dígitos', () => {
    expect(e164De('11 15 4567-8901')).toBe('+5491145678901'); // área 11
    expect(e164De('0341 15 612-3456')).toBe('+5493416123456'); // área 341
    expect(e164De('02954 15 41-2345')).toBe('+5492954412345'); // área 2954
  });

  it('un número que ya tiene el 9 no termina con dos', () => {
    expect(e164De('9 11 4567 8901')).toBe('+5491145678901');
    expect(e164De('+549 11 4567 8901')).toBe('+5491145678901');
  });

  it('pone el 9 aunque no lo hayan escrito: WhatsApp lo necesita', () => {
    expect(e164De('11 4567 8901')).toBe('+5491145678901');
  });

  it('avisa cuando faltan o sobran dígitos, en vez de guardar cualquier cosa', () => {
    const corto = leerTelefono('11 4567', 'AR');
    expect(corto.ok).toBe(false);
    expect(corto.e164).toBeNull();
    expect(corto.texto).toContain('Faltan');

    const largo = leerTelefono('11 4567 8901 2345', 'AR');
    expect(largo.ok).toBe(false);
    expect(largo.texto).toContain('Sobran');
  });

  it('no borra las letras para salvar el número: avisa', () => {
    /*
      Si se ignoraran, «11 4567 8901 int 23» se guardaría como un número que
      no es de nadie y nadie se enteraría hasta que el bot no conteste.
    */
    const r = leerTelefono('11 4567 8901 int 23', 'AR');
    expect(r.ok).toBe(false);
    expect(r.texto).toContain('sin letras');
  });

  it('un campo vacío no es un error de formato', () => {
    expect(leerTelefono('   ', 'AR').texto).toBe('Escribí tu número.');
  });
});

describe('leer un teléfono de otro país', () => {
  it('el + manda sobre el país de la obra', () => {
    /*
      Un proveedor español que trabaja en una obra en Argentina escribe +34.
      Agregarle el 54 porque la obra es acá daría un número que no existe.
    */
    expect(e164De('+34 612 345 678', 'AR')).toBe('+34612345678');
  });

  it('sin +, usa el país que se le pasa', () => {
    expect(e164De('99 123 456', 'UY')).toBe('+59899123456');
  });

  it('sin + y sin país conocido, pide el código', () => {
    const r = leerTelefono('612345678', 'XX');
    expect(r.ok).toBe(false);
    expect(r.texto).toContain('+54');
  });
});

describe('escribir el teléfono para que lo reconozca quien lo cargó', () => {
  it('parte el argentino por área', () => {
    expect(escribirTelefono('+5491145678901')).toBe('+54 9 11 4567-8901');
    expect(escribirTelefono('+5493416123456')).toBe('+54 9 341 612-3456');
  });

  it('lo que no es un E.164 vuelve tal cual, sin inventar formato', () => {
    expect(escribirTelefono('no es un teléfono')).toBe('no es un teléfono');
  });
});

describe('el acuerdo con la base', () => {
  it('la expresión de acá es la misma que el check de la columna', () => {
    /*
      La columna tiene check (telefono ~ '^\+[1-9][0-9]{7,14}$'). Si acá
      pasara algo que allá no, el error llegaría desde Postgres y la pantalla
      mostraría un mensaje de base de datos en vez de una explicación.
    */
    expect(esE164('+5491145678901')).toBe(true);
    expect(esE164('5491145678901')).toBe(false); // sin el +
    expect(esE164('+0491145678901')).toBe(false); // empieza con cero
    expect(esE164('+54911456')).toBe(true); // ocho dígitos: el mínimo que admite
    expect(esE164('+5491145')).toBe(false); // siete: no llega
    expect(esE164('+5491145678901234')).toBe(false); // dieciséis: se pasa
  });

  it('todos los países que la app ofrece tienen código para marcar', () => {
    /*
      Sin esto, elegir un país de la lista y escribir el número sin + daría
      "no sabemos de qué país es" sobre una opción que la app misma ofreció.
    */
    const sinCodigo = PAISES.filter((p) => codigoDePais(p.codigo) === null);
    expect(sinCodigo.map((p) => p.nombre)).toEqual([]);
  });
});
