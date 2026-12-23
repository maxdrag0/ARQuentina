/*
  Preparar una foto en el navegador antes de subirla.

  Se reprocesa SIEMPRE, no solo cuando hace falta, por cuatro razones:

  1. Una foto de celular pesa 3 a 5 MB; una factura legible no necesita más de
     400 KB.
  2. Se sube desde una obra, con la señal que haya.
  3. Gemini cobra la imagen por resolución: mandar 12 megapíxeles de un ticket
     es pagar de más por el mismo número.
  4. Y de paso resuelve el HEIC donde el HEIC pasa.

  Sobre el HEIC, que es lo que más se pregunta: desde un formulario web, iOS
  convierte a JPEG solo. Lo importante es NO poner `image/heic` en el `accept`
  del campo, porque eso lo rompe —macOS deja de convertir y Safari 17 renombra
  archivos que no son HEIC—. Eso está en `TIPOS_QUE_ACEPTAMOS`, en core.

  Si igual llega un HEIC —por el explorador de archivos, o de una Mac—, Safari
  sabe decodificarlo y acá sale JPEG. Los demás navegadores no, y ahí se avisa
  con palabras que signifiquen algo.
*/

import { CALIDAD, LADO_MAXIMO, medidasParaSubir } from '@arquentina/core';

export class FotoIlegible extends Error {
  constructor(message: string, readonly motivo: string) {
    super(message);
    this.name = 'FotoIlegible';
  }
}

export interface FotoLista {
  archivo: Blob;
  ancho: number;
  alto: number;
  /** Para poder mostrarle a la persona cuánto se achicó. */
  bytesOriginales: number;
}

export async function prepararFoto(entrada: Blob, ladoMaximo = LADO_MAXIMO): Promise<FotoLista> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(entrada);
  } catch {
    /*
      Acá cae el HEIC fuera de Safari. Chrome, Firefox y Edge no tienen el
      códec y no lo van a tener: no es un error nuestro ni de la foto.
    */
    throw new FotoIlegible(
      'No pudimos abrir esa foto. Si la sacaste con un iPhone, mandala desde el celular o elegila de la galería en vez del explorador de archivos.',
      'no_se_pudo_decodificar',
    );
  }

  const medidas = medidasParaSubir({ ancho: bitmap.width, alto: bitmap.height }, ladoMaximo);

  const lienzo = document.createElement('canvas');
  lienzo.width = medidas.ancho;
  lienzo.height = medidas.alto;

  const pincel = lienzo.getContext('2d');
  if (!pincel) {
    bitmap.close();
    throw new FotoIlegible('No pudimos preparar la foto. Probá de nuevo.', 'sin_contexto');
  }

  try {
    pincel.drawImage(bitmap, 0, 0, medidas.ancho, medidas.alto);

    const jpeg = await new Promise<Blob | null>((listo) =>
      lienzo.toBlob(listo, 'image/jpeg', CALIDAD),
    );
    if (!jpeg) throw new FotoIlegible('No pudimos preparar la foto.', 'sin_blob');

    return {
      archivo: jpeg,
      ancho: medidas.ancho,
      alto: medidas.alto,
      bytesOriginales: entrada.size,
    };
  } finally {
    bitmap.close();
    /*
      iOS Safari no libera la memoria del canvas al soltar la referencia: hay
      que ponerlo en cero a mano. Sin esto, sacar cinco fotos seguidas en un
      iPhone termina con la pestaña recargándose sola.
    */
    lienzo.width = 0;
    lienzo.height = 0;
  }
}
