-- ARQuentina · esquema inicial
--
-- Lo que manda acá es el libro de movimientos. Todo lo demás cuelga de él.
-- Los invariantes de plata están escritos como restricciones de la base, no
-- como comentarios: si el código tiene un error, la base lo rechaza.

create extension if not exists citext;
create extension if not exists pgcrypto;

-- ───────────────────────────────────────────────────────────── tipos

create type rol_obra    as enum ('admin', 'miembro');
create type tipo_obra   as enum ('refaccion', 'obra_nueva', 'edificio');
create type tipo_mov    as enum ('presupuesto', 'ingreso', 'egreso', 'cambio');
create type origen_dato as enum ('manual', 'texto', 'audio', 'whatsapp');
create type codigo_plan as enum ('gratis', 'pago');

-- Las monedas NO son un enum. Cada obra elige las suyas en ISO 4217; un enum
-- ataba la app a una obra argentina. La lista vive en una tabla para poder
-- agregar una sin desplegar.
create table monedas (
  codigo     char(3) primary key,
  nombre     text    not null,
  -- Dos como máximo. Ningún número de la app lleva más de dos decimales.
  decimales  smallint not null default 2 check (decimales between 0 and 2)
);

insert into monedas (codigo, nombre, decimales) values
  ('ARS', 'Peso argentino', 2),
  ('USD', 'Dólar estadounidense', 2),
  ('EUR', 'Euro', 2),
  ('UYU', 'Peso uruguayo', 2),
  ('CLP', 'Peso chileno', 0),
  ('PYG', 'Guaraní', 0),
  ('BOB', 'Boliviano', 2),
  ('BRL', 'Real', 2),
  ('PEN', 'Sol', 2),
  ('COP', 'Peso colombiano', 0),
  ('MXN', 'Peso mexicano', 2);

/*
  Las unidades en que se pide un material.

  `decimales = 0` significa que se pide entera: nadie compra media bolsa de
  cemento. Pero 2,5 m³ de hormigón y 12,75 m² de cerámico son compras normales,
  así que cada unidad dice cuántos decimales admite.

  Hasta tres. La plata lleva dos y eso no cambia: una cantidad de material no
  se suma a ningún libro, así que no corre el riesgo de que los números no
  cierren contra el banco.
*/
create table unidades (
  codigo      text primary key,
  abreviatura text not null,
  singular    text not null,
  plural      text not null,
  decimales   smallint not null check (decimales between 0 and 3)
);

insert into unidades (codigo, abreviatura, singular, plural, decimales) values
  -- Se piden enteras
  ('unidad', 'u', 'unidad', 'unidades', 0),
  ('bolsa', 'bolsa', 'bolsa', 'bolsas', 0),
  ('chapa', 'chapa', 'chapa', 'chapas', 0),
  ('cano', 'caño', 'caño', 'caños', 0),
  ('rollo', 'rollo', 'rollo', 'rollos', 0),
  ('balde', 'balde', 'balde', 'baldes', 0),
  ('lata', 'lata', 'lata', 'latas', 0),
  ('tubo', 'tubo', 'tubo', 'tubos', 0),
  ('barra', 'barra', 'barra', 'barras', 0),
  ('placa', 'placa', 'placa', 'placas', 0),
  ('pieza', 'pieza', 'pieza', 'piezas', 0),
  ('juego', 'juego', 'juego', 'juegos', 0),
  ('par', 'par', 'par', 'pares', 0),
  ('millar', 'millar', 'millar', 'millares', 0),
  ('palet', 'palet', 'palet', 'palets', 0),
  ('bidon', 'bidón', 'bidón', 'bidones', 0),
  ('cartucho', 'cartucho', 'cartucho', 'cartuchos', 0),
  ('viaje', 'viaje', 'viaje', 'viajes', 0),
  -- Se miden
  ('m', 'm', 'metro', 'metros', 2),
  ('m2', 'm²', 'metro cuadrado', 'metros cuadrados', 2),
  ('m3', 'm³', 'metro cúbico', 'metros cúbicos', 3),
  ('ml', 'ml', 'metro lineal', 'metros lineales', 2),
  ('kg', 'kg', 'kilo', 'kilos', 2),
  ('tn', 'tn', 'tonelada', 'toneladas', 3),
  ('l', 'l', 'litro', 'litros', 2),
  ('hora', 'h', 'hora', 'horas', 2),
  ('dia', 'día', 'día', 'días', 1);

-- ───────────────────────────────────────────────────────── usuarios

