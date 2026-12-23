/*
  Qué fotos aceptamos y cuáles ni se mandan.

  Vive aparte de `transcribir.ts` porque eso es audio y esto no. Las dos cosas
  viajan en base64 adentro del JSON y comparten el límite de tamaño, pero los
  formatos y los motivos son distintos.
*/

export class ImagenInvalida extends Error {
  constructor(
    message: string,
    readonly motivo: string,
  ) {
    super(message);
    this.name = 'ImagenInvalida';
  }
}

/*
  Lo que manda un celular al sacar una foto o elegirla de la galería.

  HEIC queda afuera a propósito: es lo que saca un iPhone por defecto, pero
  Gemini no lo lee. El navegador lo convierte a JPEG al subirlo, así que lo que
  llega acá ya viene convertido; si alguna vez llega un HEIC crudo, es mejor
  decirlo claro que mandarlo y recibir un error que no se entiende.
*/
export const FORMATOS_DE_IMAGEN: Readonly<Record<string, string>> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': '',
  'image/heif': '',
};

/*
  Una foto de celular ronda los 2 a 5 MB. Diez es holgado para una factura
  sacada en una ferretería con poca luz, y sigue entrando en el límite del
  pedido después de que base64 la agrande un tercio.
*/
export const IMAGEN_MAXIMA = 10 * 1024 * 1024;

/*
  Abajo de esto no hay una foto. Un archivo de 200 bytes es un ícono roto o
  una subida que se cortó, y mandarlo gasta una llamada para que la IA diga
  que no ve nada.
*/
export const BYTES_MINIMOS_IMAGEN = 2048;

export function extensionDeImagen(mime: string): string {
  const limpio = mime.split(';')[0]!.trim().toLowerCase();
  const ext = FORMATOS_DE_IMAGEN[limpio];
  if (ext === undefined) {
    throw new ImagenInvalida(
      'Ese archivo no es una foto que podamos leer. Mandá una foto común.',
      'formato_desconocido',
    );
  }
  if (ext === '') {
    throw new ImagenInvalida(
      'Esa foto está en un formato de iPhone que no podemos leer. Volvé a sacarla o elegila de la galería.',
      'formato_heic',
    );
  }
  return ext;
}

/** Revisa y devuelve la extensión. Tira antes de gastar la llamada. */
export function revisarImagen(imagen: Uint8Array, mime: string): string {
  const extension = extensionDeImagen(mime);

  if (imagen.byteLength > IMAGEN_MAXIMA) {
    throw new ImagenInvalida(
      'La foto es muy pesada. Sacala de nuevo con menos calidad.',
      'muy_grande',
    );
  }
  if (imagen.byteLength < BYTES_MINIMOS_IMAGEN) {
    throw new ImagenInvalida('La foto no llegó entera. Probá de nuevo.', 'muy_chica');
  }
  return extension;
}
