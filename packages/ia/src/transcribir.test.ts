import { describe, it, expect, vi } from 'vitest';
import {
  BYTES_MINIMOS,
  ErrorDeTranscripcion,
  MODELO_VOZ,
  TAMANO_MAXIMO,
  extensionDe,
  revisarAudio,
  transcriptorDeGroq,
  transcriptorDeGemini,
  MAXIMO_EN_LINEA,
} from './transcribir';

const audio = (bytes = 50_000) => new Uint8Array(bytes).fill(7);

/** Un fetch de mentira. Nada de red, nada de clave de verdad. */
const fetchQueDevuelve = (datos: unknown, status = 200) =>
  vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => datos,
  } as Response);

const deGroq = (fetchFalso: ReturnType<typeof vi.fn>) =>
  transcriptorDeGroq({ apiKey: 'test', fetch: fetchFalso as unknown as typeof fetch });

describe('los formatos', () => {
  /* WhatsApp manda OGG con Opus, y el mime trae el codec pegado. */
  it('lee el mime de WhatsApp con sus parámetros', () => {
    expect(extensionDe('audio/ogg; codecs=opus')).toBe('ogg');
  });

  it('no le importan las mayúsculas ni los espacios', () => {
    expect(extensionDe('  AUDIO/MP4  ')).toBe('mp4');
  });

  it('acepta lo que graban los navegadores', () => {
    expect(extensionDe('audio/webm')).toBe('webm');
    expect(extensionDe('audio/x-m4a')).toBe('m4a');
  });

  it('rechaza lo que no sabe leer', () => {
    expect(() => extensionDe('video/mp4')).toThrow(ErrorDeTranscripcion);
    expect(() => extensionDe('')).toThrow(ErrorDeTranscripcion);
  });
});

describe('lo que ni se manda', () => {
  it('un audio enorme', () => {
    expect(() => revisarAudio(audio(TAMANO_MAXIMO + 1), 'audio/ogg')).toThrow(
      /muy largo/,
    );
  });

  /* Un toque sin querer al botón de grabar. */
  it('un audio de un toque', () => {
    expect(() => revisarAudio(audio(BYTES_MINIMOS - 1), 'audio/ogg')).toThrow(/muy corto/);
  });

  it('uno normal pasa', () => {
    expect(revisarAudio(audio(), 'audio/ogg')).toBe('ogg');
  });

  it('no gasta la llamada si el audio no sirve', async () => {
    const f = fetchQueDevuelve({ text: 'algo' });
    await expect(deGroq(f)(audio(10), 'audio/ogg')).rejects.toBeInstanceOf(ErrorDeTranscripcion);
    expect(f).not.toHaveBeenCalled();
  });
});

describe('la llamada', () => {
  it('manda el modelo, el idioma y la pista del oficio', async () => {
    const f = fetchQueDevuelve({ text: 'tres bolsas de pastina', duration: 4.2 });
    await deGroq(f)(audio(), 'audio/ogg; codecs=opus');

    const cuerpo = f.mock.calls[0]![1].body as FormData;
    expect(cuerpo.get('model')).toBe(MODELO_VOZ);
    /* Dejarlo adivinar el idioma transcribe peor el castellano rioplatense. */
    expect(cuerpo.get('language')).toBe('es');
    /* Sin la pista, "pastina" vuelve como "past inna". */
    expect(cuerpo.get('prompt')).toContain('pastina');
    expect(cuerpo.get('prompt')).toContain('membrana');
  });

  it('nombra el archivo con la extensión que corresponde', async () => {
    const f = fetchQueDevuelve({ text: 'hola', duration: 1 });
    await deGroq(f)(audio(), 'audio/ogg; codecs=opus');
    const archivo = (f.mock.calls[0]![1].body as FormData).get('file') as File;
    expect(archivo.name).toBe('audio.ogg');
  });

  it('manda la clave en el encabezado y no en la URL', async () => {
    const f = fetchQueDevuelve({ text: 'hola', duration: 1 });
    await deGroq(f)(audio(), 'audio/ogg');
    const [url, opciones] = f.mock.calls[0]!;
    expect(opciones.headers.Authorization).toBe('Bearer test');
    expect(String(url)).not.toContain('test');
  });

  it('devuelve el texto, el proveedor y la duración', async () => {
    const f = fetchQueDevuelve({ text: '  tres bolsas de pastina  ', duration: 4.2 });
    const r = await deGroq(f)(audio(), 'audio/ogg');
    expect(r.texto).toBe('tres bolsas de pastina');
    expect(r.proveedor).toBe(`groq/${MODELO_VOZ}`);
    expect(r.segundos).toBe(4.2);
  });

  /*
    El proveedor se guarda con cada importación. Si uno empieza a transcribir
    mal, es la única forma de darse cuenta mirando los datos.
  */
  it('se puede apuntar a otro proveedor compatible', async () => {
    const f = fetchQueDevuelve({ text: 'hola', duration: 1 });
    const t = transcriptorDeGroq({
      apiKey: 'k',
      url: 'https://otro.ejemplo/v1/audio/transcriptions',
      nombre: 'otro/whisper',
      fetch: f as unknown as typeof fetch,
    });
    const r = await t(audio(), 'audio/ogg');
    expect(f.mock.calls[0]![0]).toBe('https://otro.ejemplo/v1/audio/transcriptions');
    expect(r.proveedor).toBe('otro/whisper');
  });
});