create table usuarios (
  id           uuid primary key default gen_random_uuid(),
  clerk_id     text unique not null,
  nombre       text not null,
  email        citext unique not null,
  -- E.164 con el + adelante. Único: un teléfono es una persona.
  telefono     text unique not null
                 check (telefono ~ '^\+[1-9][0-9]{7,14}$'),
  -- Verificado por WhatsApp, no por SMS. Hasta que no sea true, el bot lo ignora.
  telefono_ok  boolean not null default false,
  -- Descriptivo. NO da permisos: los permisos son por obra.
  oficio       text,
  plan         codigo_plan not null default 'gratis',
  plan_hasta   timestamptz,
  creado_en    timestamptz not null default now(),
  borrado_en   timestamptz
);

create index on usuarios (telefono) where telefono_ok;

-- ───────────────────────────────────────────────────────────── obras

create table obras (
  id                uuid primary key default gen_random_uuid(),
  nombre            text not null check (length(trim(nombre)) > 0),
  tipo              tipo_obra not null,
  direccion         text not null,
  ciudad            text not null,
  pais              char(2) not null,          -- ISO 3166-1, decide el formato de los números
  -- Las únicas de la app con más de dos decimales, y no son un número que
  -- alguien lea: son el pin del mapa. Con dos, el pin cae a un kilómetro de
  -- la obra. Seis dan once centímetros.
  lat               numeric(9,6),
  lng               numeric(9,6),
  place_id          text,
  moneda_principal  char(3) not null references monedas(codigo),
  moneda_secundaria char(3) references monedas(codigo),
  creada_por        uuid not null references usuarios(id),
  creada_en         timestamptz not null default now(),
  archivada_en      timestamptz,
  constraint monedas_distintas
    check (moneda_secundaria is null or moneda_secundaria <> moneda_principal)
);

create index on obras (creada_por) where archivada_en is null;

/*
  Devuelve true si la moneda es una de las dos que lleva la obra. La usan la
  restricción de las patas y la API.
*/
create or replace function moneda_de_la_obra(p_obra uuid, p_moneda char(3))
returns boolean language sql stable as $$
  select exists (
    select 1 from obras o
     where o.id = p_obra
       and p_moneda in (o.moneda_principal,
                        coalesce(o.moneda_secundaria, o.moneda_principal))
  );
$$;

-- ───────────────────────────────────────────────────────── membresías

create table obra_miembros (
  obra_id             uuid not null references obras(id) on delete cascade,
  usuario_id          uuid not null references usuarios(id) on delete cascade,
  rol                 rol_obra not null,
  -- Administración suspendida por baja de plan. Ver docs/PLANES-Y-COSTOS.md.
  admin_suspendido_en timestamptz,
  -- Cuándo tomó este lugar del plan. Impide rotar diez obras por dos lugares.
  slot_tomado_en      timestamptz,
  invitado_por        uuid references usuarios(id),
  creado_en           timestamptz not null default now(),
  primary key (obra_id, usuario_id)
);

create index on obra_miembros (usuario_id);

/*
  Administrador de verdad: tiene el rol Y no está suspendido. Todo chequeo de
  permiso de escritura pasa por acá; mirar `rol = 'admin'` a secas es el error
  que deja escribir en una obra congelada.
*/
create or replace function es_admin_efectivo(p_obra uuid, p_usuario uuid)
returns boolean language sql stable as $$
  select exists (
    select 1 from obra_miembros m
     where m.obra_id = p_obra and m.usuario_id = p_usuario
       and m.rol = 'admin' and m.admin_suspendido_en is null
  );
$$;

create table invitaciones (
  id          uuid primary key default gen_random_uuid(),
  obra_id     uuid not null references obras(id) on delete cascade,
  email       citext,
  telefono    text,
  rol         rol_obra not null default 'miembro',
  -- El token del link que le llega al mail a quien entra sin instalar nada.
  token       text unique not null,
  invitado_por uuid not null references usuarios(id),
  creada_en   timestamptz not null default now(),
  vence_en    timestamptz not null,
  usada_en    timestamptz,
  revocada_en timestamptz,
  constraint algun_contacto check (email is not null or telefono is not null)
);

create index on invitaciones (token) where usada_en is null and revocada_en is null;

-- ──────────────────────────────────────────────────────────── rubros

create table rubros (
  id       uuid primary key default gen_random_uuid(),
  -- null: es uno de los base, lo ven todas las obras.
  obra_id  uuid references obras(id) on delete cascade,
  nombre   text not null check (length(trim(nombre)) > 0),
  orden    smallint not null default 0,
  unique (obra_id, nombre)
);

