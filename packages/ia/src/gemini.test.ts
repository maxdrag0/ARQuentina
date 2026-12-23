import { describe, it, expect, vi } from 'vitest';
import { RUBROS_BASE, esquemaDeSalida, type Rubro } from '@arquentina/core';
import { ErrorDeImportacion } from './claude';
import {
  MODELO_GEMINI_TEXTO,
  aEsquemaDeGemini,
  costoEnDolaresGemini,
  interpreteDeGemini,
} from './gemini';

const rubros: Rubro[] = RUBROS_BASE.map((r, i) => ({
  id: `r-${i}`,
  obraId: null,
  nombre: r.nombre,
  orden: r.orden,
}));

/** Un fetch de mentira. Nada de red, nada de clave de verdad. */
const fetchQueDevuelve = (datos: unknown, status = 200) =>
  vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => datos,
  } as Response);

/** Una respuesta de Gemini bien formada, con los items que se le pasen. */
const respondeCon = (items: unknown, finishReason = 'STOP') =>
  fetchQueDevuelve({
    candidates: [
      { content: { parts: [{ text: JSON.stringify({ items }) }] }, finishReason },
    ],
    usageMetadata: {
      promptTokenCount: 1200,
      candidatesTokenCount: 300,
      cachedContentTokenCount: 0,
    },
  });

const conGemini = (f: ReturnType<typeof vi.fn>) =>
  interpreteDeGemini({ apiKey: 'test', fetch: f as unknown as typeof fetch });

const pedir = (
  f: ReturnType<typeof vi.fn>,
  texto: string,
  clase: 'tareas' | 'materiales' = 'tareas',
) => conGemini(f)({ clase, rubros, texto });

/** El cuerpo que se mandó en la llamada número `n`. */
const cuerpoDe = (f: ReturnType<typeof vi.fn>, n = 0) =>
  JSON.parse(String((f.mock.calls[n]![1] as RequestInit).body));

// ─────────────────────────────────────────── el traductor de esquema

describe('traducir el esquema a lo que entiende Gemini', () => {
  /*
    Gemini habla OpenAPI 3.0, no JSON Schema. Si se le manda el esquema tal
    cual, rechaza el pedido entero y no se entiende por qué.
  */
  it('convierte los campos que pueden venir vacíos', () => {
    const r = aEsquemaDeGemini({ type: ['string', 'null'] }) as Record<string, unknown>;
    expect(r).toEqual({ type: 'string', nullable: true });
  });

  it('un campo obligatorio no queda marcado como vacío', () => {
    const r = aEsquemaDeGemini({ type: 'string' }) as Record<string, unknown>;
    expect(r).toEqual({ type: 'string' });
    expect(r.nullable).toBeUndefined();
  });

  it('saca additionalProperties, que Gemini no conoce', () => {
    const r = aEsquemaDeGemini({
      type: 'object',
      additionalProperties: false,
      properties: { a: { type: 'string' } },
    }) as Record<string, unknown>;
    expect(r).not.toHaveProperty('additionalProperties');
    expect(r.properties).toEqual({ a: { type: 'string' } });
  });

  it('entra hasta el fondo de un esquema anidado', () => {
    const r = aEsquemaDeGemini({
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: { cantidad: { type: ['number', 'null'] } },
          },
        },
      },
    }) as any;
    const cantidad = r.properties.items.items.properties.cantidad;
    expect(cantidad).toEqual({ type: 'number', nullable: true });
    expect(r.properties.items.items).not.toHaveProperty('additionalProperties');
  });

  it('no toca lo que ya está bien', () => {
    const r = aEsquemaDeGemini({ type: 'string', description: 'Qué es' });
    expect(r).toEqual({ type: 'string', description: 'Qué es' });
  });

  /*
    Lo que de verdad importa: el esquema que usamos todos los días tiene que
    salir limpio del otro lado. Si queda un additionalProperties perdido en
    algún nivel, Gemini rechaza y se descubre en producción.
  */
  it('el esquema de verdad queda sin nada que Gemini rechace', () => {
    for (const clase of ['tareas', 'materiales'] as const) {
      const json = JSON.stringify(aEsquemaDeGemini(esquemaDeSalida(clase)));
      expect(json, clase).not.toContain('additionalProperties');
      // Un type en arreglo quedaría como ["string","null"] en el JSON.
      expect(json, clase).not.toMatch(/"type"\s*:\s*\[/);
    }
  });

  it('conserva qué campos son obligatorios', () => {
    const r = aEsquemaDeGemini(esquemaDeSalida('materiales')) as any;
    expect(r.properties.items.items.required).toContain('cantidad');
  });
});

