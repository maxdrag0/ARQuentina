/*
  Pasar un audio a texto.

  Quien manda una nota de voz dicta tareas o materiales. Eso después entra por
  el mismo camino que una lista pegada a mano: `interpretar()` en claude.ts.

  Todo está detrás de una interfaz chica a propósito. Hoy lo hace Groq con
  Whisper, que es barato y rápido; si mañana conviene otro, se cambia una
  función y nada más. Por eso `proveedor` se guarda con cada importación: si un
  proveedor empieza a transcribir mal, hay con qué darse cuenta.
*/

export interface Transcripcion {
  texto: string;
  /** Queda en `importaciones.proveedor_voz`. */
  proveedor: string;
  segundos: number;
}

export type Transcriptor = (audio: Uint8Array, mime: string) => Promise<Transcripcion>;

export class ErrorDeTranscripcion extends Error {
  constructor(
    message: string,
    readonly motivo: string,
    readonly reintentable: boolean,
  ) {
    super(message);
    this.name = 'ErrorDeTranscripcion';
  }
}

/*
  WhatsApp manda los audios en OGG con Opus. Los otros están porque la web y la
  app del celular graban distinto según el navegador y el sistema.
*/
export const FORMATOS: Readonly<Record<string, string>> = {
  'audio/ogg': 'ogg',
  'audio/oga': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'mp4',
  'audio/m4a': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/webm': 'webm',
  'audio/flac': 'flac',
};

/** Groq corta en 25 MB. Un audio de obra no se acerca, pero el límite existe. */
export const TAMANO_MAXIMO = 25 * 1024 * 1024;

/*
  Abajo de esto no hay nada que transcribir: es un toque sin querer al botón de
  grabar. Avisar sale más barato que mandarlo y que vuelva vacío.
*/
export const BYTES_MINIMOS = 1024;

export function extensionDe(mime: string): string {
  // El mime suele venir con parámetros: "audio/ogg; codecs=opus".
  const limpio = mime.split(';')[0]?.trim().toLowerCase() ?? '';
  const ext = FORMATOS[limpio];
  if (!ext) {
    throw new ErrorDeTranscripcion(
      'Ese formato de audio no lo podemos leer. Probá grabándolo de nuevo.',
      'formato_no_soportado',
      false,
    );
  }
  return ext;
}

export function revisarAudio(audio: Uint8Array, mime: string): string {
  if (audio.byteLength > TAMANO_MAXIMO) {
    throw new ErrorDeTranscripcion(
      'El audio es muy largo. Mandalo en partes más cortas.',
      'audio_grande',
      false,
    );
  }
  if (audio.byteLength < BYTES_MINIMOS) {
    throw new ErrorDeTranscripcion(
      'El audio es muy corto. ¿Se cortó la grabación?',
      'audio_corto',
      false,
    );
  }
  return extensionDe(mime);
}

export const MODELO_VOZ = 'whisper-large-v3-turbo';

/*
  Se le dice de qué va a hablar la persona. Whisper usa esto para elegir entre
  palabras que suenan parecido, y en una obra se dicen cosas que un modelo
  entrenado con audio general no espera: "pastina", "membrana", "dintel".

  Sin esto, "tres bolsas de pastina" vuelve como "tres bolsas de past inna".
*/
const PISTA =
  'Audio de una obra de construcción en Argentina. Pueden aparecer: pastina, ' +
  'membrana, dintel, revoque, carpeta, contrapiso, hormigón, cerámico, ' +
  'durlock, viga, encadenado, bolsas, metros cuadrados, metros cúbicos.';

export interface OpcionesDeGroq {
  apiKey: string;
  /*
    Groq habla la misma API que OpenAI. Cambiar de proveedor compatible es
    cambiar esta URL y la clave, nada más.
  */
  url?: string;
  nombre?: string;
  fetch?: typeof globalThis.fetch;
}

