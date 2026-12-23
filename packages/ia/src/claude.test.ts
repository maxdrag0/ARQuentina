import { describe, it, expect, vi } from 'vitest';
import { RUBROS_BASE, type Rubro } from '@arquentina/core';
import {
  ESFUERZO,
  ErrorDeImportacion,
  MODELO,
  costoEnDolares,
  interpretar,
  type ClienteClaude,
} from './claude.js';

const rubros: Rubro[] = RUBROS_BASE.map((r, i) => ({
  id: `r-${i}`,
  obraId: null,
  nombre: r.nombre,
  orden: r.orden,
}));

/** Un cliente de mentira. Nada de red, nada de plata. */
const clienteQueDevuelve = (respuesta: unknown): { cliente: ClienteClaude; parse: ReturnType<typeof vi.fn> } => {
  const parse = vi.fn().mockResolvedValue(respuesta);
  return { cliente: { parse } as unknown as ClienteClaude, parse };
};

const respuestaOk = (items: unknown[], extra: Record<string, unknown> = {}) => ({
  stop_reason: 'end_turn',
  model: MODELO,
  parsed_output: { items },
  usage: { input_tokens: 1200, output_tokens: 300, cache_read_input_tokens: 0 },
  ...extra,
});

const pedido = { clase: 'tareas' as const, rubros, texto: 'cambiar la instalacion electrica' };

