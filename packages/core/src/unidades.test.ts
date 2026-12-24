import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  UNIDADES,
  buscarUnidad,
  escribirCantidad,
  normalizarUnidad,
  revisarCantidadEscrita,
  sePideEntera,
  validarCantidad,
} from './unidades';
import { validarMaterial } from './obra';

describe('reconocer la unidad', () => {
  it.each([
    ['bolsa', 'bolsa'], ['bolsas', 'bolsa'], ['Bolsas', 'bolsa'],
    ['m2', 'm2'], ['m²', 'm2'], ['M²', 'm2'], ['metros cuadrados', 'm2'],
    ['m3', 'm3'], ['m³', 'm3'], ['metros cúbicos', 'm3'],
    ['kg', 'kg'], ['kgs', 'kg'], ['kilos', 'kg'],
    ['tn', 'tn'], ['toneladas', 'tn'],
    ['u', 'unidad'], ['un', 'unidad'], ['unidades', 'unidad'],
    ['caño', 'cano'], ['caños', 'cano'],
    ['lts', 'l'], ['litros', 'l'],
    ['jornal', 'dia'],
  ])('«%s» es %s', (escrito, codigo) => {
    expect(buscarUnidad(escrito)?.codigo).toBe(codigo);
  });

  /*
    El error caro: si «m²» quedara en «m», pedir 12 m² de cerámico se
    entendería como 12 metros lineales. Por eso el supraíndice se pasa a número
    antes de limpiar el texto.
  */
  it('m² no se confunde con m', () => {
    expect(normalizarUnidad('m²')).toBe('m2');
    expect(normalizarUnidad('m³')).toBe('m3');
    expect(buscarUnidad('m²')?.codigo).toBe('m2');
    expect(buscarUnidad('m')?.codigo).toBe('m');
  });

  it('una unidad que no conocemos devuelve null, sin romper', () => {
    expect(buscarUnidad('cajón de manzanas')).toBe(null);
    expect(buscarUnidad('')).toBe(null);
    expect(buscarUnidad(null)).toBe(null);
  });
});

describe('se puede pedir 1,5 o no', () => {
  /*
    La pregunta que arrancó esto: nadie compra media bolsa de cemento, pero
    2,5 m³ de hormigón es la compra más común de una obra.
  */
  it('bolsas no: avisa y dice a cuánto redondear', () => {
    const r = validarCantidad(1.5, 'bolsas');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motivo).toBe('se_pide_entera');
    expect(r.mensaje).toContain('Bolsas');
    expect(r.mensaje).toContain('2');
  });

  it('metros cúbicos sí', () => {
    expect(validarCantidad(2.5, 'm3').ok).toBe(true);
    expect(validarCantidad(2.75, 'm³').ok).toBe(true);
    expect(validarCantidad(12.75, 'm2').ok).toBe(true);
  });

  it('el hormigón llega a tres decimales, la plata no', () => {
    expect(validarCantidad(2.125, 'm3').ok).toBe(true);
    expect(validarCantidad(1.25, 'tn').ok).toBe(true);
    expect(validarCantidad(1.125, 'tn').ok).toBe(true);
  });

  it('pero cuatro no, en ninguna unidad', () => {
    const r = validarCantidad(2.1255, 'm3');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motivo).toBe('demasiados_decimales');
  });

  it('los metros cuadrados paran en dos', () => {
    const r = validarCantidad(12.755, 'm2');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.mensaje).toContain('metros cuadrados');
    expect(r.mensaje).toContain('2');
  });

  it.each(['bolsa', 'chapa', 'caño', 'placa', 'juego', 'millar', 'rollo', 'balde', 'viaje'])(
    '«%s» se pide entera',
    (escrita) => {
      expect(validarCantidad(3, escrita).ok).toBe(true);
      expect(validarCantidad(3.5, escrita).ok).toBe(false);
    },
  );

  it('una unidad desconocida no bloquea: puede ser la del corralón del barrio', () => {
    expect(validarCantidad(1.5, 'cajones').ok).toBe(true);
    expect(validarCantidad(1.555, 'cajones').ok).toBe(true);
    expect(validarCantidad(1.5555, 'cajones').ok).toBe(false);
  });

  it('sin unidad tampoco bloquea', () => {
    expect(validarCantidad(1.5).ok).toBe(true);
    expect(validarCantidad(1.5, null).ok).toBe(true);
  });

  it('cero, negativo y basura no son cantidades', () => {
    expect(validarCantidad(0, 'm3').ok).toBe(false);
    expect(validarCantidad(-2, 'm3').ok).toBe(false);
    expect(validarCantidad(NaN, 'm3').ok).toBe(false);
    expect(validarCantidad(Infinity, 'm3').ok).toBe(false);
  });
});