describe('cuando algo sale mal', () => {
  it('el cupo agotado se reintenta', async () => {
    await expect(deGroq(fetchQueDevuelve({}, 429))(audio(), 'audio/ogg')).rejects.toMatchObject({
      motivo: 'http_429',
      reintentable: true,
    });
  });

  it('un problema del proveedor se reintenta', async () => {
    await expect(deGroq(fetchQueDevuelve({}, 503))(audio(), 'audio/ogg')).rejects.toMatchObject({
      reintentable: true,
    });
  });

  /* Clave mal puesta: reintentar lo mismo da lo mismo. */
  it('una clave mal no se reintenta', async () => {
    await expect(deGroq(fetchQueDevuelve({}, 401))(audio(), 'audio/ogg')).rejects.toMatchObject({
      motivo: 'http_401',
      reintentable: false,
    });
  });

  it('la red caída se reintenta', async () => {
    const f = vi.fn().mockRejectedValue(new Error('ECONNRESET'));
    await expect(deGroq(f)(audio(), 'audio/ogg')).rejects.toMatchObject({
      motivo: 'sin_conexion',
      reintentable: true,
    });
  });

  /*
    Ruido de obra y nadie hablando vuelve vacío. No es un error del sistema,
    pero abrir una importación de cero items es peor que decirlo.
  */
  it('un audio sin nada dicho avisa en vez de devolver vacío', async () => {
    await expect(
      deGroq(fetchQueDevuelve({ text: '   ', duration: 3 }))(audio(), 'audio/ogg'),
    ).rejects.toMatchObject({ motivo: 'sin_texto' });
  });

  it('si no viene la duración no se inventa', async () => {
    const r = await deGroq(fetchQueDevuelve({ text: 'hola' }))(audio(), 'audio/ogg');
    expect(r.segundos).toBe(0);
  });
});

// ──────────────────────────────────────────────────────────── Gemini

/** Una respuesta de Gemini de mentira. */
const comoGemini = (texto: string, finishReason = 'STOP') =>
  fetchQueDevuelve({
    candidates: [{ content: { parts: [{ text: texto }] }, finishReason }],
  });

const deGemini = (fetchFalso: ReturnType<typeof vi.fn>) =>
  transcriptorDeGemini({ apiKey: 'test', fetch: fetchFalso as unknown as typeof fetch });

