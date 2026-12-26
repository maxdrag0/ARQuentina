'use server';

import { revalidatePath } from 'next/cache';
import {
  CONCEPTO_MAXIMO,
  aCentavos,
  deCentavos,
  limitesDe,
  puedeInterpretar,
  type AccionPropuesta,
  type ContextoDeObra,
} from '@arquentina/core';
import {
  ErrorDeTranscripcion,
  TAMANO_MAXIMO,
  interpreteDeDictadoGemini,
  revisarAudio,
  transcriptorDeGemini,
} from '@arquentina/ia';
import {
  agregarMateriales,
  agregarTareas,
  crearMovimiento,
  interpretacionesDelMes,
  marcarMaterial,
  marcarTarea,
  materialesDe,
  obraPara,
  registrarInterpretacion,
  rubrosPara,
  tareasDe,
} from '@arquentina/db';
import { usuarioActual } from '@/lib/sesion';

export interface Dictado {
  acciones?: AccionPropuesta[];
  /** Lo que se entendió del audio, para que la persona vea si se entendió mal. */
  transcripcion?: string;
  error?: string;
}

/*
  La puerta, más el cupo.

  Un dictado cuesta DOS llamadas: transcribir y después interpretar. Se cuenta
  como una sola interpretación igual, porque el cupo que ve la persona está
  escrito en veces que usó la IA, no en llamadas que hicimos nosotros. Que una
  función nuestra cueste el doble es problema nuestro.
*/
async function conCupo(obraId: string) {
  const usuario = await usuarioActual();
  if (!usuario) return { error: 'Tenés que entrar.' as const };

  const obra = await obraPara(obraId, usuario.id);
  if (!obra) return { error: 'No encontramos esta obra.' as const };
  if (!obra.esAdmin) {
    return { error: 'Solo los administradores de la obra pueden cargar cosas.' as const };
  }

  const puede = puedeInterpretar(
    limitesDe(usuario, new Date()),
    await interpretacionesDelMes(usuario.id),
  );
  if (!puede.ok) return { error: puede.mensaje };

  return { usuario, obra };
}

/**
 * Escuchar un audio grabado parado en la obra.
 *
 * Dos pasos: Gemini lo transcribe y después lo clasifica. Nada se guarda acá:
 * lo que sale va a una pantalla de confirmación, igual que todo lo que toca
 * la IA en esta app.
 */
export async function escuchar(obraId: string, datos: FormData): Promise<Dictado> {
  const quien = await conCupo(obraId);
  if ('error' in quien) return { error: quien.error };

  const archivo = datos.get('audio');
  if (!(archivo instanceof File) || archivo.size === 0) {
    return { error: 'No llegó el audio. Probá de nuevo.' };
  }
  if (archivo.size > TAMANO_MAXIMO) {
    return { error: 'El audio es muy largo. Mandá uno más corto.' };
  }

  const clave = process.env.GEMINI_API_KEY;
  if (!clave) {
    /*
      Se nombra lo que falta configurar y lo que sí anda, igual que en la
      importación: "falta una clave" y "se rompió" se arreglan distinto.
    */
    return {
      error:
        'Falta configurar la clave de Gemini para escuchar audios. ' +
        'Mientras tanto podés cargar el movimiento a mano.',
    };
  }

  const bytes = new Uint8Array(await archivo.arrayBuffer());

  let mime: string;
  try {
    mime = revisarAudio(bytes, archivo.type);
  } catch (e) {
    if (e instanceof ErrorDeTranscripcion) return { error: e.message };
    throw e;
  }

  /*
    Se anota antes de las dos llamadas. Si se anotara al final, un audio que
    se corta a la mitad saldría gratis del cupo habiéndose pagado igual.
  */
  await registrarInterpretacion({
    obraId,
    clase: 'tareas',
    origen: 'audio',
    textoCrudo: null,
    creadaPor: quien.usuario.id,
    modelo: 'gemini',
  });

  let transcripcion: string;
  try {
    const { texto } = await transcriptorDeGemini({ apiKey: clave })(bytes, mime);
    transcripcion = texto;
  } catch (e) {
    if (e instanceof ErrorDeTranscripcion) return { error: e.message };
    throw e;
  }

  if (!transcripcion.trim()) {
    return { error: 'No se entendió nada del audio. Probá en un lugar más silencioso.' };
  }

  const [rubros, tareas, materiales] = await Promise.all([
    rubrosPara(obraId),
    tareasDe(obraId),
    materialesDe(obraId),
  ]);

  const contexto: ContextoDeObra = {
    rubros,
    monedaPrincipal: quien.obra.monedaPrincipal,
    monedaSecundaria: quien.obra.monedaSecundaria,
    /*
      Solo lo que está abierto. Ofrecerle las terminadas al modelo invita a que
      "termine" algo que ya estaba terminado, que es ruido en la pantalla de
      confirmación y nada más.
    */
    tareasAbiertas: tareas.filter((t) => !t.hecha).map((t) => ({ id: t.id, descripcion: t.descripcion })),
    materialesPendientes: materiales
      .filter((m) => !m.comprado)
      .map((m) => ({ id: m.id, descripcion: m.descripcion })),
  };

  try {
    const { acciones } = await interpreteDeDictadoGemini({ apiKey: clave })({
      texto: transcripcion,
      contexto,
    });
    return { acciones, transcripcion };
  } catch (e) {
    if (e instanceof Error && 'motivo' in e) return { error: e.message, transcripcion };
    throw e;
  }
}

