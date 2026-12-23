import { describe, it, expect } from 'vitest';
import {
  BYTES_MINIMOS_IMAGEN,
  IMAGEN_MAXIMA,
  ImagenInvalida,
  extensionDeImagen,
  revisarImagen,
} from './imagenes';

const foto = (bytes = 500_000) => new Uint8Array(bytes).fill(7);

describe('qué fotos entran', () => {
  it('lo que saca un celular', () => {
    expect(extensionDeImagen('image/jpeg')).toBe('jpg');
    expect(extensionDeImagen('image/png')).toBe('png');
    expect(extensionDeImagen('image/webp')).toBe('webp');
  });

  it('no le importan las mayúsculas ni los parámetros', () => {
    expect(extensionDeImagen('IMAGE/JPEG')).toBe('jpg');
    expect(extensionDeImagen('image/jpeg; charset=binary')).toBe('jpg');
    expect(extensionDeImagen('  image/png  ')).toBe('png');
  });

  /*
    HEIC es lo que saca un iPhone por defecto y Gemini no lo lee. Mandarlo
    gastaría la llamada para recibir un error que no se entiende; mejor
    decirlo con palabras que signifiquen algo para quien sacó la foto.
  */
  it('el formato de iPhone se rechaza con un mensaje que se entiende', () => {
    const e = (() => { try { extensionDeImagen('image/heic'); } catch (x) { return x; } })();
    expect(e).toBeInstanceOf(ImagenInvalida);
    expect((e as ImagenInvalida).motivo).toBe('formato_heic');
    expect((e as ImagenInvalida).message).toContain('iPhone');
  });

  it('un PDF o un documento no es una foto', () => {
    expect(() => extensionDeImagen('application/pdf')).toThrow(ImagenInvalida);
    expect(() => extensionDeImagen('text/plain')).toThrow(ImagenInvalida);
    expect(() => extensionDeImagen('')).toThrow(ImagenInvalida);
  });
});

describe('lo que ni se manda', () => {
  it('una foto enorme', () => {
    const e = (() => {
      try { revisarImagen(foto(IMAGEN_MAXIMA + 1), 'image/jpeg'); } catch (x) { return x; }
    })();
    expect((e as ImagenInvalida).motivo).toBe('muy_grande');
  });

  it('un archivo que no llegó entero', () => {
    const e = (() => {
      try { revisarImagen(foto(BYTES_MINIMOS_IMAGEN - 1), 'image/jpeg'); } catch (x) { return x; }
    })();
    expect((e as ImagenInvalida).motivo).toBe('muy_chica');
  });

  it('una foto normal de celular pasa', () => {
    expect(revisarImagen(foto(3_000_000), 'image/jpeg')).toBe('jpg');
    expect(revisarImagen(foto(IMAGEN_MAXIMA), 'image/jpeg')).toBe('jpg');
  });

  it('el formato se revisa antes que el tamaño', () => {
    // Un HEIC enorme tiene que quejarse del formato, que es lo accionable.
    const e = (() => {
      try { revisarImagen(foto(IMAGEN_MAXIMA + 1), 'image/heic'); } catch (x) { return x; }
    })();
    expect((e as ImagenInvalida).motivo).toBe('formato_heic');
  });
});
