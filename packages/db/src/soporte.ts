/*
  Lo que el panel de soporte puede leer y hacer.

  Dos reglas que valen para todo este archivo:

  El permiso NO se chequea acá. Vive en un claim firmado del token y lo
  verifica la capa de arriba, antes de llamar a nada de esto. Una función de
  base que decidiera si alguien es de soporte terminaría necesitando una
  columna, y una columna `es_soporte` es un objetivo: basta un update mal
  escrito para regalarle el panel entero a cualquiera.

  Y nada de acá devuelve montos de obras. El panel sirve para resolver un
  problema de una cuenta, no para mirar la plata de los clientes. Las
  consultas no traen saldos ni movimientos, así que no hay forma de que una
  pantalla los muestre por descuido.
*/

import { sql } from './cliente';
import { esUuid } from './uuid';

export interface MetricasDeSoporte {
  usuarios: number;
  usuariosNuevosEn30Dias: number;
  cuentasQuePagan: number;
  cuentasDeCortesia: number;
  obrasActivas: number;
  obrasArchivadas: number;
  telefonosSinVerificar: number;
}

export async function metricas(): Promise<MetricasDeSoporte> {
  const filas = await sql()`
    select
      (select count(*) from usuarios where borrado_en is null)::int as usuarios,
      (select count(*) from usuarios
        where borrado_en is null and creado_en > now() - interval '30 days')::int as nuevos,
      (select count(*) from cuentas_que_pagan)::int as pagan,
      (select count(*) from usuarios
        where borrado_en is null and tipo_cuenta = 'cortesia')::int as cortesia,
      (select count(*) from obras where archivada_en is null)::int as activas,
      (select count(*) from obras where archivada_en is not null)::int as archivadas,
      (select count(*) from usuarios
        where borrado_en is null and telefono is not null and telefono_ok = false)::int as sin_verificar;
  `;
  const f = filas[0];
  if (!f) throw new Error('No se pudieron leer las métricas.');

  return {
    usuarios: f.usuarios,
    usuariosNuevosEn30Dias: f.nuevos,
    cuentasQuePagan: f.pagan,
    cuentasDeCortesia: f.cortesia,
    obrasActivas: f.activas,
    obrasArchivadas: f.archivadas,
    telefonosSinVerificar: f.sin_verificar,
  };
}

export interface UsuarioDeSoporte {
  id: string;
  nombre: string;
  email: string;
  telefono: string | null;
  telefonoOk: boolean;
  plan: string;
  planHasta: string | null;
  tipoCuenta: 'normal' | 'cortesia';
  creadoEn: string;
  obrasQueAdministra: number;
  obrasDondeEsMiembro: number;
}

/**
 * Busca usuarios por nombre, mail o teléfono.
 *
 * Con la búsqueda vacía trae los últimos que se registraron, que es lo que
 * sirve cuando alguien escribe "me acabo de registrar y no puedo entrar".
 */
export async function buscarUsuarios(texto: string, limite = 50): Promise<UsuarioDeSoporte[]> {
  const buscado = texto.trim();
  /* El % va en el parámetro y no pegado en el SQL: así sigue siendo un valor. */
  const patron = `%${buscado}%`;

  const filas = await sql()`
    select u.id, u.nombre, u.email, u.telefono, u.telefono_ok, u.plan::text,
           u.plan_hasta, u.tipo_cuenta::text, u.creado_en,
           (select count(*) from obra_miembros m
             where m.usuario_id = u.id and m.rol = 'admin')::int as administra,
           (select count(*) from obra_miembros m
             where m.usuario_id = u.id and m.rol <> 'admin')::int as miembro
      from usuarios u
     where u.borrado_en is null
       and (${buscado} = ''
            or u.nombre ilike ${patron}
            or u.email ilike ${patron}
            or u.telefono ilike ${patron})
     order by u.creado_en desc
     limit ${Math.min(limite, 200)};
  `;

  return filas.map((f) => ({
    id: f.id,
    nombre: f.nombre,
    email: f.email,
    telefono: f.telefono,
    telefonoOk: f.telefono_ok,
    plan: f.plan,
    planHasta: f.plan_hasta,
    tipoCuenta: f.tipo_cuenta,
    creadoEn: f.creado_en,
    obrasQueAdministra: f.administra,
    obrasDondeEsMiembro: f.miembro,
  }));
}