describe('cómo se escribe en la lista y en el WhatsApp', () => {
  it('usa la abreviatura para lo que se mide', () => {
    expect(escribirCantidad(2.5, 'm3')).toBe('2,5 m³');
    expect(escribirCantidad(12.75, 'm2')).toBe('12,75 m²');
    expect(escribirCantidad(1.25, 'tn')).toBe('1,25 tn');
  });

  it('usa singular o plural para lo que se cuenta', () => {
    expect(escribirCantidad(3, 'bolsas')).toBe('3 bolsas');
    expect(escribirCantidad(1, 'bolsa')).toBe('1 bolsa');
    expect(escribirCantidad(1, 'cano')).toBe('1 caño');
    expect(escribirCantidad(4, 'caños')).toBe('4 caños');
  });

  it('no muestra decimales de más', () => {
    expect(escribirCantidad(3, 'm3')).toBe('3 m³');
    expect(escribirCantidad(2.5, 'm2')).toBe('2,5 m²');
  });

  it('una unidad que no conocemos sale tal cual', () => {
    expect(escribirCantidad(2, 'cajones')).toBe('2 cajones');
    expect(escribirCantidad(2)).toBe('2');
  });
});

describe('el material usa todo esto', () => {
  it('1,5 bolsas no entra', () => {
    const r = validarMaterial({ descripcion: 'Cemento', cantidad: 1.5, unidad: 'bolsas' });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motivo).toBe('se_pide_entera');
  });

  it('2,5 m³ de hormigón sí', () => {
    expect(validarMaterial({ descripcion: 'Hormigón H21', cantidad: 2.5, unidad: 'm3' }).ok).toBe(true);
  });

  it('sigue valiendo «arena, la que haga falta»', () => {
    expect(validarMaterial({ descripcion: 'Arena', cantidad: null, unidad: null }).ok).toBe(true);
  });
});

describe('las unidades no se separan del SQL', () => {
  it('coinciden con las que inserta la migración', () => {
    const sql = readFileSync(
      fileURLToPath(new URL('../../db/migraciones/001-inicial.sql', import.meta.url)),
      'utf8',
    );
    const bloque = sql.slice(sql.indexOf('insert into unidades'), sql.indexOf('create table usuarios'));
    const delSql = [...bloque.matchAll(/\('([^']+)', '([^']+)', '([^']+)', '([^']+)', (\d)\)/g)].map((m) => ({
      codigo: m[1]!,
      decimales: Number(m[5]),
    }));
    expect(delSql.length).toBe(UNIDADES.length);
    expect(delSql).toEqual(UNIDADES.map((x) => ({ codigo: x.codigo, decimales: x.decimales })));
  });

  it('ninguna unidad pasa de tres decimales', () => {
    for (const x of UNIDADES) expect(x.decimales, x.codigo).toBeLessThanOrEqual(3);
  });

  it('las que se piden enteras declaran cero', () => {
    for (const x of UNIDADES) {
      expect(sePideEntera(x), x.codigo).toBe(x.decimales === 0);
    }
  });
});

describe('revisarCantidadEscrita', () => {
  it('no se queja de un campo vacío: la cantidad es opcional', () => {
    expect(revisarCantidadEscrita('', 'bolsa')).toBeNull();
    expect(revisarCantidadEscrita('   ', 'm3')).toBeNull();
  });

  it('lee el punto como separador de miles, no de decimales', () => {
    /*
      Esta es la que importa. "2.75" en castellano es doscientos setenta y
      cinco. Si se leyera como 2,75, pedir cerámico escribiendo con punto
      traería cien veces menos material del que se quiso.
    */
    expect(revisarCantidadEscrita('2.75', 'm2')?.numero).toBe(275);
    expect(revisarCantidadEscrita('2,75', 'm2')?.numero).toBe(2.75);
    expect(revisarCantidadEscrita('1.250', 'tn')?.numero).toBe(1250);
  });

  it('rechaza lo que no es un número', () => {
    const r = revisarCantidadEscrita('dos bolsas', 'bolsa');
    expect(r?.ok).toBe(false);
    expect(r?.numero).toBeNull();
  });

  it('rechaza media bolsa y acepta medio metro cúbico', () => {
    expect(revisarCantidadEscrita('1,5', 'bolsa')?.ok).toBe(false);
    expect(revisarCantidadEscrita('2,5', 'm3')?.ok).toBe(true);
  });

  it('frena antes del tope de la columna', () => {
    expect(revisarCantidadEscrita('999999999', 'unidad')?.ok).toBe(true);
    expect(revisarCantidadEscrita('1000000000', 'unidad')?.ok).toBe(false);
  });

  it('cuenta cómo quedó, para que no sea una sorpresa al guardar', () => {
    expect(revisarCantidadEscrita('3', 'bolsa')?.texto).toBe('Queda 3 bolsas.');
    expect(revisarCantidadEscrita('1', 'bolsa')?.texto).toBe('Queda 1 bolsa.');
    expect(revisarCantidadEscrita('2,5', 'm3')?.texto).toBe('Queda 2,5 m³.');
  });
});
