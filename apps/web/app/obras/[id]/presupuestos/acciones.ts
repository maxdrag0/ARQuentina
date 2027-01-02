'use server';

import { revalidatePath } from 'next/cache';
import {
  aCentavos,
  aDecimalSQL,
  montoEscribible,
  validarPresupuestoNuevo,
  validarRenglon,
} from '@arquentina/core';
import {
  NoAdministraPresupuestos,
  agregarRenglon,
  anularRenglon,
  cambiarVisibilidad,
  crearPresupuesto,
  darAcceso,
  eliminarPresupuesto,
  obraPara,
  sacarAcceso,
  type ObraConDetalle,
} from '@arquentina/db';
import { usuarioActual } from '@/lib/sesion';

export interface EstadoDelFormulario {
  error?: string;
  campo?: string;
  /** Para que el formulario se cierre solo cuando salió bien. */
  listo?: boolean;
}

export interface Resultado {
  error?: string;
}

const texto = (datos: FormData, campo: string) => String(datos.get(campo) ?? '').trim();
const malo = (error: string, campo?: string): EstadoDelFormulario => ({ error, campo });

/*
  La puerta de todas las acciones de esta pantalla.

  Chequea acá para poder dar un mensaje que se entienda, pero el permiso que de
  verdad manda está adentro del SQL de cada consulta: `administra_presupuestos`
  en el `where`. Si entre este chequeo y la escritura alguien deja de ser el
  creador o la obra se congela, la fila no se escribe igual.
*/
type Puerta =
  | { ok: false; error: string }
  | { ok: true; usuario: { id: string }; obra: ObraConDetalle };

async function conPermiso(obraId: string): Promise<Puerta> {
  const usuario = await usuarioActual();
  if (!usuario) return { ok: false, error: 'Tenés que entrar.' };

  const obra = await obraPara(obraId, usuario.id);
  if (!obra) return { ok: false, error: 'No encontramos esta obra.' };
  if (!obra.esCreador) {
    return {
      ok: false,
      error: 'Los presupuestos son de quien creó la obra. Pedile que te dé acceso.',
    };
  }
  if (!obra.esAdmin) {
    return {
      ok: false,
      error:
        'Esta obra está congelada porque tu plan no llega a administrarla. Se puede ver entera; para volver a cargar cosas, ampliá tu plan.',
    };
  }
  return { ok: true, usuario, obra };
}

const refrescar = (obraId: string) => {
  revalidatePath(`/obras/${obraId}/presupuestos`);
  revalidatePath(`/obras/${obraId}`);
};

/*
  Cargar un presupuesto.

  La pantalla pide nombre, costo y lo que queda, que es como lo pidió Max. Lo
  que se guarda no es el saldo sino la diferencia: el saldo sale de una resta
  cada vez que se mira, así que anular un egreso lo devuelve solo.
*/
export async function cargar(
  _previo: EstadoDelFormulario,
  datos: FormData,
): Promise<EstadoDelFormulario> {
  const obraId = texto(datos, 'obraId');
  const puerta = await conPermiso(obraId);
  if (!puerta.ok) return malo(puerta.error);
  const { usuario, obra } = puerta;

  const nombre = texto(datos, 'nombre');
  const moneda = texto(datos, 'moneda');
  const fecha = texto(datos, 'fecha');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return malo('Poné una fecha.', 'fecha');

  const crudoCosto = texto(datos, 'costo');
  if (!crudoCosto) return malo('Poné cuánto cuesta.', 'costo');
  const escribible = montoEscribible(crudoCosto, moneda);
  if (!escribible.ok) return malo(escribible.mensaje, 'costo');
  const costo = aCentavos(crudoCosto, moneda);

  /*
    Lo que queda es opcional: vacío quiere decir que no se pagó nada todavía,
    que es el caso normal. Solo hace falta escribirlo cuando el presupuesto
    venía pagado en parte de antes de usar la app.
  */
  const crudoSaldo = texto(datos, 'saldo');
  let saldo = costo;
  if (crudoSaldo) {
    const s = montoEscribible(crudoSaldo, moneda);
    if (!s.ok) return malo(s.mensaje, 'saldo');
    saldo = aCentavos(crudoSaldo, moneda);
  }

  const revision = validarPresupuestoNuevo({ nombre, moneda, costo, saldo }, {
    principal: obra.monedaPrincipal,
    secundaria: obra.monedaSecundaria,
  });
  if (!revision.ok) return malo(revision.mensaje);

  const pagadoAntes = costo - saldo;

  try {
    await crearPresupuesto({
      obraId,
      nombre,
      moneda,
      costo: aDecimalSQL(costo, moneda),
      pagadoAntes: pagadoAntes > 0 ? aDecimalSQL(pagadoAntes, moneda) : null,
      fecha,
      creadoPor: usuario.id,
    });
  } catch (e) {
    if (e instanceof NoAdministraPresupuestos) return malo(e.message);
    throw e;
  }

  refrescar(obraId);
  return { listo: true };
}