export interface ObraDeSoporte {
  id: string;
  nombre: string;
  tipo: string;
  ciudad: string;
  pais: string;
  creadaEn: string;
  archivadaEn: string | null;
  /* Para poder avisarle cuando alguien de soporte la abre. */
  adminEmail: string | null;
  adminNombre: string | null;
  miembros: number;
}

/** Las obras, SIN un solo monto. Para resolver un problema, no para mirar. */
export async function buscarObras(texto: string, limite = 50): Promise<ObraDeSoporte[]> {
  const buscado = texto.trim();
  const patron = `%${buscado}%`;

  const filas = await sql()`
    select o.id, o.nombre, o.tipo::text, o.ciudad, o.pais, o.creada_en, o.archivada_en,
           (select count(*) from obra_miembros m where m.obra_id = o.id)::int as miembros,
           (select u.email from obra_miembros m
              join usuarios u on u.id = m.usuario_id
             where m.obra_id = o.id and m.rol = 'admin'
             order by m.creado_en limit 1) as admin_email,
           (select u.nombre from obra_miembros m
              join usuarios u on u.id = m.usuario_id
             where m.obra_id = o.id and m.rol = 'admin'
             order by m.creado_en limit 1) as admin_nombre
      from obras o
     where ${buscado} = ''
        or o.nombre ilike ${patron}
        or o.ciudad ilike ${patron}
        or o.direccion ilike ${patron}
     order by o.creada_en desc
     limit ${Math.min(limite, 200)};
  `;

  return filas.map((f) => ({
    id: f.id,
    nombre: f.nombre,
    tipo: f.tipo,
    ciudad: f.ciudad,
    pais: f.pais,
    creadaEn: f.creada_en,
    archivadaEn: f.archivada_en,
    adminEmail: f.admin_email,
    adminNombre: f.admin_nombre,
    miembros: f.miembros,
  }));
}

export interface AccionDeSoporte {
  id: string;
  actorEmail: string;
  accion: string;
  objetoTipo: string | null;
  objetoId: string | null;
  motivo: string;
  creadaEn: string;
}

/**
 * Deja escrito lo que se hizo y por qué.
 *
 * El motivo es obligatorio en la base, no solo en el formulario: un registro
 * que se puede escribir vacío deja de ser un registro al primer apuro.
 */
export async function registrarAccion(datos: {
  actorEmail: string;
  accion: string;
  objetoTipo?: string | null;
  objetoId?: string | null;
  motivo: string;
  antes?: unknown;
  despues?: unknown;
}): Promise<void> {
  const motivo = datos.motivo.trim();
  if (!motivo) throw new Error('Toda acción de soporte necesita un motivo escrito.');

  const objetoId = datos.objetoId && esUuid(datos.objetoId) ? datos.objetoId : null;

  await sql()`
    insert into soporte_acciones
           (actor_email, accion, objeto_tipo, objeto_id, motivo, antes, despues)
    values (${datos.actorEmail}, ${datos.accion}, ${datos.objetoTipo ?? null},
            ${objetoId}, ${motivo.slice(0, 500)},
            ${datos.antes === undefined ? null : JSON.stringify(datos.antes)},
            ${datos.despues === undefined ? null : JSON.stringify(datos.despues)});
  `;
}

/** El registro, que es lo que hace que el panel se pueda auditar. */
export async function ultimasAcciones(limite = 50): Promise<AccionDeSoporte[]> {
  const filas = await sql()`
    select id::text, actor_email, accion, objeto_tipo, objeto_id::text, motivo, creada_en
      from soporte_acciones
     order by creada_en desc
     limit ${Math.min(limite, 200)};
  `;

  return filas.map((f) => ({
    id: f.id,
    actorEmail: f.actor_email,
    accion: f.accion,
    objetoTipo: f.objeto_tipo,
    objetoId: f.objeto_id,
    motivo: f.motivo,
    creadaEn: f.creada_en,
  }));
}

