/*
  El teléfono, que es con lo que el bot sabe quién le escribe.

  ── Por qué esto es más que un `trim()` ───────────────────────────────────

  Nadie escribe su número en E.164. En Argentina se escribe «11 4567-8901»,
  «0341 15 612-3456», «+54 9 11 4567 8901» o «15 6123456», y las cuatro son el
  mismo teléfono. La base guarda una sola forma —`+` y dígitos, como manda
  E.164— porque el bot va a buscar por ese texto exacto: si se guardara como la
  escribió cada uno, el plomero que manda un mensaje no coincidiría con ninguna
  fila y el bot lo trataría como un desconocido.

  ── El 0 y el 15, que son el lío argentino ────────────────────────────────

  El 0 de adelante es el prefijo para llamadas de larga distancia dentro del
  país y no es parte del número. El 15 era el prefijo para llamar a un celular
  desde una línea fija; internacionalmente se reemplaza por un 9 después del
  54. Así que «0341 15 612-3456» es «+54 9 341 6123456», y es el mismo aparato.

  Esto importa de verdad: WhatsApp identifica a la persona por el número en
  formato internacional. Un 15 que se cuela adentro es un número que no existe.

  ── Qué NO hace ───────────────────────────────────────────────────────────

  No verifica nada. Que el número sea de quien lo escribió lo prueba el bot
  cuando esa persona le manda un mensaje. Esto solo lo deja en la forma
  correcta y avisa cuando no puede.
*/

/** Código de país para marcar. Los mismos países que `PAISES` en monedas.ts. */
const CODIGOS: Record<string, string> = {
  AR: '54', UY: '598', CL: '56', PY: '595', BO: '591', BR: '55',
  PE: '51', CO: '57', MX: '52', US: '1', ES: '34', IT: '39',
  FR: '33', DE: '49', PT: '351',
};

export const codigoDePais = (pais: string): string | null => CODIGOS[pais.toUpperCase()] ?? null;

export interface TelefonoLeido {
  ok: boolean;
  /** En E.164, listo para la base y para el bot. Solo cuando `ok`. */
  e164: string | null;
  /** Qué decirle a quien escribe: cómo quedó, o por qué no sirve. */
  texto: string;
}

/*
  E.164: un `+`, un primer dígito que no es cero, y entre 8 y 15 dígitos en
  total. Es la misma expresión que tiene el `check` de la columna, a propósito:
  si acá pasara algo que allá no, el error llegaría desde Postgres y la
  pantalla mostraría un mensaje de base de datos.
*/
const E164 = /^\+[1-9][0-9]{7,14}$/;

export const esE164 = (texto: string): boolean => E164.test(texto);

/**
 * Lee un teléfono escrito a mano y lo deja en E.164.
 *
 * `pais` es desde dónde se asume que escribe quien carga, para los números sin
 * código de país. Un número que ya viene con `+` manda sobre eso: alguien que
 * escribe +34 está diciendo que su teléfono es español aunque la obra sea acá.
 */
export function leerTelefono(crudo: string, pais = 'AR'): TelefonoLeido {
  const limpio = crudo.trim();
  if (!limpio) return { ok: false, e164: null, texto: 'Escribí tu número.' };

  const malo = (texto: string): TelefonoLeido => ({ ok: false, e164: null, texto });

  /*
    Letras no. Es a propósito que no se las ignore: «11 4567 8901 int 23» con
    las letras borradas da un número que no es el de nadie, y se guardaría sin
    que nadie se entere.
  */
  if (/[a-zA-Z]/.test(limpio)) return malo('Escribí solo el número, sin letras.');

  const traePlus = limpio.startsWith('+');
  let digitos = limpio.replace(/\D/g, '');
  if (!digitos) return malo('Eso no es un número de teléfono.');

  const codigo = codigoDePais(pais);

  if (traePlus) {
    /* Ya viene internacional: solo se arma y se valida. */
    const e164 = `+${digitos}`;
    if (!esE164(e164)) return malo('Ese número no parece completo. Revisalo.');
    return { ok: true, e164, texto: `Queda ${escribirTelefono(e164)}.` };
  }

  if (!codigo) {
    return malo('No sabemos de qué país es. Escribilo con el código, por ejemplo +54 9 11 1234 5678.');
  }

  /*
    Sin `+`. Se saca el 0 de larga distancia, y después el código de país si
    alguien lo escribió igual sin el más: «54 9 11...» es lo mismo que «+54 9
    11...», y alguien que lo escribe así no espera terminar con un 54 repetido.
  */
  if (digitos.startsWith('0')) digitos = digitos.replace(/^0+/, '');
  if (digitos.startsWith(codigo) && digitos.length > codigo.length + 6) {
    digitos = digitos.slice(codigo.length);
  }

  if (pais.toUpperCase() === 'AR') return argentino(digitos);

  const e164 = `+${codigo}${digitos}`;
  if (!esE164(e164)) return malo('Ese número no parece completo. Revisalo.');
  return { ok: true, e164, texto: `Queda ${escribirTelefono(e164)}.` };
}