insert into rubros (obra_id, nombre, orden) values
  (null, 'Albañilería', 10), (null, 'Plomería', 20), (null, 'Electricidad', 30),
  (null, 'Gas', 40), (null, 'Pintura', 50), (null, 'Carpintería', 60),
  (null, 'Herrería', 70), (null, 'Techos', 80), (null, 'Aberturas', 90),
  (null, 'Pisos y revestimientos', 100), (null, 'Movimiento de suelos', 110),
  (null, 'Estructura y hormigón', 120), (null, 'Climatización', 130),
  (null, 'Impermeabilización', 140), (null, 'Limpieza', 150),
  (null, 'Honorarios', 160), (null, 'Otros', 999);

-- ─────────────────────────────────────────────────────── movimientos

create table movimientos (
  id             uuid primary key default gen_random_uuid(),
  obra_id        uuid not null references obras(id) on delete cascade,
  tipo           tipo_mov not null,
  fecha          date not null,
  concepto       text not null check (length(trim(concepto)) > 0),
  rubro_id       uuid references rubros(id),
  -- Solo en los cambios: cuántas unidades de una moneda por una de la otra.
  -- Dos decimales, como todo lo demás. El dólar se cotiza a $1.245,50.
  cotizacion     numeric(14,2) check (cotizacion is null or cotizacion > 0),
  comprobante    text,
  origen         origen_dato not null default 'manual',
  -- Generado en el teléfono. Impide duplicar un movimiento encolado sin señal
  -- que se reenvía. Mismo papel que wa_message_id para el bot.
  id_cliente     text,
  wa_message_id  text unique,
  creado_por     uuid not null references usuarios(id),
  creado_en      timestamptz not null default now(),
  -- Un movimiento NO se borra. Se anula y queda a la vista quién y por qué.
  anulado_en     timestamptz,
  anulado_por    uuid references usuarios(id),
  motivo_anulado text,

  constraint cotizacion_solo_en_cambios
    check ((tipo = 'cambio') = (cotizacion is not null)),
  constraint anulacion_completa
    check (num_nulls(anulado_en, anulado_por, motivo_anulado) in (0, 3)),
  unique (obra_id, id_cliente)
);

create index on movimientos (obra_id, fecha desc) where anulado_en is null;
create index on movimientos (rubro_id) where anulado_en is null;

create table movimiento_patas (
  movimiento_id uuid not null references movimientos(id) on delete cascade,
  moneda        char(3) not null references monedas(codigo),
  -- Negativo saca plata, positivo la mete. NUNCA float.
  monto         numeric(16,2) not null check (monto <> 0),
  -- Una moneda no se repite dentro de un movimiento: si no, el saldo se
  -- calcularía sobre dos filas que deberían ser una.
  primary key (movimiento_id, moneda)
);

/*
  Las patas no pueden usar una moneda que la obra no lleva. Es un trigger y no
  un CHECK porque la obra está a dos tablas de distancia.
*/
create or replace function chequear_moneda_de_pata()
returns trigger language plpgsql as $$
declare v_obra uuid;
begin
  select obra_id into v_obra from movimientos where id = new.movimiento_id;
  if not moneda_de_la_obra(v_obra, new.moneda) then
    raise exception 'La obra % no lleva %', v_obra, new.moneda
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger patas_usan_moneda_de_la_obra
  before insert or update on movimiento_patas
  for each row execute function chequear_moneda_de_pata();

/*
  La forma de un movimiento según su tipo. Diferido al commit porque el
  movimiento se inserta antes que sus patas: validarlo fila por fila fallaría
  siempre.

    presupuesto / ingreso → 1 pata, positiva
    egreso                → 1 pata, negativa
    cambio                → 2 patas, monedas distintas, signos opuestos
*/
create or replace function chequear_forma_del_movimiento()
returns trigger language plpgsql as $$
declare
  v           record;
  v_mov_id    uuid;
  v_patas     int;
  v_positivas int;
  v_negativas int;