/*
  Cambiar el plan o el tipo de cuenta de alguien.

  Es lo único del panel que escribe en la cuenta de otro, así que va junto
  con su registro en una sola transacción lógica: primero se lee cómo estaba,
  después se escribe, y el registro guarda las dos cosas. Si alguien pregunta
  "¿por qué mi cuenta pasó a gratis?", la respuesta está completa o no está.
*/
export async function cambiarPlan(datos: {
  usuarioId: string;
  actorEmail: string;
  motivo: string;
  plan?: 'gratis' | 'pago';
  /** Cuántos días de plan pago desde hoy. Solo se usa con plan 'pago'. */
  dias?: number;
  tipoCuenta?: 'normal' | 'cortesia';
}): Promise<{ ok: boolean; error?: string }> {
  if (!esUuid(datos.usuarioId)) return { ok: false, error: 'Ese usuario no existe.' };

  const motivo = datos.motivo.trim();
  if (!motivo) return { ok: false, error: 'Escribí por qué hacés el cambio.' };

  const antes = await sql()`
    select id, email, plan::text, plan_hasta, tipo_cuenta::text
      from usuarios where id = ${datos.usuarioId} and borrado_en is null;
  `;
  const previo = antes[0];
  if (!previo) return { ok: false, error: 'Ese usuario no existe.' };

  const plan = datos.plan ?? previo.plan;
  const tipoCuenta = datos.tipoCuenta ?? previo.tipo_cuenta;

  /*
    Una cuenta de cortesía no tiene vencimiento: siempre tiene todo y no se
    corrobora pago. Mandarle un plan_hasta sería decir que vence, y la base
    lo rechazaría. Una normal con plan pago sí lo necesita, y si no se
    dieron días se le deja el que tenía.
  */
  const dias = datos.dias;
  const hasta =
    tipoCuenta === 'cortesia' || plan !== 'pago'
      ? null
      : dias !== undefined
        ? new Date(Date.now() + dias * 24 * 60 * 60 * 1000).toISOString()
        : (previo.plan_hasta ?? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString());

  const despues = await sql()`
    update usuarios
       set plan = ${plan}::codigo_plan,
           plan_hasta = ${hasta},
           tipo_cuenta = ${tipoCuenta}::tipo_cuenta
     where id = ${datos.usuarioId} and borrado_en is null
     returning plan::text, plan_hasta, tipo_cuenta::text;
  `;
  const nuevo = despues[0];
  if (!nuevo) return { ok: false, error: 'No se pudo cambiar. Probá de nuevo.' };

  await registrarAccion({
    actorEmail: datos.actorEmail,
    accion: 'cambiar_plan',
    objetoTipo: 'usuario',
    objetoId: datos.usuarioId,
    motivo,
    antes: { plan: previo.plan, planHasta: previo.plan_hasta, tipoCuenta: previo.tipo_cuenta },
    despues: { plan: nuevo.plan, planHasta: nuevo.plan_hasta, tipoCuenta: nuevo.tipo_cuenta },
  });

  return { ok: true };
}

/** Cuántos minutos vale una apertura antes de que haya que escribir el motivo de nuevo. */
export const MINUTOS_DE_APERTURA = 60;

/*
  ¿Esta persona de soporte ya escribió por qué entra a esta obra?

  Es el chequeo que hace que el motivo sirva para algo. Sin esto la pantalla de
  la obra se abre escribiendo la dirección a mano, y el formulario del motivo
  pasa a ser un trámite que se saltea el que tiene apuro, que es siempre.

  Dura una hora: alcanza para resolver un ticket sin volver a escribir lo
  mismo, y es poco como para que mañana haya que decir de nuevo a qué se entra.

  Esta sí mira la base para decidir, y no se contradice con la regla de arriba:
  no decide si alguien es de soporte —eso ya pasó— sino si dejó anotado el
  motivo. Lo peor que puede hacer una fila de más acá es pedir el motivo dos
  veces.
*/
export async function aperturaReciente(actorEmail: string, obraId: string): Promise<boolean> {
  if (!esUuid(obraId)) return false;
  const filas = await sql()`
    select 1
      from soporte_acciones
     where actor_email = ${actorEmail}
       and accion = 'abrir_obra'
       and objeto_id = ${obraId}
       and creada_en > now() - make_interval(mins => ${MINUTOS_DE_APERTURA})
     limit 1;
  `;
  return filas.length > 0;
}
