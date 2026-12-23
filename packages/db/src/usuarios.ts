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