// ─────────────────────────────────────────────────── la llamada

describe('interpretar con Gemini', () => {
  it('parte una lista y la revisa con el criterio de core', async () => {
    const f = respondeCon([
      { descripcion: 'Revocar el frente', rubro: 'Albañilería' },
      { descripcion: 'Cambiar el tablero', rubro: null },
    ]);
    const r = await pedir(f, 'revocar el frente, cambiar el tablero');
    expect(r.items).toHaveLength(2);
    expect(r.items[0]!.descripcion).toBe('Revocar el frente');
    expect(r.modelo).toBe(MODELO_GEMINI_TEXTO);
    expect(r.tokensEntrada).toBe(1200);
  });

  it('manda la clave en el header y no en la URL', async () => {
    const f = respondeCon([{ descripcion: 'Pintar', rubro: null }]);
    await pedir(f, 'pintar');
    const llamada = f.mock.calls[0]!;
    expect(String(llamada[0])).not.toContain('test');
    expect((llamada[1] as RequestInit).headers).toMatchObject({ 'x-goog-api-key': 'test' });
  });

  it('pide JSON con el esquema ya traducido', async () => {
    const f = respondeCon([{ descripcion: 'Pintar', rubro: null }]);
    await pedir(f, 'pintar');
    const cuerpo = cuerpoDe(f);
    expect(cuerpo.generationConfig.responseMimeType).toBe('application/json');
    expect(JSON.stringify(cuerpo.generationConfig.responseSchema)).not.toContain(
      'additionalProperties',
    );
    // Partir una lista no es escribir: siempre lo mismo.
    expect(cuerpo.generationConfig.temperature).toBe(0);
  });

  it('le pasa los rubros de la obra en las instrucciones', async () => {
    const f = respondeCon([{ descripcion: 'Pintar', rubro: null }]);
    await pedir(f, 'pintar');
    const cuerpo = cuerpoDe(f);
    expect(cuerpo.system_instruction.parts[0].text).toContain(RUBROS_BASE[0]!.nombre);
  });

  it('no gasta la llamada con un texto vacío', async () => {
    const f = respondeCon([]);
    await expect(pedir(f, '   ')).rejects.toMatchObject({ motivo: 'texto_vacio' });
    expect(f).not.toHaveBeenCalled();
  });

  it('no manda una lista imposible de larga', async () => {
    const f = respondeCon([]);
    await expect(pedir(f, 'a'.repeat(100_001))).rejects.toMatchObject({ motivo: 'texto_largo' });
    expect(f).not.toHaveBeenCalled();
  });

  /*
    Un corte llega con HTTP 200 y un JSON a la mitad. Si no se mira por qué
    paró, entran menos items de los que la persona escribió y nada avisa.
  */
  it('una respuesta cortada es un error, no media lista', async () => {
    const f = respondeCon([{ descripcion: 'Pintar', rubro: null }], 'MAX_TOKENS');
    await expect(pedir(f, 'una lista larga')).rejects.toMatchObject({
      motivo: 'corte_max_tokens',
    });
  });

  it('un JSON roto se puede reintentar', async () => {
    const f = fetchQueDevuelve({
      candidates: [{ content: { parts: [{ text: '{"items": [' }] }, finishReason: 'STOP' }],
    });
    await expect(pedir(f, 'pintar')).rejects.toMatchObject({
      motivo: 'json_invalido',
      reintentable: true,
    });
  });

  it('una respuesta con otra forma no se cuela', async () => {
    const f = fetchQueDevuelve({
      candidates: [{ content: { parts: [{ text: '{"otra_cosa": 1}' }] }, finishReason: 'STOP' }],
    });
    await expect(pedir(f, 'pintar')).rejects.toMatchObject({ motivo: 'forma_inesperada' });
  });

  it('el cupo agotado se reintenta, la clave mal no', async () => {
    await expect(pedir(fetchQueDevuelve({}, 429), 'pintar')).rejects.toMatchObject({ reintentable: true });
    await expect(pedir(fetchQueDevuelve({}, 403), 'pintar')).rejects.toMatchObject({ reintentable: false });
  });

  it('los errores son los mismos que los del otro proveedor', async () => {
    const e = await pedir(fetchQueDevuelve({}, 403), 'pintar').catch((x) => x);
    expect(e).toBeInstanceOf(ErrorDeImportacion);
  });

  it('en materiales pide cantidad y unidad', async () => {
    const f = respondeCon([
      { descripcion: 'Bolsas de cemento', rubro: 'Albañilería', cantidad: 10, unidad: 'bolsas' },
    ]);
    const r = await pedir(f, '10 bolsas de cemento', 'materiales');
    expect(r.items[0]!.cantidad).toBe(10);
  });
});

