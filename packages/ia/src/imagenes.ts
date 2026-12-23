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

  HEIC está listado pero sin extensión, o sea que se reconoce para rechazarlo
  con un mensaje que signifique algo. Gemini no lo lee.

  En la práctica casi nunca llega. Desde un formulario web iOS lo convierte a
  JPEG solo, y la web lo reprocesa igual antes de subirlo. Esto es la red de
  seguridad para los caminos que no pasan por ahí: el bot de WhatsApp, la app
  de Expo cuando exista, o alguien llamando a la API a mano.

  La regla que hace que iOS convierta solo es NO ofrecer HEIC en el `accept`
  del campo de archivo. Si se lo ofrece, macOS Safari deja de convertir y
  Safari 17 les pone nombre .heic a archivos que son PNG o JPG. Eso vive en
  `TIPOS_QUE_ACEPTAMOS`, en core, con su test.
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
