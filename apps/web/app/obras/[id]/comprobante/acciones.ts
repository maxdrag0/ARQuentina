'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  CONCEPTO_MAXIMO,
  aCentavos,
  aDecimalSQL,
  limitesDe,
  montoEscribible,
  puedeInterpretar,
  type EgresoPropuesto,
} from '@arquentina/core';
import { ImagenInvalida, lectorDeGemini } from '@arquentina/ia';
import {
  NoEsAdministrador,
  crearMovimiento,
  interpretacionesDelMes,
  obraPara,
  registrarInterpretacion,
  rubrosPara,
} from '@arquentina/db';
import { usuarioActual } from '@/lib/sesion';

/** Lo máximo que puede pesar la foto de un comprobante. */
const PESO_MAXIMO_DE_FOTO = 8 * 1024 * 1024;

export interface EstadoDeLectura {
  error?: string;
  /* Lo que la IA propuso, para que la persona lo mire antes de confirmar. */
  egreso?: EgresoPropuesto;
}

export interface EstadoDeGuardado {
  error?: string;
  campo?: string;
}

/*
  Leer una factura de una foto.

  Esto NO guarda nada. Devuelve una propuesta para que la persona la mire.
  Nada entra a la obra sin que alguien diga que sí: una IA leyendo números de
  una foto arrugada se equivoca, y un egreso equivocado es un presupuesto que
  no cierra y nadie sabe por qué.
*/
export async function leer(
  _previo: EstadoDeLectura,
  datos: FormData,
): Promise<EstadoDeLectura> {
  const usuario = await usuarioActual();
  if (!usuario) return { error: 'Tenés que entrar.' };

  const obraId = String(datos.get('obraId') ?? '');
  const obra = await obraPara(obraId, usuario.id);
  if (!obra) return { error: 'No encontramos esta obra.' };
  if (!obra.esAdmin) {
    return { error: 'Solo los administradores de la obra pueden cargar egresos.' };
  }

  /*
    Leer una foto le cuesta plata a ARQuentina cada vez, igual que interpretar
    una lista escrita a mano, así que comparten el cupo del plan. Se mira antes
    de llamar porque después ya se pagó.
  */
  const puede = puedeInterpretar(
    limitesDe(usuario, new Date()),
    await interpretacionesDelMes(usuario.id),
  );
  if (!puede.ok) return { error: puede.mensaje };

  const clave = process.env.GEMINI_API_KEY;
  if (!clave) {
    /*
      Sin clave la función no existe, y decirlo así —en vez de un error
      genérico— es lo que distingue "falta configurar algo" de "se rompió".
    */
    return {
      error:
        'Falta configurar la clave de Gemini para leer fotos. Mientras tanto podés cargar el egreso a mano.',
    };
  }

  const archivo = datos.get('foto');
  if (!(archivo instanceof File) || archivo.size === 0) {
    return { error: 'Elegí una foto del comprobante.' };
  }
  /*
    El navegador ya la achica a unos 400 KB antes de subirla, así que esto no
    lo ve nadie usando la app. Está para el pedido armado a mano, que se saltea
    ese paso: Gemini cobra la imagen por resolución.
  */
  if (archivo.size > PESO_MAXIMO_DE_FOTO) {
    return { error: 'La foto pesa demasiado. Sacala de nuevo con menos resolución.' };
  }

  const imagen = new Uint8Array(await archivo.arrayBuffer());
  const rubros = await rubrosPara(obraId);

  await registrarInterpretacion({
    obraId,
    clase: 'materiales',
    origen: 'foto',
    textoCrudo: null,
    creadaPor: usuario.id,
    modelo: 'gemini',
  });

  try {
    const leido = await lectorDeGemini({ apiKey: clave })({
      imagen,
      mime: archivo.type,
      rubros,
      monedas: {
        principal: obra.monedaPrincipal,
        secundaria: obra.monedaSecundaria,
        pais: obra.pais,
      },
      hoy: new Date(),
    });
    return { egreso: leido.egreso };
  } catch (e) {
    if (e instanceof ImagenInvalida) return { error: e.message };
    if (e instanceof Error && 'motivo' in e) {
      return { error: e.message };
    }
    throw e;
  }
}

/*
  Guardar el egreso que la persona confirmó.

  Vuelve a leer todo del formulario y lo valida de nuevo. Lo que propuso la IA
  no se guarda: se guarda lo que quedó en la pantalla después de que alguien lo
  miró y, si hizo falta, lo corrigió. Confiar en la propuesta sería dejar que
  una lectura de una foto escriba sola en el libro.
*/
export async function confirmar(
  _previo: EstadoDeGuardado,
  datos: FormData,
): Promise<EstadoDeGuardado> {
  const usuario = await usuarioActual();
  if (!usuario) return { error: 'Tenés que entrar.' };

  const obraId = String(datos.get('obraId') ?? '');
  const obra = await obraPara(obraId, usuario.id);
  if (!obra) return { error: 'No encontramos esta obra.' };
  if (!obra.esAdmin) {
    return { error: 'Solo los administradores de la obra pueden cargar egresos.' };
  }

  const concepto = String(datos.get('concepto') ?? '').trim();
  if (!concepto) return { error: 'Escribí qué fue la compra.', campo: 'concepto' };
  /* Este camino no pasa por el validador de core, asi que el tope va aca. */
  if (concepto.length > CONCEPTO_MAXIMO) {
    return {
      error: 'El concepto es muy largo. El máximo son ' + CONCEPTO_MAXIMO + ' caracteres.',
      campo: 'concepto',
    };
  }

  const fecha = String(datos.get('fecha') ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    return { error: 'Poné la fecha del comprobante.', campo: 'fecha' };
  }

  const moneda = String(datos.get('moneda') ?? '') || obra.monedaPrincipal;
  const crudo = String(datos.get('total') ?? '').trim();
  if (!crudo) return { error: 'Falta el total.', campo: 'total' };

  const escribible = montoEscribible(crudo, moneda);
  if (!escribible.ok) return { error: escribible.mensaje, campo: 'total' };

  let centavos: number;
  try {
    centavos = aCentavos(crudo, moneda);
  } catch {
    return { error: `"${crudo}" no es un monto.`, campo: 'total' };
  }
  if (centavos <= 0) return { error: 'El total tiene que ser mayor que cero.', campo: 'total' };

  const rubroId = String(datos.get('rubroId') ?? '') || null;
  const comprobante = String(datos.get('numero') ?? '').trim() || null;

  try {
    await crearMovimiento({
      obraId,
      tipo: 'egreso',
      fecha,
      concepto,
      rubroId,
      cotizacion: null,
      comprobante,
      // El signo lo pone el tipo: un egreso siempre saca.
      patas: [{ moneda, monto: aDecimalSQL(-Math.abs(centavos), moneda) }],
      creadoPor: usuario.id,
    });
  } catch (e) {
    if (e instanceof NoEsAdministrador) return { error: e.message };
    throw e;
  }

  revalidatePath(`/obras/${obraId}`);
  redirect(`/obras/${obraId}`);
}
