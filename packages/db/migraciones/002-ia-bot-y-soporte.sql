-- ARQuentina · importaciones, bot, planes y soporte

-- ─────────────────────────────────────────────── rastro de la IA
--
-- Guarda qué propuso la IA y qué confirmó la persona. Sin esto no se puede
-- revisar un error de clasificación ni saber si el modelo empeoró.

create type clase_importacion as enum ('tareas', 'materiales');

create table importaciones (
  id             uuid primary key default gen_random_uuid(),
  obra_id        uuid not null references obras(id) on delete cascade,
  clase          clase_importacion not null,
  origen         origen_dato not null,
  texto_crudo    text,
  audio_path     text,
  transcripcion  text,
  modelo         text,                      -- claude-opus-5-6
  proveedor_voz  text,                      -- groq/whisper-large-v3-turbo
  respuesta_cruda jsonb,
  tokens_entrada integer,
  tokens_salida  integer,
  creada_por     uuid not null references usuarios(id),
  creada_en      timestamptz not null default now(),
  -- Null: la persona nunca confirmó. Nada entró a la obra.
  confirmada_en  timestamptz,
  constraint algo_que_interpretar
    check (texto_crudo is not null or audio_path is not null)
);

create index on importaciones (obra_id, creada_en desc);

create table importacion_items (
  id              uuid primary key default gen_random_uuid(),
  importacion_id  uuid not null references importaciones(id) on delete cascade,
  orden           integer not null,
  -- Lo que propuso la IA, tal cual.
  descripcion     text not null,
  rubro_sugerido  text,
  cantidad        numeric(12,3),
  unidad          text,
  -- La IA no estaba segura del rubro. La pantalla lo marca y pregunta.
  rubro_dudoso    boolean not null default false,
  -- Lo que quedó después de que la persona lo revisó.
  descripcion_final text,
  rubro_id        uuid references rubros(id),
  descartado      boolean not null default false
);

create index on importacion_items (importacion_id, orden);

-- ──────────────────────────────────────────────────────── el bot
--
-- Idempotencia por wa_message_id: Meta reintenta los webhooks y sin esto un
-- egreso se carga dos veces.

create table wa_mensajes (
  id             uuid primary key default gen_random_uuid(),
  wa_message_id  text unique not null,
  -- E.164, como viene de Meta. Puede ser de alguien que no es usuario.
  telefono       text not null,
  usuario_id     uuid references usuarios(id),
  obra_id        uuid references obras(id) on delete set null,
  entrante       boolean not null,
  cuerpo         text,
  audio_path     text,
  -- Qué entendió el bot y qué hizo. Para poder reconstruir una discusión.
  intencion      text,
  movimiento_id  uuid references movimientos(id),
  -- Null hasta que la persona confirma. Nada que toque plata entra sin esto.
  confirmado_en  timestamptz,
  recibido_en    timestamptz not null default now()
);

create index on wa_mensajes (telefono, recibido_en desc);
create index on wa_mensajes (obra_id, recibido_en desc);

-- ─────────────────────────────────────────────────────── los planes
--
-- En una tabla y no en el código para poder cambiar un límite sin desplegar.
-- Bajar un límite NO echa a nadie: solo impide crecer más.

create table planes (
  codigo            codigo_plan primary key,
  obras_activas     integer,     -- null: sin límite
  miembros_por_obra integer,
  admins_por_obra   integer,
  importaciones_mes integer,
  audio             boolean not null default false,
  bot_completo      boolean not null default false,
  offline_completo  boolean not null default false,
  actualizado_en    timestamptz not null default now()
);

insert into planes (codigo, obras_activas, miembros_por_obra, admins_por_obra,
                    importaciones_mes, audio, bot_completo, offline_completo) values
  ('gratis', 2,    3,    1,    3,   false, false, false),
  ('pago',   null, null, null, 200, true,  true,  true);

/*
  Cuántas obras administra de verdad. El límite cuenta ADMINISTRACIÓN, no
  creación: si contara creación, alcanzaba con que otro cree la obra y te
  nombre administrador. Ver docs/PLANES-Y-COSTOS.md.
*/
create or replace function obras_administradas(p_usuario uuid)
returns integer language sql stable as $$
  select count(*)::integer
    from obra_miembros m
    join obras o on o.id = m.obra_id
   where m.usuario_id = p_usuario
     and m.rol = 'admin'
     and m.admin_suspendido_en is null
     and o.archivada_en is null;
$$;

-- ────────────────────────────────────────────────── panel de soporte
--
-- Se llama soporte y no admin porque `admin` ya es el administrador de una
-- obra. Mezclar los dos nombres es como se escapan los permisos.
--
-- El permiso NO vive acá: vive en un claim firmado del token. Esta tabla solo
-- registra lo que se hizo. Una columna `es_soporte` sería un objetivo.

create table soporte_acciones (
  id          bigserial primary key,
  actor_email citext not null,
  accion      text not null,
  objeto_tipo text,
  objeto_id   uuid,
  -- Obligatorio. Abrir una obra sin decir por qué no se puede.
  motivo      text not null check (length(trim(motivo)) > 0),
  antes       jsonb,
  despues     jsonb,
  ip          inet,
  creada_en   timestamptz not null default now()
);

create index on soporte_acciones (creada_en desc);
create index on soporte_acciones (objeto_tipo, objeto_id);