/*
  Argentina aparte, por el 9 y el 15.

  Un número nacional son diez dígitos: el área (de 2 a 4) más el abonado. Con
  el 15 adelante del abonado son doce. El 9 internacional va después del 54 y
  no se cuenta entre esos diez.
*/
function argentino(crudo: string): TelefonoLeido {
  const malo = (texto: string): TelefonoLeido => ({ ok: false, e164: null, texto });

  let d = crudo;

  /* El 9 de celular, si ya lo pusieron. Se saca y se vuelve a poner al final. */
  if (d.length === 11 && d.startsWith('9')) d = d.slice(1);

  /*
    El 15 va después del área, que mide de 2 a 4 dígitos. Se prueban los tres
    largos y se acepta el que deje diez dígitos: cualquier otro corte da un
    número de largo imposible, así que no hay ambigüedad real.
  */
  if (d.length === 12) {
    for (const largoDeArea of [2, 3, 4]) {
      if (d.slice(largoDeArea, largoDeArea + 2) === '15') {
        const sinQuince = d.slice(0, largoDeArea) + d.slice(largoDeArea + 2);
        if (sinQuince.length === 10) {
          d = sinQuince;
          break;
        }
      }
    }
  }

  if (d.length !== 10) {
    return malo(
      d.length < 10
        ? 'Faltan dígitos. Va el código de área sin el 0 y el número, por ejemplo 11 4567 8901.'
        : 'Sobran dígitos. Va el código de área sin el 0 y el número, sin el 15.',
    );
  }

  /*
    El 9 se pone siempre. Un fijo escrito acá también queda con 9 y el bot no
    lo va a encontrar nunca — pero el teléfono existe para WhatsApp, y WhatsApp
    sobre un fijo no funciona de entrada. Pedir un celular es la verdad.
  */
  const e164 = `+549${d}`;
  if (!esE164(e164)) return malo('Ese número no parece completo. Revisalo.');
  return { ok: true, e164, texto: `Queda ${escribirTelefono(e164)}.` };
}

/**
 * Cómo se muestra. Nunca se guarda así: la base lleva E.164 pelado.
 *
 * Es para que quien lo carga reconozca su propio número en la confirmación.
 * «+5493416123456» de un tirón no se lee; «+54 9 341 612-3456» sí.
 */
export function escribirTelefono(e164: string): string {
  if (!esE164(e164)) return e164;

  /*
    Argentina: +54 9, area, y el abonado partido antes de los ultimos cuatro.

    El area mide de 2 a 4 digitos y desde el numero solo no se puede saber
    cual es sin una tabla de todas las areas del pais. Se usa la regla que
    acierta en casi todos los casos: 11 es Buenos Aires y mide dos, el resto
    se muestra con tres. Un pueblo con area de cuatro va a quedar agrupado un
    digito corrido.

    Es a proposito que eso se tolere: esto SOLO decide donde van los espacios
    de la confirmacion. El numero que se guarda y el que busca el bot es el
    E.164 pelado, que no cambia.
  */
  const nacional = /^\+549(\d{10})$/.exec(e164);
  const d = nacional?.[1];
  if (d) {
    const largoDeArea = d.startsWith('11') ? 2 : 3;
    const area = d.slice(0, largoDeArea);
    const resto = d.slice(largoDeArea);
    return `+54 9 ${area} ${resto.slice(0, resto.length - 4)}-${resto.slice(-4)}`;
  }

  /* Cualquier otro pais: de a bloques, que se lee mejor que un chorizo. */
  return `+${e164.slice(1).replace(/(\d{2,3})(?=(\d{3})+$)/g, '$1 ')}`;
}
