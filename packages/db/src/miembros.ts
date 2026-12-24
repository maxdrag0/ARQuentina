/*
  Quién entra a una obra, y cómo.

  Una obra sin gente adentro no sirve: el brief la define como el lugar donde
  el arquitecto, el constructor, el proveedor y el cliente miran lo mismo. Esto
  es lo que faltaba para que eso pase.

  ── Cómo llega la invitación ──────────────────────────────────────────────

  Se genera un link con un token y lo manda quien invita, por donde quiera:
  WhatsApp, mail, el chat de la obra. La app no manda nada todavía.

  No es una limitación temporal disfrazada de decisión. Hoy, en Argentina, un
  mail de "fulano te invitó" cae en spam la mitad de las veces y el bot de
  WhatsApp está diferido. Que el link lo mande una persona que ya está
  hablando con la otra tiene MÁS chance de llegar que cualquier cosa que
  mandemos nosotros, y no hace falta configurar un proveedor de correo para
  salir a probar. Cuando el bot esté, manda él.

  ── El token ─────────────────────────────────────────────────────────────

  Es la credencial: quien lo tiene entra a la obra. Por eso se arma con
  `randomBytes` y no con `Math.random()` ni con la fecha, vence a los siete
  días, y se quema al usarlo. Y por eso el email de la invitación NO es un
  filtro: si lo fuera, estaríamos prometiendo algo que no verificamos.
*/

import { randomBytes } from 'node:crypto';
import { sql } from './cliente';
import { NoEsAdministrador } from './errores';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const esUuid = (x: string) => UUID.test(x);

/** Una semana. Lo suficiente para que alguien lo vea el lunes, no tanto como para olvidarlo. */
export const DIAS_DE_INVITACION = 7;

export interface MiembroDeObra {
  usuarioId: string;
  nombre: string;
  email: string;
  rol: 'admin' | 'miembro';
  /** Tiene el rol Y no está suspendido por baja de plan. Es el que da permisos. */
  esAdmin: boolean;
  desde: Date;
}

export interface InvitacionPendiente {
  id: string;
  email: string | null;
  token: string;
  venceEn: Date;
  invitadaPor: string;
}

/** Para la pantalla a la que llega quien recibe el link, antes de aceptar. */
export interface InvitacionAbierta {
  obraId: string;
  obra: string;
  direccion: string;
  ciudad: string;
  invitadaPor: string;
}

export async function miembrosDe(obraId: string): Promise<MiembroDeObra[]> {
  if (!esUuid(obraId)) return [];
  const filas = await sql()`
    select u.id, u.nombre, u.email, m.rol::text,
           es_admin_efectivo(m.obra_id, m.usuario_id) as es_admin,
           m.creado_en
      from obra_miembros m
      join usuarios u on u.id = m.usuario_id
     where m.obra_id = ${obraId} and u.borrado_en is null
     order by (m.rol = 'admin') desc, u.nombre;
  `;
  return filas.map((f) => ({
    usuarioId: f.id,
    nombre: f.nombre,
    email: f.email,
    rol: f.rol,
    esAdmin: f.es_admin,
    desde: new Date(f.creado_en),
  }));
}

/** Las que todavía se pueden usar. Las vencidas no se muestran: son ruido. */
export async function invitacionesDe(obraId: string): Promise<InvitacionPendiente[]> {
  if (!esUuid(obraId)) return [];
  const filas = await sql()`
    select i.id, i.email, i.token, i.vence_en, u.nombre as invitada_por
      from invitaciones i
      join usuarios u on u.id = i.invitado_por
     where i.obra_id = ${obraId}
       and i.usada_en is null and i.revocada_en is null and i.vence_en > now()
     order by i.creada_en desc;
  `;
  return filas.map((f) => ({
    id: f.id,
    email: f.email,
    token: f.token,
    venceEn: new Date(f.vence_en),
    invitadaPor: f.invitada_por,
  }));
}

