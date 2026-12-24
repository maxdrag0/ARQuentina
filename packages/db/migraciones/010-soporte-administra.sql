-- ─────────────────────────────────────────────────────────────────────────
-- Soporte administra la obra que abrió, por una hora.
--
-- Decisión de Max: desde el panel no alcanza con mirar, hay que poder
-- resolverle el problema a la persona que escribió. Un egreso duplicado que
-- el cliente no sabe anular se anula desde acá y listo.
--
-- Cómo, sin una columna `es_soporte` en la base:
--
-- El permiso de soporte sigue viviendo en un claim firmado del token, que es
-- lo único que decide si alguien entra al panel. Lo que la base mira es otra
-- cosa, y más chica: si esta persona dejó escrito, hace menos de una hora,
-- por qué entra a ESTA obra. Esa fila la escribe únicamente la acción del
-- panel, que antes de escribirla verifica el claim y el segundo factor.
--
-- O sea que `soporte_acciones` pasa a ser también una llave, y no solo un
-- registro. Vale la pena decirlo fuerte: cualquier camino nuevo que inserte
-- ahí con `accion = 'abrir_obra'` está repartiendo permiso de administrador
-- sobre la obra de un tercero. Hoy hay uno solo y está en
-- apps/web/app/soporte/obras/acciones.ts.
--
-- Lo que NO toca: `obras_administradas`, que cuenta `obra_miembros` a mano y
-- es la que aplica el límite del plan gratis. Abrir diez obras desde soporte
-- no le gasta a nadie un lugar de su plan, porque soporte no se hace miembro
-- de nada.
-- ─────────────────────────────────────────────────────────────────────────

-- Por mail y no por id de usuario: `soporte_acciones.actor_email` es lo que
-- queda escrito, a propósito, para que el registro sobreviva a que la cuenta
-- se borre.
create or replace function soporte_abrio_email(p_obra uuid, p_email citext)
returns boolean language sql stable as $$
  select exists (
    select 1 from soporte_acciones s
     where s.objeto_id = p_obra
       and s.accion = 'abrir_obra'
       and s.actor_email = p_email
       and s.creada_en > now() - interval '1 hour'
  );
$$;

create or replace function soporte_abrio(p_obra uuid, p_usuario uuid)
returns boolean language sql stable as $$
  select soporte_abrio_email(
           p_obra,
           (select u.email from usuarios u where u.id = p_usuario)
         );
$$;

-- `es_admin_efectivo` se llama una vez por obra en la lista de obras, así que
-- sin índice esto sería un scan de `soporte_acciones` por fila.
create index if not exists soporte_acciones_apertura
    on soporte_acciones (objeto_id, accion, creada_en desc)
 where accion = 'abrir_obra';

create or replace function es_admin_efectivo(p_obra uuid, p_usuario uuid)
returns boolean language sql stable as $$
  select exists (
    select 1 from obra_miembros m
     where m.obra_id = p_obra and m.usuario_id = p_usuario
       and m.rol = 'admin' and m.admin_suspendido_en is null
  ) or soporte_abrio(p_obra, p_usuario);
$$;
