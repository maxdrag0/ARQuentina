'use server';

import { redirect } from 'next/navigation';
import {
  aCentavos,
  aDecimalSQL,
  configuracionValida,
  esMonedaConocida,
  limitesDe,
  monedaSugerida,
  montoEscribible,
  puedeCrearObra,
} from '@arquentina/core';
import { crearObra, cuantasAdministra, type TipoDeObra } from '@arquentina/db';
import { usuarioActual } from '@/lib/sesion';

export interface EstadoDelFormulario {
  error?: string;
  campo?: string;
}

const TIPOS: readonly TipoDeObra[] = ['refaccion', 'obra_nueva', 'edificio'];

const texto = (datos: FormData, campo: string) =>
  String(datos.get(campo) ?? '').trim();

/*
  Todo lo que decide se chequea acá, en el servidor. Lo del navegador es
  comodidad: cualquiera puede mandar un formulario a mano sin pasar por la
  pantalla, así que el límite de obras y las monedas no pueden vivir solo ahí.
*/
export async function crear(
  _previo: EstadoDelFormulario,
  datos: FormData,
): Promise<EstadoDelFormulario> {
  const usuario = await usuarioActual();
  if (!usuario) return { error: 'Tenés que entrar para crear una obra.' };

  const nombre = texto(datos, 'nombre');
  if (!nombre) return { error: 'Poné un nombre para la obra.', campo: 'nombre' };

  const direccion = texto(datos, 'direccion');
  if (!direccion) return { error: 'Falta la dirección.', campo: 'direccion' };

  const ciudad = texto(datos, 'ciudad');
  if (!ciudad) return { error: 'Falta la ciudad.', campo: 'ciudad' };

  const tipo = texto(datos, 'tipo') as TipoDeObra;
  if (!TIPOS.includes(tipo)) return { error: 'Elegí qué tipo de obra es.', campo: 'tipo' };

  const pais = texto(datos, 'pais').toUpperCase() || 'AR';
  const principal = texto(datos, 'monedaPrincipal').toUpperCase() || monedaSugerida(pais);
  const secundariaCruda = texto(datos, 'monedaSecundaria').toUpperCase();
  const secundaria = secundariaCruda === '' ? null : secundariaCruda;

  const monedas = configuracionValida(principal, secundaria);
  if (!monedas.ok) return { error: monedas.mensaje, campo: 'monedaSecundaria' };

  /*
    El límite se cuenta sobre lo que administra de verdad: las archivadas y las
    suspendidas por bajar de plan no ocupan lugar. Y el plan es el efectivo, no
    la columna: una cuenta de cortesía nunca vence, y un mes de prueba vencido
    vale como gratis aunque la columna siga diciendo 'pago'.
  */
  const plan = limitesDe(usuario, new Date());
  const puede = puedeCrearObra(plan, await cuantasAdministra(usuario.id));
  if (!puede.ok) return { error: puede.mensaje };

  const presupuestoPrincipal = leerMonto(datos, 'presupuestoPrincipal', principal);
  if ('error' in presupuestoPrincipal) return presupuestoPrincipal;

  const presupuestoSecundario = secundaria
    ? leerMonto(datos, 'presupuestoSecundario', secundaria)
    : { valor: null };
  if ('error' in presupuestoSecundario) return presupuestoSecundario;

  const id = await crearObra({
    nombre,
    tipo,
    direccion,
    ciudad,
    pais,
    monedaPrincipal: principal,
    monedaSecundaria: secundaria,
    presupuestoPrincipal: presupuestoPrincipal.valor,
    presupuestoSecundario: presupuestoSecundario.valor,
    creadaPor: usuario.id,
  });

  /*
    Si dijo que quiere cargar sus presupuestos, va derecho ahí. Preguntarlo acá
    y no después es lo que pidió Max: el momento en que alguien sabe lo que
    cuesta cada rubro es cuando está armando la obra, no tres pantallas más
    tarde. Y queda en el formulario, no en un cartel que haya que ir a buscar.
  */
  if (String(datos.get('cargarPresupuestos') ?? '') === 'si') {
    redirect(`/obras/${id}/presupuestos`);
  }
  redirect(`/obras/${id}`);
}

/*
  El presupuesto es opcional. Obligar a poner un número que todavía no se sabe
  solo consigue que pongan uno inventado, y el libro acepta sumar plata después
  —eso ya estaba pensado así—.
*/
function leerMonto(
  datos: FormData,
  campo: string,
  moneda: string,
): { valor: string | null } | EstadoDelFormulario & { error: string } {
  const crudo = texto(datos, campo);
  if (!crudo) return { valor: null };

  if (!esMonedaConocida(moneda)) {
    return { error: `No conocemos la moneda ${moneda}.`, campo };
  }

  const escribible = montoEscribible(crudo, moneda);
  if (!escribible.ok) return { error: escribible.mensaje, campo };

  let centavos: number;
  try {
    centavos = aCentavos(crudo, moneda);
  } catch {
    return { error: `"${crudo}" no es un monto.`, campo };
  }

  if (centavos < 0) {
    return { error: 'El presupuesto no puede ser negativo.', campo };
  }
  // Un presupuesto en cero es lo mismo que no cargarlo, y la base rechaza patas en cero.
  if (centavos === 0) return { valor: null };

  return { valor: aDecimalSQL(centavos, moneda) };
}