describe('la llamada', () => {
  it('usa el modelo y el esfuerzo que decidimos', async () => {
    const { cliente, parse } = clienteQueDevuelve(
      respuestaOk([{ descripcion: 'Cambiar la instalación eléctrica', rubro: 'Electricidad' }]),
    );
    await interpretar(pedido, cliente);

    const args = parse.mock.calls[0]![0];
    expect(args.model).toBe(MODELO);
    expect(args.output_config.effort).toBe(ESFUERZO);
  });

  /*
    Las instrucciones y los rubros no cambian entre llamadas. Sin el caché,
    cada importación de la misma obra paga el prompt entero de nuevo.
  */
  it('cachea las instrucciones', async () => {
    const { cliente, parse } = clienteQueDevuelve(respuestaOk([]));
    await interpretar({ ...pedido, texto: 'algo' }, cliente);

    const system = parse.mock.calls[0]![0].system;
    expect(system[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(system[0].text).toContain('Albañilería');
  });

  /*
    El texto del usuario va en `messages`, nunca pegado adentro del system.
    Si se pegara, cualquiera podría escribir instrucciones en su lista de
    tareas y cambiarle el comportamiento al modelo.

    El texto de prueba es raro a propósito: tiene que ser algo que no pueda
    aparecer en el prompt por casualidad.
  */
  it('manda el texto del usuario como mensaje, no como instrucción', async () => {
    const raro = 'arreglar el porton del garage de atras';
    const { cliente, parse } = clienteQueDevuelve(respuestaOk([]));
    await interpretar({ ...pedido, texto: raro }, cliente);

    const args = parse.mock.calls[0]![0];
    expect(args.messages).toEqual([{ role: 'user', content: raro }]);
    expect(args.system[0].text).not.toContain(raro);
  });

  it('pide el reintento automático si un clasificador rechaza', async () => {
    const { cliente, parse } = clienteQueDevuelve(respuestaOk([]));
    await interpretar(pedido, cliente);
    expect(parse.mock.calls[0]![0].fallbacks).toBe('default');
  });

  it('devuelve los items ya revisados', async () => {
    const { cliente } = clienteQueDevuelve(
      respuestaOk([
        { descripcion: 'Cambiar la instalación eléctrica', rubro: 'electrico' },
        { descripcion: 'Hablar con el cliente', rubro: null },
      ]),
    );
    const r = await interpretar(pedido, cliente);
    expect(r.items[0]!.rubro?.nombre).toBe('Electricidad');
    expect(r.items[1]!.avisos[0]!.motivo).toBe('sin_rubro');
  });

  it('guarda lo crudo para poder revisar un error después', async () => {
    const crudo = [{ descripcion: 'Pintar', rubro: 'pintor' }];
    const { cliente } = clienteQueDevuelve(respuestaOk(crudo));
    const r = await interpretar(pedido, cliente);
    expect(r.crudo.items).toEqual(crudo);
  });
});

describe('cuando algo sale mal', () => {
  /*
    En Opus 5.6 una salida estructurada puede terminar en
    `schema_enforcement_failed` con HTTP 200: la respuesta llega bien y adentro
    no sirve. Por eso se mira `stop_reason` ANTES que el contenido.
  */
  it('el formato inválido se puede reintentar', async () => {
    const { cliente } = clienteQueDevuelve({
      ...respuestaOk([]),
      stop_reason: 'schema_enforcement_failed',
    });
    await expect(interpretar(pedido, cliente)).rejects.toMatchObject({
      motivo: 'formato_invalido',
      reintentable: true,
    });
  });

  it('un rechazo no se reintenta y manda a cargar a mano', async () => {
    const { cliente } = clienteQueDevuelve({ ...respuestaOk([]), stop_reason: 'refusal' });
    await expect(interpretar(pedido, cliente)).rejects.toMatchObject({
      motivo: 'rechazado',
      reintentable: false,
    });
  });

  /*
    Si la salida se corta, los items que llegaron están incompletos. Devolver
    media lista sería peor que fallar: la persona confirmaría sin notar que
    faltan veinte.
  */
  it('una salida cortada falla en vez de devolver media lista', async () => {
    const { cliente } = clienteQueDevuelve({
      ...respuestaOk([{ descripcion: 'Algo', rubro: null }]),
      stop_reason: 'max_tokens',
    });
    await expect(interpretar(pedido, cliente)).rejects.toMatchObject({ motivo: 'salida_cortada' });
  });

  it('una respuesta sin items se puede reintentar', async () => {
    const { cliente } = clienteQueDevuelve({ ...respuestaOk([]), parsed_output: null });
    await expect(interpretar(pedido, cliente)).rejects.toMatchObject({
      motivo: 'sin_items',
      reintentable: true,
    });
  });

  it('una lista vacía de verdad no es un error', async () => {
    const { cliente } = clienteQueDevuelve(respuestaOk([]));
    const r = await interpretar(pedido, cliente);
    expect(r.items).toEqual([]);
  });
});

describe('lo que ni se manda', () => {
  it('texto vacío no gasta una llamada', async () => {
    const { cliente, parse } = clienteQueDevuelve(respuestaOk([]));
    await expect(interpretar({ ...pedido, texto: '   ' }, cliente)).rejects.toBeInstanceOf(
      ErrorDeImportacion,
    );
    expect(parse).not.toHaveBeenCalled();
  });

  it('un texto larguísimo tampoco', async () => {
    const { cliente, parse } = clienteQueDevuelve(respuestaOk([]));
    await expect(
      interpretar({ ...pedido, texto: 'a'.repeat(100_001) }, cliente),
    ).rejects.toMatchObject({ motivo: 'texto_largo' });
    expect(parse).not.toHaveBeenCalled();
  });
});

describe('el costo', () => {
  it('lo informa para guardarlo con la importación', async () => {
    const { cliente } = clienteQueDevuelve(
      respuestaOk([], { usage: { input_tokens: 1200, output_tokens: 300, cache_read_input_tokens: 800 } }),
    );
    const r = await interpretar(pedido, cliente);
    expect(r.tokensEntrada).toBe(1200);
    expect(r.tokensSalida).toBe(300);
    expect(r.tokensLeidosDeCache).toBe(800);
  });

  /*
    Una importación típica: unos 1.200 tokens de entrada y 300 de salida. Si
    esto se dispara, algo cambió en el prompt y conviene enterarse por un test
    y no por la factura.
  */
  it('una importación típica cuesta centavos', () => {
    const costo = costoEnDolares({ tokensEntrada: 1200, tokensSalida: 300, tokensLeidosDeCache: 0 });
    expect(costo).toBeCloseTo(0.0108, 4);
    expect(costo).toBeLessThan(0.02);
  });

  it('el caché abarata la segunda importación de la misma obra', () => {
    const sinCache = costoEnDolares({ tokensEntrada: 1200, tokensSalida: 300, tokensLeidosDeCache: 0 });
    const conCache = costoEnDolares({ tokensEntrada: 200, tokensSalida: 300, tokensLeidosDeCache: 1000 });
    expect(conCache).toBeLessThan(sinCache);
  });

  it('sin tokens no cuesta nada', () => {
    expect(costoEnDolares({ tokensEntrada: 0, tokensSalida: 0, tokensLeidosDeCache: 0 })).toBe(0);
  });
});