begin
  /*
    La misma función sirve a los dos triggers, y las dos tablas nombran al
    movimiento distinto: en `movimientos` es `id`, en `movimiento_patas` es
    `movimiento_id`. Leer el campo que no existe es un error en tiempo de
    ejecución, no un null, así que hay que elegirlo por tabla.

    En un DELETE no hay NEW y en un INSERT no hay OLD: tampoco se pueden
    coalescer, hay que mirar TG_OP.
  */
  if tg_table_name = 'movimientos' then
    v_mov_id := case when tg_op = 'DELETE' then old.id else new.id end;
  else
    v_mov_id := case when tg_op = 'DELETE' then old.movimiento_id
                     else new.movimiento_id end;
  end if;

  select m.id, m.tipo into v from movimientos m where m.id = v_mov_id;
  -- El movimiento se borró en la misma transacción: no hay forma que chequear.
  if not found then return null; end if;

  select count(*), count(*) filter (where monto > 0), count(*) filter (where monto < 0)
    into v_patas, v_positivas, v_negativas
    from movimiento_patas where movimiento_id = v_mov_id;

  if v.tipo = 'cambio' then
    if v_patas <> 2 then
      raise exception 'Un cambio lleva exactamente dos patas, tiene %', v_patas
        using errcode = 'check_violation';
    end if;
    if v_positivas <> 1 or v_negativas <> 1 then
      raise exception 'Un cambio saca de una moneda y mete en la otra: necesita una pata negativa y una positiva'
        using errcode = 'check_violation';
    end if;
    -- Que sean monedas distintas ya lo garantiza la clave primaria de las patas.
  else
    if v_patas <> 1 then
      raise exception 'Un % lleva exactamente una pata, tiene %', v.tipo, v_patas
        using errcode = 'check_violation';
    end if;
    if v.tipo = 'egreso' and v_negativas <> 1 then
      raise exception 'Un egreso saca plata: su pata va en negativo'
        using errcode = 'check_violation';
    end if;
    if v.tipo in ('presupuesto', 'ingreso') and v_positivas <> 1 then
      raise exception 'Un % mete plata: su pata va en positivo', v.tipo
        using errcode = 'check_violation';
    end if;
  end if;
  return null;
end;
$$;

create constraint trigger forma_del_movimiento
  after insert or update on movimientos
  deferrable initially deferred
  for each row execute function chequear_forma_del_movimiento();

create constraint trigger forma_del_movimiento_patas
  after insert or update or delete on movimiento_patas
  deferrable initially deferred
  for each row execute function chequear_forma_del_movimiento();

/*
  El saldo de cada moneda. No hay total combinado y no se convierte nada: se
  muestran los saldos uno al lado del otro.
*/
create or replace view saldos_obra as
select m.obra_id, p.moneda, sum(p.monto) as saldo
  from movimientos m
  join movimiento_patas p on p.movimiento_id = m.id
 where m.anulado_en is null
 group by m.obra_id, p.moneda;

-- ─────────────────────────────────────────────── tareas y materiales

create table tareas (
  id           uuid primary key default gen_random_uuid(),
  obra_id      uuid not null references obras(id) on delete cascade,
  rubro_id     uuid references rubros(id),
  descripcion  text not null check (length(trim(descripcion)) > 0),
  orden        integer not null default 0,
  origen       origen_dato not null default 'manual',
  creada_por   uuid not null references usuarios(id),
  creada_en    timestamptz not null default now(),
  -- Solo un administrador cierra una tarea. Queda quién y cuándo.
  hecha_en     timestamptz,
  hecha_por    uuid references usuarios(id),
  eliminada_en timestamptz,
  constraint hecha_completa check (num_nulls(hecha_en, hecha_por) in (0, 2))
);

create index on tareas (obra_id, rubro_id) where eliminada_en is null;

create table materiales (
  id            uuid primary key default gen_random_uuid(),
  obra_id       uuid not null references obras(id) on delete cascade,
  rubro_id      uuid references rubros(id),
  descripcion   text not null check (length(trim(descripcion)) > 0),
  -- Tres decimales: 1,250 tn de hierro. La plata lleva dos, las cantidades no
  -- se suman a ningún libro así que el riesgo no es el mismo.
  cantidad      numeric(12,3),
  unidad        text references unidades(codigo),
  orden         integer not null default 0,
  origen        origen_dato not null default 'manual',
  -- Cuando se compra, se ata al egreso. Así la lista de materiales y el libro
  -- de plata no cuentan historias distintas.
  movimiento_id uuid references movimientos(id),
  creado_por    uuid not null references usuarios(id),
  creado_en     timestamptz not null default now(),
  comprado_en   timestamptz,
  eliminado_en  timestamptz
);

create index on materiales (obra_id, rubro_id) where eliminado_en is null;

/*
  Una cantidad no puede llevar más decimales de los que su unidad admite. Sin
  esto, 1,5 bolsas de cemento llega al corralón por WhatsApp.
*/
create or replace function chequear_cantidad_del_material()
returns trigger language plpgsql as $$
declare v_decimales smallint;
begin
  if new.cantidad is null or new.unidad is null then return new; end if;
  select decimales into v_decimales from unidades where codigo = new.unidad;
  if v_decimales is null then return new; end if;
  if new.cantidad <> round(new.cantidad, v_decimales) then
    raise exception 'La unidad % admite % decimales, llegó %', new.unidad, v_decimales, new.cantidad
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger cantidad_segun_la_unidad
  before insert or update on materiales
  for each row execute function chequear_cantidad_del_material();