describe('lo que cuesta', () => {
  it('una interpretación normal cuesta menos de un centavo', () => {
    expect(costoEnDolaresGemini({ tokensEntrada: 1200, tokensSalida: 300 })).toBeLessThan(0.01);
  });

  it('sin tokens no cuesta nada', () => {
    expect(costoEnDolaresGemini({ tokensEntrada: 0, tokensSalida: 0 })).toBe(0);
  });
});

// ─────────────────────────────────────── leer un comprobante de una foto

import { lectorDeGemini } from './gemini';
import { IMAGEN_MAXIMA, ImagenInvalida } from './imagenes';

const foto = (bytes = 500_000) => new Uint8Array(bytes).fill(7);
const monedas = { principal: 'ARS', secundaria: 'USD', pais: 'AR' };
const hoy = new Date(2026, 11, 23);

const comprobanteCrudo = {
  comercio: 'Ferretería San Martín',
  total: 1815,
  moneda: 'ARS',
  fecha: '2026-12-23',
  numero: 'B 0003-00001234',
  rubro: 'Herrería',
  renglones: [
    { descripcion: 'Tornillos x5', importe: 1000 },
    { descripcion: 'Tuercas x5', importe: 500 },
  ],
};

const leeComprobante = (datos: unknown, finishReason = 'STOP') =>
  fetchQueDevuelve({
    candidates: [
      { content: { parts: [{ text: JSON.stringify(datos) }] }, finishReason },
    ],
    usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 200 },
  });

const leer = (f: ReturnType<typeof vi.fn>, imagen = foto(), mime = 'image/jpeg') =>
  lectorDeGemini({ apiKey: 'test', fetch: f as unknown as typeof fetch })({
    imagen, mime, rubros, monedas, hoy,
  });