export function transcriptorDeGroq(opciones: OpcionesDeGroq): Transcriptor {
  const url = opciones.url ?? 'https://api.groq.com/openai/v1/audio/transcriptions';
  const nombre = opciones.nombre ?? `groq/${MODELO_VOZ}`;
  const hacerFetch = opciones.fetch ?? globalThis.fetch;

  return async (audio, mime) => {
    const extension = revisarAudio(audio, mime);

    const cuerpo = new FormData();
    cuerpo.append('file', new Blob([audio as BlobPart], { type: mime }), `audio.${extension}`);
    cuerpo.append('model', MODELO_VOZ);
    // El castellano rioplatense se transcribe peor si lo deja adivinar.
    cuerpo.append('language', 'es');
    cuerpo.append('prompt', PISTA);
    cuerpo.append('response_format', 'verbose_json');

    let respuesta: Response;
    try {
      respuesta = await hacerFetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${opciones.apiKey}` },
        body: cuerpo,
      });
    } catch {
      throw new ErrorDeTranscripcion(
        'No pudimos conectarnos para transcribir. Probá de nuevo.',
        'sin_conexion',
        true,
      );
    }

    if (!respuesta.ok) {
      /*
        429 es cupo agotado y 5xx es problema del proveedor: los dos se
        reintentan. El resto es culpa nuestra (clave mal, formato mal) y
        reintentar lo mismo da lo mismo.
      */
      const reintentable = respuesta.status === 429 || respuesta.status >= 500;
      throw new ErrorDeTranscripcion(
        reintentable
          ? 'El servicio de transcripción está ocupado. Probá en un momento.'
          : 'No pudimos transcribir el audio.',
        `http_${respuesta.status}`,
        reintentable,
      );
    }

    const datos = (await respuesta.json()) as { text?: unknown; duration?: unknown };
    const texto = typeof datos.text === 'string' ? datos.text.trim() : '';

    /*
      Un audio con ruido y nada dicho vuelve vacío. No es un error del sistema,
      pero tampoco sirve: mejor decirlo que abrir una importación de cero items.
    */
    if (!texto) {
      throw new ErrorDeTranscripcion(
        'No se entendió nada en el audio. Probá grabándolo de nuevo.',
        'sin_texto',
        false,
      );
    }

    return {
      texto,
      proveedor: nombre,
      segundos: typeof datos.duration === 'number' ? datos.duration : 0,
    };
  };
}

// ──────────────────────────────────────────────────────────── Gemini

export const MODELO_GEMINI_VOZ = 'gemini-2.5-flash';

/*
  Gemini manda el audio adentro del JSON, en base64, y ahí hay un límite de
  20 MB por pedido. Base64 agranda los bytes un tercio, así que el audio crudo
  tiene que entrar en unos 14 MB para no pasarse.

  Es más chico que TAMANO_MAXIMO, y por eso se chequea aparte: un audio de 20 MB
  es válido para la interfaz y no entra por este camino. Nota de voz de
  WhatsApp de media hora, aproximadamente.
*/
export const MAXIMO_EN_LINEA = 14 * 1024 * 1024;

/*
  Lo que lo separa de Whisper: Gemini no es un modelo de voz, es un modelo de
  lenguaje que además escucha. Eso trae dos cosas que Whisper no tiene.

  Una buena: entiende el contexto, así que la pista del oficio pesa más.

  Una que hay que atajar: puede contestar en vez de transcribir. "Claro, acá va
  la transcripción:" seguido del texto. Por eso la instrucción es tan
  insistente con que devuelva solo lo dicho, y por eso abajo se limpian los
  preámbulos que igual se le escapan.
*/
const INSTRUCCION =
  'Transcribí el audio palabra por palabra, en castellano rioplatense.\n\n' +
  PISTA +
  '\n\nDevolvé ÚNICAMENTE lo que se dice. Nada de introducciones, comentarios, ' +
  'comillas, ni explicaciones. Si no se entiende nada, devolvé una línea vacía. ' +
  'No inventes ni completes lo que no se escucha.';

/* Lo que a veces antepone igual, a pesar de la instrucción. */
/*
  Lo que a veces antepone igual, a pesar de la instrucción.

  Pide DOS cosas juntas: que diga "transcripción" y que termine en dos
  puntos. Las dos, porque con una sola se come texto de verdad: "acá está
  la viga mal puesta" empieza igual que "acá está la transcripción:" y es
  algo que alguien dijo en la obra. Los dos puntos son los que separan al
  que anuncia del que describe.
*/
const PREAMBULOS =
  /^\s*(?:(?:aqu[íi]|ac[áa])\s+(?:est[áa]|tienes|ten[ée]s|va|te dejo|le dejo)\s+)?(?:la\s+)?transcripci[óo]n(?:\s+(?:completa|del?\s+audio|de lo que se dice))?\s*:\s*/i;

export interface OpcionesDeGeminiVoz {
  apiKey: string;
  modelo?: string;
  url?: string;
  nombre?: string;
  fetch?: typeof globalThis.fetch;
}

export function transcriptorDeGemini(opciones: OpcionesDeGeminiVoz): Transcriptor {
  const modelo = opciones.modelo ?? MODELO_GEMINI_VOZ;
  const url =
    opciones.url ?? `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`;
  const nombre = opciones.nombre ?? `gemini/${modelo}`;
  const hacerFetch = opciones.fetch ?? globalThis.fetch;

  return async (audio, mime) => {
    revisarAudio(audio, mime);

    if (audio.byteLength > MAXIMO_EN_LINEA) {
      throw new ErrorDeTranscripcion(
        'El audio es muy largo para transcribir de una. Grabalo en partes.',
        'audio_muy_grande',
        false,
      );
    }

    const cuerpo = {
      system_instruction: { parts: [{ text: INSTRUCCION }] },
      contents: [
        {
          role: 'user',
          // El mime va sin sus parámetros: "audio/ogg", no "audio/ogg; codecs=opus".
          parts: [{ inline_data: { mime_type: mime.split(';')[0]!.trim(), data: aBase64(audio) } }],
        },
      ],
      // Transcribir no es escribir: nada de variedad, siempre lo mismo.
      generationConfig: { temperature: 0 },
    };

    let respuesta: Response;
    try {
      respuesta = await hacerFetch(url, {
        method: 'POST',
        // La clave va en el header, no en la URL: en la URL queda en los logs.
        headers: { 'content-type': 'application/json', 'x-goog-api-key': opciones.apiKey },
        body: JSON.stringify(cuerpo),
      });
    } catch {
      throw new ErrorDeTranscripcion(
        'No pudimos conectarnos para transcribir. Probá de nuevo.',
        'sin_conexion',
        true,
      );
    }

    if (!respuesta.ok) {
      const reintentable = respuesta.status === 429 || respuesta.status >= 500;
      throw new ErrorDeTranscripcion(
        reintentable
          ? 'El servicio de transcripción está ocupado. Probá en un momento.'
          : 'No pudimos transcribir el audio.',
        `http_${respuesta.status}`,
        reintentable,
      );
    }

    const datos = (await respuesta.json()) as GeminiRespuesta;

    /*
      Un modelo de lenguaje puede cortar antes de terminar, y eso llega con
      HTTP 200. Hay que mirar por qué paró ANTES de leer el texto: un
      MAX_TOKENS devuelve media transcripción que parece entera.
    */
    const candidato = datos.candidates?.[0];
    const razon = candidato?.finishReason;
    if (razon && razon !== 'STOP') {
      throw new ErrorDeTranscripcion(
        razon === 'MAX_TOKENS'
          ? 'El audio es muy largo. Grabalo en partes.'
          : 'No pudimos transcribir el audio.',
        `corte_${razon.toLowerCase()}`,
        false,
      );
    }
    if (datos.promptFeedback?.blockReason) {
      throw new ErrorDeTranscripcion(
        'No pudimos transcribir el audio.',
        `bloqueado_${datos.promptFeedback.blockReason.toLowerCase()}`,
        false,
      );
    }

    const crudo = candidato?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    const texto = crudo.trim().replace(PREAMBULOS, '').trim();

    if (!texto) {
      throw new ErrorDeTranscripcion(
        'No se entendió nada en el audio. Probá grabándolo de nuevo.',
        'sin_texto',
        false,
      );
    }

    /*
      Gemini no dice cuánto duraba el audio. Va en cero, que es lo que ya
      significaba "no lo sabemos" para el de Groq cuando no venía.
    */
    return { texto, proveedor: nombre, segundos: 0 };
  };
}

interface GeminiRespuesta {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    finishReason?: string;
  }>;
  promptFeedback?: { blockReason?: string };
}

/* Sin Buffer: esto también corre en el navegador y en el runtime de Vercel. */
function aBase64(bytes: Uint8Array): string {
  let binario = '';
  const trozo = 0x8000; // De a pedazos: pasarle 25 MB de una a fromCharCode revienta la pila.
  for (let i = 0; i < bytes.length; i += trozo) {
    binario += String.fromCharCode(...bytes.subarray(i, i + trozo));
  }
  return btoa(binario);
}
