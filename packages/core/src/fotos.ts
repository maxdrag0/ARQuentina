/*
  Las cuentas de achicar una foto antes de subirla.

  La parte del navegador —canvas, createImageBitmap— vive en la app. Acá está
  solo la aritmética, que es lo que se puede testear sin un navegador y lo que
  no hay que escribir dos veces cuando exista la app de Expo.

  Por qué se reprocesa siempre, y no solo cuando hace falta:

  1. Una foto de celular de hoy pesa 3 a 5 MB. Una factura legible no necesita
     más de 400 KB.
  2. Se sube desde una obra, con la señal que haya. Cinco megas por una foto
     de un ticket es la diferencia entre que funcione y que no.
  3. Gemini cobra la imagen por resolución. Mandar 12 megapíxeles de una
     factura es pagar de más por el mismo número.
  4. Y de paso resuelve el HEIC donde el HEIC pasa: en Safari, que sí sabe
     decodificarlo. Al reprocesarlo sale JPEG.
*/

/*
  Mil seiscientos píxeles de lado largo.

  Un ticket de supermercado tiene renglones de unos 2 mm de alto. A 1600 px de
  ancho sobre una hoja A4, eso son más de 10 px de alto por renglón: se lee.
  Bajar a 1024 empieza a comerse los decimales de los importes, que es
  exactamente lo que no se puede perder.
*/
export const LADO_MAXIMO = 1600;

/*
  85 de calidad JPEG. Arriba de eso el archivo crece sin que el texto se lea
  mejor; abajo aparecen artefactos alrededor de los números, que es donde
  justamente no los queremos.
*/
export const CALIDAD = 0.85;

export interface Medidas {
  ancho: number;
  alto: number;
}

/*
  Qué tamaño tiene que tener la foto reprocesada.

  Achica solo si hace falta: una foto que ya es chica se deja como está. Y
  mantiene la proporción, porque una factura estirada es una factura que la IA
  lee peor.
*/
export function medidasParaSubir(original: Medidas, ladoMaximo = LADO_MAXIMO): Medidas {
  const { ancho, alto } = original;

  if (!Number.isFinite(ancho) || !Number.isFinite(alto) || ancho <= 0 || alto <= 0) {
    throw new Error('Esa foto no tiene medidas válidas.');
  }

  const lado = Math.max(ancho, alto);
  if (lado <= ladoMaximo) return { ancho: Math.round(ancho), alto: Math.round(alto) };

  const factor = ladoMaximo / lado;
  return {
    // Nunca menos de 1: una foto de 1 px de alto no existe, pero un 0 rompe el canvas.
    ancho: Math.max(1, Math.round(ancho * factor)),
    alto: Math.max(1, Math.round(alto * factor)),
  };
}

/*
  Lo que se le pone al `accept` del campo de archivo.

  `image/heic` NO va, y es importante que no vaya.

  En un formulario web, iOS convierte el HEIC a JPEG solo. Pero si uno lista
  HEIC entre los aceptados, lo rompe: en macOS Safari deja de convertir, y
  desde Safari 17 les pone nombre .heic a archivos que son PNG o JPG. O sea
  que aceptarlo explícitamente empeora las dos puntas.

  Se listan los tipos y no `image/*` porque con el comodín entran PDF
  disfrazados y capturas de pantalla raras que gastan una llamada a la IA para
  nada.
*/
export const TIPOS_QUE_ACEPTAMOS = 'image/jpeg,image/png,image/webp';