describe('leer una factura de una foto', () => {
  it('propone un egreso con el total que se pagó', async () => {
    const r = await leer(leeComprobante(comprobanteCrudo));
    expect(r.egreso.concepto).toBe('Compra en Ferretería San Martín');
    expect(r.egreso.total).toBe(181500); // centavos
    expect(r.egreso.listoParaGuardar).toBe(true);
    expect(r.tokensEntrada).toBe(900);
  });

  /*
    Lo que justifica la función entera: en una factura A los renglones van en
    neto y el total lleva IVA. Si se cargaran los renglones, el libro quedaría
    21% corto en cada compra.
  */
  it('carga el total, nunca la suma de los renglones', async () => {
    const r = await leer(leeComprobante(comprobanteCrudo));
    expect(r.egreso.total).toBe(181500);
    expect(r.egreso.total).not.toBe(150000);
    expect(r.egreso.avisos.map((a) => a.motivo)).toContain('renglones_no_suman');
  });

  it('manda la foto y le pide JSON con el esquema traducido', async () => {
    const f = leeComprobante(comprobanteCrudo);
    await leer(f);
    const cuerpo = cuerpoDe(f);
    expect(cuerpo.contents[0].parts[0].inline_data.mime_type).toBe('image/jpeg');
    expect(cuerpo.contents[0].parts[0].inline_data.data.length).toBeGreaterThan(0);
    expect(cuerpo.generationConfig.responseMimeType).toBe('application/json');
    expect(cuerpo.generationConfig.temperature).toBe(0);
    expect(JSON.stringify(cuerpo.generationConfig.responseSchema))
      .not.toContain('additionalProperties');
  });

  it('le dice en las instrucciones que el total no se calcula sumando', async () => {
    const f = leeComprobante(comprobanteCrudo);
    await leer(f);
    const instrucciones = cuerpoDe(f).system_instruction.parts[0].text;
    expect(instrucciones).toContain('factura A');
    expect(instrucciones).toContain('Nunca lo calcules sumando renglones');
  });

  it('la clave va en el header, no en la URL', async () => {
    const f = leeComprobante(comprobanteCrudo);
    await leer(f);
    const llamada = f.mock.calls[0]!;
    expect(String(llamada[0])).not.toContain('test');
    expect((llamada[1] as RequestInit).headers).toMatchObject({ 'x-goog-api-key': 'test' });
  });

  it('una foto que no es comprobante no propone nada guardable', async () => {
    const r = await leer(leeComprobante({
      comercio: null, total: null, moneda: null, fecha: null,
      numero: null, rubro: null, renglones: [],
    }));
    expect(r.egreso.listoParaGuardar).toBe(false);
    expect(r.egreso.avisos.map((a) => a.motivo)).toContain('sin_total');
  });

  /*
    La IA puede devolver renglones en null en vez de una lista vacía. Se
    normaliza acá para que core reciba lo que su tipo promete.
  */
  it('aguanta que los renglones vengan en null', async () => {
    const r = await leer(leeComprobante({ ...comprobanteCrudo, renglones: null }));
    expect(r.egreso.renglones).toEqual([]);
    expect(r.egreso.listoParaGuardar).toBe(true);
  });

  it('no gasta la llamada con un formato que no se puede leer', async () => {
    const f = leeComprobante(comprobanteCrudo);
    await expect(leer(f, foto(), 'image/heic')).rejects.toBeInstanceOf(ImagenInvalida);
    await expect(leer(f, foto(), 'application/pdf')).rejects.toBeInstanceOf(ImagenInvalida);
    expect(f).not.toHaveBeenCalled();
  });

  it('no gasta la llamada con una foto que no entra', async () => {
    const f = leeComprobante(comprobanteCrudo);
    await expect(leer(f, foto(IMAGEN_MAXIMA + 1))).rejects.toBeInstanceOf(ImagenInvalida);
    expect(f).not.toHaveBeenCalled();
  });

  it('una respuesta cortada es un error, no medio comprobante', async () => {
    const f = leeComprobante(comprobanteCrudo, 'MAX_TOKENS');
    await expect(leer(f)).rejects.toMatchObject({ motivo: 'corte_max_tokens' });
  });

  it('un JSON roto se puede reintentar', async () => {
    const f = fetchQueDevuelve({
      candidates: [{ content: { parts: [{ text: '{"total":' }] }, finishReason: 'STOP' }],
    });
    await expect(leer(f)).rejects.toMatchObject({ motivo: 'json_invalido', reintentable: true });
  });

  it('guarda lo crudo para poder revisar un error después', async () => {
    const r = await leer(leeComprobante(comprobanteCrudo));
    expect(r.crudo.total).toBe(1815);
    expect(r.crudo.comercio).toBe('Ferretería San Martín');
  });
});
