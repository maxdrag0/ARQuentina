'use server';

import { revalidatePath } from 'next/cache';
import {
  DECIMALES_MAXIMOS_CANTIDAD,
  buscarUnidad,
  validarCantidad,
} from '@arquentina/core';
import {
  NoEsAdministrador,
  RubroAjeno,
  agregarMateriales,
  eliminarMaterial,
  marcarMaterial,
  obraPara,
} from '@arquentina/db';
import { usuarioActual } from '@/lib/sesion';

export interface Resultado {
  error?: string;
}

export interface EstadoDelFormulario extends Resultado {
  /*
    Lo que se había escrito. React resetea los campos cuando la acción termina,
    así que si no vuelve de acá, un error de una letra obliga a escribir todo de
    nuevo, parado en la obra y con una sola mano libre.
  */
  valores?: Valores;
  /* Sube en cada envío. El formulario lo usa de `key` para volver a montarse. */
  intento?: number;
}

interface Valores {
  descripcion: string;
  cantidad: string;
  unidad: string;
  rubroId: string;
}

/*
  Cada acción vuelve a preguntar si quien la pide es administrador de ESTA
  obra. No alcanza con que la pantalla no muestre el botón: una acción de
  servidor es una dirección a la que cualquiera puede escribir.

  La capa de datos lo revisa otra vez adentro del SQL. Dos veces a propósito:
  acá para poder decir algo con palabras, allá para que no haya forma de
  escribir en una obra ajena aunque esta función tuviera un error.
*/
async function comoAdmin(obraId: string) {
  const usuario = await usuarioActual();
  if (!usuario) return { error: 'Tenés que entrar.' } as const;

  const obra = await obraPara(obraId, usuario.id);
  if (!obra) return { error: 'No encontramos esta obra.' } as const;

  /*
    Decisión de Max: solo un administrador da un material por comprado. Lo que
    queda en "por comprar" es lo que alguien va a ir a buscar al corralón;
    sacarlo de la lista es decidir que nadie lo compre.
  */
  if (!obra.esAdmin) {
    return { error: 'Solo los administradores de la obra pueden hacer esto.' } as const;
  }
  return { usuarioId: usuario.id } as const;
}

export async function marcar(
  obraId: string,
  materialId: string,
  comprado: boolean,
): Promise<Resultado> {
  const quien = await comoAdmin(obraId);
  if ('error' in quien) return quien;

  const pudo = await marcarMaterial(materialId, obraId, quien.usuarioId, comprado);
  if (!pudo) return { error: 'No pudimos cambiar ese material.' };

  revalidatePath(`/obras/${obraId}/materiales`);
  return {};
}

export async function borrar(obraId: string, materialId: string): Promise<Resultado> {
  const quien = await comoAdmin(obraId);
  if ('error' in quien) return quien;

  const pudo = await eliminarMaterial(materialId, obraId, quien.usuarioId);
  if (!pudo) return { error: 'No pudimos eliminar ese material.' };

  revalidatePath(`/obras/${obraId}/materiales`);
  return {};
}

export async function agregar(
  previo: EstadoDelFormulario,
  datos: FormData,
): Promise<EstadoDelFormulario> {
  const intento = (previo.intento ?? 0) + 1;
  const valores: Valores = {
    descripcion: texto(datos, 'descripcion'),
    cantidad: texto(datos, 'cantidad'),
    unidad: texto(datos, 'unidad'),
    rubroId: texto(datos, 'rubroId'),
  };
  const malo = (error: string): EstadoDelFormulario => ({ error, valores, intento });

  const obraId = texto(datos, 'obraId');
  const quien = await comoAdmin(obraId);
  if ('error' in quien) return { ...quien, valores, intento };

  if (!valores.descripcion) return malo('Escribí qué hay que comprar.');
  if (valores.descripcion.length > 500) {
    return malo('Es muy largo. Cargalo como varios materiales.');
  }

  /*
    La unidad se guarda por código porque la columna apunta a la tabla
    `unidades`. Un texto libre del corralón del barrio lo acepta el bot, que
    primero lo pasa por `buscarUnidad`; acá el campo es una lista cerrada y si
    llega otra cosa es porque alguien armó el POST a mano.
  */
  let unidad: string | null = null;
  if (valores.unidad) {
    const conocida = buscarUnidad(valores.unidad);
    if (!conocida) return malo(`No conocemos la unidad "${valores.unidad}".`);
    unidad = conocida.codigo;
  }

  let cantidad: string | null = null;
  if (valores.cantidad) {
    const numero = aCantidad(valores.cantidad);
    if (numero === null) return malo(`"${valores.cantidad}" no es una cantidad.`);

    /*
      La columna es numeric(12,3). Sin este tope, pedir mil millones de bolsas
      explota en la base con un error de Postgres en vez de decir qué pasó.
    */
    if (numero > TOPE) return malo('Esa cantidad es demasiado grande. Revisala.');

    /*
      Cuántos decimales tienen sentido lo decide la unidad, no la pantalla:
      2,5 m³ de hormigón es una compra normal y 1,5 bolsas de cemento no existe.
      La misma regla corre en core, en el trigger de la base y en el bot.
    */
    const vale = validarCantidad(numero, unidad);
    if (!vale.ok) return malo(vale.mensaje);

    cantidad = numero.toFixed(DECIMALES_MAXIMOS_CANTIDAD);
  }

  // Una unidad sin cantidad no dice nada y deja la fila con un dato colgado.
  if (!cantidad) unidad = null;

  try {
    await agregarMateriales(obraId, quien.usuarioId, [
      {
        descripcion: valores.descripcion,
        rubroId: valores.rubroId || null,
        cantidad,
        unidad,
      },
    ]);
  } catch (e) {
    /*
      Los dos son cosas que la capa de datos sabe decir con palabras. Cualquier
      otra cosa es un problema nuestro y tiene que subir: mostrarla acá como si
      fuera culpa de quien carga tapa el error de verdad.
    */
    if (e instanceof NoEsAdministrador || e instanceof RubroAjeno) return malo(e.message);
    throw e;
  }

  revalidatePath(`/obras/${obraId}/materiales`);
  return { intento };
}

/** El tope de numeric(12,3): nueve dígitos enteros y tres decimales. */
const TOPE = 999_999_999;

const texto = (datos: FormData, campo: string) => String(datos.get(campo) ?? '').trim();

/*
  Como se escribe acá: el punto separa los miles y la coma los decimales.

  Tiene que leer igual que `decimalesDe` de core, porque es core el que después
  decide si la cantidad entra en la unidad. Si acá leyéramos "2.75" como 2,75 y
  allá como 275, la validación estaría mirando un número distinto del que se
  guarda. El formulario muestra en pantalla cómo quedó, así que la lectura no
  es una sorpresa.
*/
function aCantidad(crudo: string): number | null {
  if (!/^[\d.,]+$/.test(crudo)) return null;
  const numero = Number(crudo.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(numero) ? numero : null;
}
