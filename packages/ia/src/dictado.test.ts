import { describe, it, expect, vi } from 'vitest';
import { RUBROS_BASE, type ContextoDeObra, type Rubro } from '@arquentina/core';
import { ErrorDeImportacion } from './claude';
import {
  DICTADO_MAXIMO,
  instruccionesDeDictado,
  interpreteDeDictadoGemini,
} from './dictado';

const rubros: Rubro[] = RUBROS_BASE.map((r, i) => ({
  id: `r-${i}`,
  obraId: null,
  nombre: r.nombre,
  orden: r.orden,
}));

const contexto: ContextoDeObra = {
  rubros,
  monedaPrincipal: 'ARS',
  monedaSecundaria: 'USD',
  tareasAbiertas: [
    { id: 't1', descripcion: 'Colgar el espejo del baño' },
    { id: 't2', descripcion: 'Revocar la pared del living' },
  ],
  materialesPendientes: [{ id: 'm1', descripcion: 'Cemento' }],
};

/** Un fetch de mentira. Nada de red, nada de clave de verdad. */
const fetchQueDevuelve = (datos: unknown, status = 200) =>
  vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => datos,
  } as Response);

const respondeCon = (acciones: unknown, finishReason = 'STOP') =>
  fetchQueDevuelve({
    candidates: [
      { content: { parts: [{ text: JSON.stringify({ acciones }) }] }, finishReason },
    ],
    usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 120 },
  });

const conGemini = (f: ReturnType<typeof vi.fn>) =>
  interpreteDeDictadoGemini({ apiKey: 'test', fetch: f as unknown as typeof fetch });

describe('el dictado de una obra', () => {
  it('el ejemplo de Max, de punta a punta', async () => {
    const f = respondeCon([
      { clase: 'gasto', descripcion: 'Gasto de ferretería', monto: 1000, moneda: 'ARS', rubro: null, cantidad: null, unidad: null, numero: null },
      { clase: 'tarea_terminada', descripcion: null, monto: null, moneda: null, rubro: null, cantidad: null, unidad: null, numero: 1 },
    ]);

    const r = await conGemini(f)({
      texto: 'Pagamos un gasto de ferretería de mil y lo de colgar el espejo ya está hecho',
      contexto,
    });

    expect(r.acciones).toHaveLength(2);
    expect(r.acciones[0]!.clase).toBe('gasto');
    expect(r.acciones[0]!.monto).toBe(1000);
    expect(r.acciones[1]!.apunta?.id).toBe('t1');
    expect(r.tokensEntrada).toBe(900);
  });

  it('la clave va en el header, nunca en la URL', async () => {
    const f = respondeCon([]);
    await conGemini(f)({ texto: 'hola', contexto });

    const [url, opciones] = f.mock.calls[0] as [string, RequestInit];
    expect(url).not.toContain('test');
    expect((opciones.headers as Record<string, string>)['x-goog-api-key']).toBe('test');
  });

  it('el contexto de la obra viaja en las instrucciones, no en el mensaje', async () => {
    const f = respondeCon([]);
    await conGemini(f)({ texto: 'algo', contexto });

    const cuerpo = JSON.parse((f.mock.calls[0] as [string, RequestInit])[1].body as string);
    expect(cuerpo.system_instruction.parts[0].text).toContain('Colgar el espejo del baño');
    expect(cuerpo.contents[0].parts[0].text).toBe('algo');
    expect(cuerpo.generationConfig.temperature).toBe(0);
  });

  it('una lista vacía es una respuesta válida: no todo lo que se dice pide algo', async () => {
    const r = await conGemini(respondeCon([]))({ texto: 'buen día muchachos', contexto });
    expect(r.acciones).toEqual([]);
  });
});

describe('cuando sale mal', () => {
  it('un texto vacío ni llama', async () => {
    const f = respondeCon([]);
    await expect(conGemini(f)({ texto: '   ', contexto })).rejects.toThrow(ErrorDeImportacion);
    expect(f).not.toHaveBeenCalled();
  });

  it('un texto larguísimo ni llama', async () => {
    const f = respondeCon([]);
    await expect(
      conGemini(f)({ texto: 'x'.repeat(DICTADO_MAXIMO + 1), contexto }),
    ).rejects.toThrow(ErrorDeImportacion);
    expect(f).not.toHaveBeenCalled();
  });

  it('un corte por MAX_TOKENS no deja pasar media lista', async () => {
    const f = respondeCon([{ clase: 'gasto', descripcion: 'Algo', monto: 1 }], 'MAX_TOKENS');
    await expect(conGemini(f)({ texto: 'algo', contexto })).rejects.toMatchObject({
      motivo: 'corte_max_tokens',
      reintentable: false,
    });
  });

  it('un bloqueo por seguridad se distingue y se puede reintentar', async () => {
    const f = respondeCon([], 'SAFETY');
    await expect(conGemini(f)({ texto: 'algo', contexto })).rejects.toMatchObject({
      motivo: 'corte_safety',
      reintentable: true,
    });
  });

  it('un 429 se puede reintentar; un 400 no', async () => {
    await expect(
      conGemini(fetchQueDevuelve({}, 429))({ texto: 'a', contexto }),
    ).rejects.toMatchObject({ reintentable: true });

    await expect(
      conGemini(fetchQueDevuelve({}, 400))({ texto: 'a', contexto }),
    ).rejects.toMatchObject({ reintentable: false });
  });

  it('si se cae la red, lo dice en castellano', async () => {
    const f = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(conGemini(f)({ texto: 'a', contexto })).rejects.toMatchObject({
      motivo: 'sin_conexion',
    });
  });

  it('un JSON roto no revienta la pantalla', async () => {
    const f = fetchQueDevuelve({
      candidates: [{ content: { parts: [{ text: '{"acciones":' }] }, finishReason: 'STOP' }],
    });
    await expect(conGemini(f)({ texto: 'a', contexto })).rejects.toMatchObject({
      motivo: 'json_invalido',
    });
  });

  it('una respuesta con forma rara da lista vacía, no una excepción', async () => {
    const f = fetchQueDevuelve({
      candidates: [{ content: { parts: [{ text: '{"otra_cosa":[1,2]}' }] }, finishReason: 'STOP' }],
    });
    const r = await conGemini(f)({ texto: 'a', contexto });
    expect(r.acciones).toEqual([]);
  });
});

describe('las instrucciones', () => {
  it('numeran las tareas desde uno', () => {
    const t = instruccionesDeDictado(contexto);
    expect(t).toContain('1. Colgar el espejo del baño');
    expect(t).toContain('2. Revocar la pared del living');
  });

  it('dicen las dos monedas de la obra', () => {
    expect(instruccionesDeDictado(contexto)).toContain('ARS y USD');
  });

  it('una obra sin tareas lo dice en vez de dejar un hueco', () => {
    const t = instruccionesDeDictado({ ...contexto, tareasAbiertas: [] });
    expect(t).toContain('no tiene tareas pendientes');
  });

  it('explican la plata como se habla acá', () => {
    const t = instruccionesDeDictado(contexto);
    expect(t).toContain('Luca');
  });
});