/**
 * Crea una invitación. Solo un administrador.
 *
 * El rol es siempre `miembro`. Nombrar administradores es otra cosa y pasa por
 * `hacerAdministrador`, que mira el plan DEL OTRO: si una invitación pudiera
 * traer el rol puesto, ese control se saltearía sin que nadie lo note.
 */
export async function invitar(
  obraId: string,
  quien: string,
  email: string | null,
): Promise<InvitacionPendiente> {
  await exigirAdmin(obraId, quien, 'invitar gente');

  /*
    24 bytes al azar, en base64url. Es la credencial del link: con menos
    entropía o con un generador predecible, adivinar un token sería entrar a
    una obra ajena con todos sus montos.
  */
  const token = randomBytes(24).toString('base64url');
  const limpio = email?.trim().toLowerCase() || null;

  const filas = await sql()`
    insert into invitaciones (obra_id, email, rol, token, invitado_por, vence_en)
    values (${obraId}, ${limpio}, 'miembro', ${token}, ${quien},
            now() + ${`${DIAS_DE_INVITACION} days`}::interval)
    returning id, email, token, vence_en;
  `;
  const f = filas[0];
  /*
    Un insert con returning siempre trae una fila o levanta. Si no la trajo,
    algo mas grande se rompio y devolver una invitacion a medias seria peor:
    la pantalla mostraria un link que no existe.
  */
  if (!f) throw new Error('No se pudo crear la invitacion.');

  const yo = await sql()`select nombre from usuarios where id = ${quien};`;
  return {
    id: f.id,
    email: f.email,
    token: f.token,
    venceEn: new Date(f.vence_en),
    invitadaPor: yo[0]?.nombre ?? '',
  };
}

export async function revocarInvitacion(
  obraId: string,
  invitacionId: string,
  quien: string,
): Promise<boolean> {
  if (!esUuid(obraId) || !esUuid(invitacionId)) return false;
  await exigirAdmin(obraId, quien, 'dar de baja una invitación');

  /*
    El `obra_id` en el where no sobra aunque el id sea único: sin él, el id de
    una invitación de otra obra daría de baja esa otra invitación. Es el mismo
    cruce que el mes pasado dejaba ver un rubro ajeno.
  */
  const filas = await sql()`
    update invitaciones set revocada_en = now()
     where id = ${invitacionId} and obra_id = ${obraId}
       and usada_en is null and revocada_en is null
    returning id;
  `;
  return filas.length > 0;
}

/** Lo que se ve antes de aceptar. No toca nada y no dice quién más está adentro. */
export async function verInvitacion(token: string): Promise<InvitacionAbierta | null> {
  if (!token.trim()) return null;
  const filas = await sql()`
    select o.id, o.nombre, o.direccion, o.ciudad, u.nombre as invitada_por
      from invitaciones i
      join obras o on o.id = i.obra_id
      join usuarios u on u.id = i.invitado_por
     where i.token = ${token}
       and i.usada_en is null and i.revocada_en is null and i.vence_en > now()
       and o.archivada_en is null;
  `;
  const f = filas[0];
  if (!f) return null;
  return {
    obraId: f.id,
    obra: f.nombre,
    direccion: f.direccion,
    ciudad: f.ciudad,
    invitadaPor: f.invitada_por,
  };
}

export type ResultadoDeAceptar =
  | { ok: true; obraId: string; obra: string; yaEstaba: boolean }
  | { ok: false; motivo: 'no_sirve' };

/**
 * Toma la invitación y mete a la persona en la obra.
 *
 * Quemar el token y dar de alta al miembro tienen que pasar juntos, así que va
 * en una sola sentencia: dos consultas seguidas dejarían la ventana para que
 * dos toques al mismo link entren dos veces, o para que el token se queme sin
 * que nadie haya entrado.
 */
