/*
  La cuenta de Clerk y nuestra fila de usuario.

  Clerk se queda con la identidad: email, contraseña, nombre. Nosotros
  guardamos lo que Clerk no sabe —el teléfono verificado por WhatsApp, el plan,
  el oficio— y lo que la obra necesita.

  El puente es `clerk_id`.
*/

import { sql } from './cliente';

export interface Usuario {
  id: string;
  clerkId: string;
  nombre: string;
  email: string;
  telefono: string | null;
  telefonoOk: boolean;
  oficio: string | null;
  plan: 'gratis' | 'pago';
  planHasta: Date | null;
  tipoCuenta: 'normal' | 'cortesia';
  /* Desde acá se cuenta el mes de prueba. */
  creadoEn: Date;
}

export interface DatosDeClerk {
  clerkId: string;
  nombre: string;
  email: string;
}

/*
  Se llama en cada request autenticado. La primera vez crea la fila; después
  solo actualiza lo que Clerk manda.

  Por qué así y no por webhook: un webhook se puede perder, puede llegar
  después del primer request, y agrega una pieza que puede fallar sola. Esto no
  se puede desincronizar porque corre justo cuando hace falta. Más adelante el
  webhook sirve para enterarse de las bajas, que es lo que esto no ve.

  Ojo con el `update`: NO toca el teléfono ni el plan. Clerk no sabe nada de
  esas dos cosas, y si las pisara con null borraría una verificación por
  WhatsApp en cada visita.
*/
export async function sincronizarUsuario(datos: DatosDeClerk): Promise<Usuario> {
  const filas = await sql()`
    insert into usuarios (clerk_id, nombre, email, plan, plan_hasta)
      values (${datos.clerkId}, ${datos.nombre}, ${datos.email},
              'pago', now() + interval '30 days')
    on conflict (clerk_id) do update
      set nombre = excluded.nombre,
          email  = excluded.email
    returning id, clerk_id, nombre, email, telefono, telefono_ok,
              oficio, plan, plan_hasta, tipo_cuenta, creado_en;
  `;
  const f = filas[0];
  if (!f) throw new Error('No se pudo crear ni leer el usuario.');
  return {
    id: f.id,
    clerkId: f.clerk_id,
    nombre: f.nombre,
    email: f.email,
    telefono: f.telefono,
    telefonoOk: f.telefono_ok,
    oficio: f.oficio,
    plan: f.plan,
    planHasta: f.plan_hasta ? new Date(f.plan_hasta) : null,
    tipoCuenta: f.tipo_cuenta,
    creadoEn: new Date(f.creado_en),
  };
}

/*
  Una persona por su id.

  Existe para una pregunta puntual: antes de nombrar a alguien administrador
  hay que mirar SU plan, no el de quien lo nombra. Devolver null para un
  usuario borrado es a propósito: una cuenta dada de baja no se puede promover
  a nada.
*/
export async function usuarioPorId(id: string): Promise<Usuario | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  const filas = await sql()`
    select id, clerk_id, nombre, email, telefono, telefono_ok, oficio,
           plan::text, plan_hasta, tipo_cuenta::text, creado_en
      from usuarios where id = ${id} and borrado_en is null;
  `;
  const f = filas[0];
  if (!f) return null;
  return {
    id: f.id,
    clerkId: f.clerk_id,
    nombre: f.nombre,
    email: f.email,
    telefono: f.telefono,
    telefonoOk: f.telefono_ok,
    oficio: f.oficio,
    plan: f.plan,
    planHasta: f.plan_hasta ? new Date(f.plan_hasta) : null,
    tipoCuenta: f.tipo_cuenta,
    creadoEn: new Date(f.creado_en),
  };
}

/*
  El teléfono, que lo carga la persona y lo verifica el bot.

  Clerk se quedó con el mail, la contraseña y el nombre; el teléfono lo pedimos
  nosotros (ver migración 004). Se guarda en E.164 porque es lo que el bot va a
  buscar cuando le llegue un mensaje.

  Cambiar el número vuelve a dejarlo SIN verificar, siempre. Si no, alguien
  podría verificar un número suyo y después cambiarlo por el de otro
  conservando el sello: el bot le creería al número nuevo sin que nadie lo
  haya probado.
*/
export class TelefonoDeOtro extends Error {
  constructor() {
    super('Ese número ya está en otra cuenta. Si es tuyo, escribinos.');
    this.name = 'TelefonoDeOtro';
  }
}

export async function guardarTelefono(usuarioId: string, e164: string): Promise<boolean> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(usuarioId)) {
    return false;
  }

  try {
    const filas = await sql()`
      update usuarios
         set telefono = ${e164}, telefono_ok = false, telefono_ok_en = null
       where id = ${usuarioId} and borrado_en is null
      returning id;
    `;
    return filas.length > 0;
  } catch (e) {
    /*
      `telefono` es único: un teléfono es una persona. Postgres devuelve 23505
      y sin esto subiría como un error de base de datos a la pantalla.
    */
    const codigo = (e as { code?: string })?.code;
    if (codigo === '23505') throw new TelefonoDeOtro();
    throw e;
  }
}