/*
  Un adicional o una quita. El signo del monto decide cuál es, así que la
  pantalla manda el número y el tipo va implícito: "Adicional" suma, "Quita"
  resta, y el renglón se lee solo.
*/
export async function ajustar(
  _previo: EstadoDelFormulario,
  datos: FormData,
): Promise<EstadoDelFormulario> {
  const obraId = texto(datos, 'obraId');
  const puerta = await conPermiso(obraId);
  if (!puerta.ok) return malo(puerta.error);
  const { usuario } = puerta;

  const presupuestoId = texto(datos, 'presupuestoId');
  const moneda = texto(datos, 'moneda');
  const motivo = texto(datos, 'motivo');
  const fecha = texto(datos, 'fecha');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return malo('Poné una fecha.', 'fecha');

  const crudo = texto(datos, 'monto');
  if (!crudo) return malo('Poné cuánto.', 'monto');
  const escribible = montoEscribible(crudo, moneda);
  if (!escribible.ok) return malo(escribible.mensaje, 'monto');

  const esQuita = texto(datos, 'direccion') === 'quita';
  const monto = aCentavos(crudo, moneda) * (esQuita ? -1 : 1);

  const revision = validarRenglon({ tipo: 'ajuste', monto, motivo });
  if (!revision.ok) return malo(revision.mensaje);

  const pudo = await agregarRenglon({
    presupuestoId,
    obraId,
    monto: aDecimalSQL(monto, moneda),
    motivo,
    fecha,
    creadoPor: usuario.id,
  });
  if (!pudo) return malo('No pudimos guardarlo. Probá de nuevo.');

  refrescar(obraId);
  return { listo: true };
}

export async function anular(
  obraId: string,
  renglonId: string,
  motivo: string,
): Promise<Resultado> {
  const puerta = await conPermiso(obraId);
  if (!puerta.ok) return { error: puerta.error };
  if (!motivo.trim()) return { error: 'Decí por qué lo anulás. Queda a la vista.' };

  const pudo = await anularRenglon(renglonId, obraId, puerta.usuario.id, motivo.trim());
  if (!pudo) return { error: 'Ese renglón ya estaba anulado.' };

  refrescar(obraId);
  return {};
}

export async function abrirATodos(
  obraId: string,
  presupuestoId: string,
  visible: boolean,
): Promise<Resultado> {
  const puerta = await conPermiso(obraId);
  if (!puerta.ok) return { error: puerta.error };

  const pudo = await cambiarVisibilidad(presupuestoId, obraId, puerta.usuario.id, visible);
  if (!pudo) return { error: 'No pudimos cambiarlo. Probá de nuevo.' };

  refrescar(obraId);
  return {};
}

export async function mostrarA(
  obraId: string,
  presupuestoId: string,
  aQuien: string,
): Promise<Resultado> {
  const puerta = await conPermiso(obraId);
  if (!puerta.ok) return { error: puerta.error };

  const pudo = await darAcceso(presupuestoId, obraId, aQuien, puerta.usuario.id);
  if (!pudo) return { error: 'Esa persona no está en la obra, o ya lo veía.' };

  refrescar(obraId);
  return {};
}

export async function dejarDeMostrarA(
  obraId: string,
  presupuestoId: string,
  aQuien: string,
): Promise<Resultado> {
  const puerta = await conPermiso(obraId);
  if (!puerta.ok) return { error: puerta.error };

  const pudo = await sacarAcceso(presupuestoId, obraId, aQuien, puerta.usuario.id);
  if (!pudo) return { error: 'No pudimos sacarle el acceso. Probá de nuevo.' };

  refrescar(obraId);
  return {};
}

/*
  Eliminar uno. Se marca, no se borra: sus renglones cuentan la historia de los
  adicionales y un egreso imputado tiene que poder decir de dónde salió.
*/
export async function eliminar(obraId: string, presupuestoId: string): Promise<Resultado> {
  const puerta = await conPermiso(obraId);
  if (!puerta.ok) return { error: puerta.error };

  const pudo = await eliminarPresupuesto(presupuestoId, obraId, puerta.usuario.id);
  if (!pudo) return { error: 'No pudimos eliminarlo. Probá de nuevo.' };

  refrescar(obraId);
  return {};
}