export async function tomarInvitacion(
  token: string,
  usuarioId: string,
): Promise<ResultadoDeAceptar> {
  if (!token.trim() || !esUuid(usuarioId)) return { ok: false, motivo: 'no_sirve' };

  const filas = await sql()`
    with viva as (
      update invitaciones set usada_en = now()
       where token = ${token}
         and usada_en is null and revocada_en is null and vence_en > now()
      returning obra_id, rol
    ),
    -- El "do nothing" de abajo es para quien ya era miembro: la invitacion se
    -- consume y no se le pisa el rol. Un administrador que abre su propio link
    -- por curiosidad no tiene que terminar degradado a miembro.
    alta as (
      insert into obra_miembros (obra_id, usuario_id, rol, invitado_por)
      select v.obra_id, ${usuarioId}, v.rol, null from viva v
      on conflict (obra_id, usuario_id) do nothing
      returning obra_id
    )
    select v.obra_id, o.nombre,
           (select count(*) from alta) = 0 as ya_estaba
      from viva v join obras o on o.id = v.obra_id;
  `;

  const f = filas[0];
  if (!f) return { ok: false, motivo: 'no_sirve' };
  return { ok: true, obraId: f.obra_id, obra: f.nombre, yaEstaba: f.ya_estaba };
}

/**
 * Nombra administrador a alguien que ya está en la obra.
 *
 * El límite de obras administradas lo decide core con el plan DEL OTRO, así
 * que acá solo se devuelve con qué datos preguntárselo. Hacerlo al revés
 * —mirar el plan de quien nombra— es el agujero por el que una cuenta paga
 * reparte administraciones a cuentas gratis.
 */
export async function hacerAdministrador(
  obraId: string,
  aQuien: string,
  quien: string,
): Promise<boolean> {
  if (!esUuid(obraId) || !esUuid(aQuien)) return false;
  await exigirAdmin(obraId, quien, 'nombrar administradores');

  const filas = await sql()`
    update obra_miembros
       set rol = 'admin', admin_suspendido_en = null, slot_tomado_en = now()
     where obra_id = ${obraId} and usuario_id = ${aQuien} and rol <> 'admin'
    returning usuario_id;
  `;
  return filas.length > 0;
}

/**
 * Saca a alguien de la obra.
 *
 * Nunca al último administrador: una obra sin administrador es una obra que
 * nadie puede volver a tocar, y desde la pantalla no hay forma de arreglarla.
 * El `count` y el `delete` van juntos por el mismo motivo que arriba.
 */
export async function quitarMiembro(
  obraId: string,
  aQuien: string,
  quien: string,
): Promise<{ ok: boolean; motivo?: 'ultimo_admin' }> {
  if (!esUuid(obraId) || !esUuid(aQuien)) return { ok: false };
  await exigirAdmin(obraId, quien, 'sacar gente de la obra');

  const filas = await sql()`
    delete from obra_miembros m
     where m.obra_id = ${obraId} and m.usuario_id = ${aQuien}
       and (
         m.rol <> 'admin'
         or (select count(*) from obra_miembros x
              where x.obra_id = ${obraId} and x.rol = 'admin') > 1
       )
    returning usuario_id;
  `;
  if (filas.length > 0) return { ok: true };

  /* No borró. O no estaba, o era el último administrador: hay que distinguir. */
  const quedan = await sql()`
    select count(*)::int as cuantos from obra_miembros
     where obra_id = ${obraId} and usuario_id = ${aQuien};
  `;
  return quedan[0]?.cuantos > 0 ? { ok: false, motivo: 'ultimo_admin' } : { ok: false };
}

/*
  El mismo portero para todo lo que escribe acá.

  Pregunta por `es_admin_efectivo`, que es la función de la base: mirar
  `rol = 'admin'` a secas deja escribir en una obra congelada por baja de plan.
*/
async function exigirAdmin(obraId: string, quien: string, que: string): Promise<void> {
  if (!esUuid(obraId) || !esUuid(quien)) throw new NoEsAdministrador(que);
  const filas = await sql()`
    select es_admin_efectivo(${obraId}::uuid, ${quien}::uuid) as puede;
  `;
  if (!filas[0]?.puede) throw new NoEsAdministrador(que);
}