describe('transcribir con Gemini', () => {
  it('devuelve lo dicho y de qué proveedor salió', async () => {
    const f = comoGemini('tres bolsas de pastina y dos de cemento');
    const r = await deGemini(f)(audio(), 'audio/ogg');
    expect(r.texto).toBe('tres bolsas de pastina y dos de cemento');
    expect(r.proveedor).toBe('gemini/gemini-2.5-flash');
  });

  it('manda la clave en el header y no en la URL', async () => {
    const f = comoGemini('hola');
    await deGemini(f)(audio(), 'audio/ogg');
    const [url, opciones] = f.mock.calls[0]!;
    // En la URL quedaría escrita en los logs de cualquiera que esté en el medio.
    expect(String(url)).not.toContain('test');
    expect((opciones as RequestInit).headers).toMatchObject({ 'x-goog-api-key': 'test' });
  });

  it('manda la pista del oficio y pide solo la transcripción', async () => {
    const f = comoGemini('hola');
    await deGemini(f)(audio(), 'audio/ogg');
    const cuerpo = JSON.parse(String((f.mock.calls[0]![1] as RequestInit).body));
    const instruccion = cuerpo.system_instruction.parts[0].text;
    expect(instruccion).toContain('pastina');
    expect(instruccion).toContain('ÚNICAMENTE');
    // Transcribir no es escribir: siempre lo mismo.
    expect(cuerpo.generationConfig.temperature).toBe(0);
  });

  it('le saca los parámetros al mime de WhatsApp', async () => {
    const f = comoGemini('hola');
    await deGemini(f)(audio(), 'audio/ogg; codecs=opus');
    const cuerpo = JSON.parse(String((f.mock.calls[0]![1] as RequestInit).body));
    expect(cuerpo.contents[0].parts[0].inline_data.mime_type).toBe('audio/ogg');
  });

  /*
    Lo que un modelo de voz no hace y uno de lenguaje sí: contestar en vez de
    transcribir. Si no se limpia, "Acá va la transcripción:" termina siendo
    una tarea de la obra.
  */
  it('le saca el preámbulo cuando contesta en vez de transcribir', async () => {
    for (const preambulo of [
      'Acá va la transcripción: ',
      'Aquí está la transcripción:\n',
      'Transcripción: ',
    ]) {
      const f = comoGemini(`${preambulo}comprar diez bolsas de cal`);
      const r = await deGemini(f)(audio(), 'audio/ogg');
      expect(r.texto, preambulo).toBe('comprar diez bolsas de cal');
    }
  });

  it('no le come texto a lo que sí es una transcripción', async () => {
    const f = comoGemini('acá está la viga mal puesta');
    const r = await deGemini(f)(audio(), 'audio/ogg');
    expect(r.texto).toBe('acá está la viga mal puesta');
  });

  /*
    Un corte llega con HTTP 200. Si se lee el texto sin mirar por qué paró,
    media transcripción entra a la obra como si estuviera entera.
  */
  it('un audio cortado por largo es un error, no media transcripción', async () => {
    const f = comoGemini('comprar diez bolsas de', 'MAX_TOKENS');
    await expect(deGemini(f)(audio(), 'audio/ogg')).rejects.toMatchObject({
      motivo: 'corte_max_tokens',
    });
  });

  it('un audio bloqueado es un error', async () => {
    const f = fetchQueDevuelve({ promptFeedback: { blockReason: 'SAFETY' } });
    await expect(deGemini(f)(audio(), 'audio/ogg')).rejects.toMatchObject({
      motivo: 'bloqueado_safety',
    });
  });

  it('un audio sin nada dicho avisa, no abre una importación vacía', async () => {
    const f = comoGemini('   ');
    await expect(deGemini(f)(audio(), 'audio/ogg')).rejects.toMatchObject({
      motivo: 'sin_texto',
      reintentable: false,
    });
  });

  it('el cupo agotado se reintenta, la clave mal no', async () => {
    const lleno = fetchQueDevuelve({}, 429);
    await expect(deGemini(lleno)(audio(), 'audio/ogg')).rejects.toMatchObject({
      reintentable: true,
    });
    const malaClave = fetchQueDevuelve({}, 403);
    await expect(deGemini(malaClave)(audio(), 'audio/ogg')).rejects.toMatchObject({
      reintentable: false,
    });
  });

  /*
    El audio viaja en base64 adentro del JSON, y eso lo agranda un tercio. Un
    audio que la interfaz acepta puede no entrar por este camino.
  */
  it('un audio que no entra en el pedido se rechaza sin gastar la llamada', async () => {
    const f = comoGemini('hola');
    const enorme = new Uint8Array(MAXIMO_EN_LINEA + 1);
    await expect(deGemini(f)(enorme, 'audio/ogg')).rejects.toMatchObject({
      motivo: 'audio_muy_grande',
    });
    expect(f).not.toHaveBeenCalled();
  });

  it('el límite del pedido es más chico que el de la interfaz', () => {
    expect(MAXIMO_EN_LINEA).toBeLessThan(TAMANO_MAXIMO);
  });

  /*
    Los dos proveedores tienen que ser intercambiables de verdad: mismo tipo,
    mismos errores, misma forma de respuesta. Si no, cambiar de uno a otro
    rompe a quien los llama.
  */
  it('los dos proveedores devuelven lo mismo', async () => {
    const gemini = await deGemini(comoGemini('tres bolsas'))(audio(), 'audio/ogg');
    const groq = await deGroq(fetchQueDevuelve({ text: 'tres bolsas', duration: 2 }))(
      audio(),
      'audio/ogg',
    );
    expect(Object.keys(gemini).sort()).toEqual(Object.keys(groq).sort());
    expect(gemini.texto).toBe(groq.texto);
  });
});