/** Lo que la pantalla de confirmación manda de vuelta, ya corregido a mano. */
export interface AccionConfirmada {
  clase: AccionPropuesta['clase'];
  descripcion: string;
  monto: number | null;
  moneda: string | null;
  rubroId: string | null;
  cantidad: number | null;
  unidad: string | null;
  apuntaA: string | null;
}

export interface Resultado {
  hechas?: number;
  error?: string;
}

/**
 * Guardar lo que la persona confirmó.
 *
 * Llega lo que la pantalla tiene, no lo que propuso la IA: entre una cosa y
 * la otra alguien pudo corregir el monto, cambiar el rubro o borrar un
 * renglón. Por eso se revalida todo acá de nuevo.
 */
export async function confirmar(
  obraId: string,
  acciones: AccionConfirmada[],
): Promise<Resultado> {
  const usuario = await usuarioActual();
  if (!usuario) return { error: 'Tenés que entrar.' };

  const obra = await obraPara(obraId, usuario.id);
  if (!obra?.esAdmin) return { error: 'Solo los administradores pueden cargar cosas.' };

  if (!Array.isArray(acciones) || acciones.length === 0) {
    return { error: 'No quedó nada para guardar.' };
  }
  if (acciones.length > 30) {
    return { error: 'Son demasiadas cosas de una. Confirmalas en dos tandas.' };
  }

  const monedas = [obra.monedaPrincipal, obra.monedaSecundaria].filter(Boolean);
  const hoy = new Date().toISOString().slice(0, 10);
  let hechas = 0;

  /*
    De a una y en orden. Van a ser dos o tres: armar un insert por lote para
    seis clases distintas costaría más de lo que ahorra, y si una falla se ve
    cuál.
  */
  for (const a of acciones) {
    const descripcion = (a.descripcion ?? '').trim();

    if (a.clase === 'gasto' || a.clase === 'ingreso') {
      if (!descripcion || descripcion.length > CONCEPTO_MAXIMO) {
        return { error: 'Hay un concepto vacío o demasiado largo.' };
      }
      if (a.monto === null || !Number.isFinite(a.monto) || a.monto <= 0) {
        return { error: `Falta el monto de "${descripcion}".` };
      }
      if (!a.moneda || !monedas.includes(a.moneda)) {
        return { error: `La obra no lleva esa moneda.` };
      }

      /*
        El signo lo pone el tipo, no la persona: un gasto resta y un ingreso
        suma. Pasa por centavos para no arrastrar el error de coma flotante.
      */
      const centavos = aCentavos(a.monto, a.moneda);
      const monto = deCentavos(a.clase === 'gasto' ? -centavos : centavos, a.moneda);

      await crearMovimiento({
        obraId,
        tipo: a.clase === 'gasto' ? 'egreso' : 'ingreso',
        fecha: hoy,
        concepto: descripcion,
        rubroId: a.clase === 'gasto' ? a.rubroId : null,
        cotizacion: null,
        comprobante: null,
        patas: [{ moneda: a.moneda, monto: monto.toFixed(2) }],
        creadoPor: usuario.id,
      });
      hechas++;
      continue;
    }

    if (a.clase === 'tarea_nueva') {
      if (!descripcion) return { error: 'Hay una tarea sin texto.' };
      await agregarTareas(obraId, usuario.id, [{ descripcion, rubroId: a.rubroId }], 'audio');
      hechas++;
      continue;
    }

    if (a.clase === 'material_nuevo') {
      if (!descripcion) return { error: 'Hay un material sin texto.' };
      await agregarMateriales(
        obraId,
        usuario.id,
        [
          {
            descripcion,
            rubroId: a.rubroId,
            cantidad: a.cantidad === null ? null : a.cantidad.toFixed(3),
            unidad: a.unidad,
          },
        ],
        'audio',
      );
      hechas++;
      continue;
    }

    if (a.clase === 'tarea_terminada') {
      if (!a.apuntaA) return { error: 'Falta decir qué tarea se terminó.' };
      /* `marcarTarea` ya revisa que la tarea sea de esta obra y que haya permiso. */
      if (await marcarTarea(a.apuntaA, obraId, usuario.id, true)) hechas++;
      continue;
    }

    if (a.clase === 'material_comprado') {
      if (!a.apuntaA) return { error: 'Falta decir qué material se compró.' };
      if (await marcarMaterial(a.apuntaA, obraId, usuario.id, true)) hechas++;
      continue;
    }
  }

  revalidatePath(`/obras/${obraId}`);
  revalidatePath(`/obras/${obraId}/tareas`);
  revalidatePath(`/obras/${obraId}/materiales`);

  return { hechas };
}
