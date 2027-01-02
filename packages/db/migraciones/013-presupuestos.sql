/*
  Los presupuestos del arquitecto.

  OJO con el nombre: hasta acá "presupuesto" en ARQuentina quería decir la
  plata que entró a la obra —el valor 'presupuesto' de `tipo_mov`—. Eso es otra
  cosa y ahora se llama dinero disponible. Un presupuesto, de acá en más, es lo
  que algo va a costar: plomería, electricidad, honorarios, adicionales.

  Tres diferencias con el libro de movimientos, y las tres son el punto:

  1. NO es plata que se movió, es una promesa de lo que va a costar. Por eso no
     toca `saldos_obra` ni entra al libro: si entrara, la caja de la obra diría
     que hay plata que nadie puso.
  2. Son privados de quien creó la obra. Un administrador invitado NO los ve.
     El permiso es de cada presupuesto, uno por uno: se le puede mostrar
     plomería al cliente y esconderle los honorarios.
  3. Lo que un presupuesto costaba ayer no se pisa. Un adicional es un renglón
     nuevo, igual que en el libro nada se borra: llevar ese registro es
     justamente para lo que existen.
*/

-- ─────────────────────────────────────────────────────── presupuestos

create table presupuestos (
  id       uuid primary key default gen_random_uuid(),
  obra_id  uuid not null references obras(id) on delete cascade,
  nombre   text not null check (length(trim(nombre)) > 0 and length(nombre) <= 120),
  -- Una sola moneda, y tiene que ser una de las dos de la obra. Un presupuesto
  -- en dólares y los pagos en pesos no se pueden restar sin inventar una
  -- cotización, así que el egreso que lo descuenta va en esta misma moneda.
  moneda   char(3) not null references monedas(codigo),
  /*
    Lo ven todos los de la obra. Apagado, lo ven el creador y los que estén en
    `presupuesto_accesos`. Es por presupuesto y no por obra a propósito: el
    número que un arquitecto no quiere al lado del presupuesto de plomería son
    sus honorarios.
  */
  visible_para_todos boolean not null default false,
  orden        integer not null default 0,
  creado_por   uuid not null references usuarios(id),
  creado_en    timestamptz not null default now(),
  eliminado_en timestamptz
);

create index on presupuestos (obra_id) where eliminado_en is null;

/*
  La moneda tiene que ser una de las que lleva la obra. Trigger y no CHECK
  porque la obra está en otra tabla. Es la misma función que usan las patas del
  libro: una sola definición de "moneda de esta obra".
*/
create or replace function chequear_moneda_del_presupuesto()
returns trigger language plpgsql as $$
begin
  if not moneda_de_la_obra(new.obra_id, new.moneda) then
    raise exception 'La obra % no lleva %', new.obra_id, new.moneda
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger presupuesto_usa_moneda_de_la_obra
  before insert or update on presupuestos
  for each row execute function chequear_moneda_del_presupuesto();

-- ───────────────────────────────────────────────────────── renglones

/*
    original     → lo que se presupuestó al principio. Uno solo por presupuesto.
    ajuste       → un adicional (positivo) o una quita (negativo). Los que
                   quieran. El signo dice cuál es; no hacen falta dos valores.
    pagado_antes → lo que ya estaba pagado cuando se cargó el presupuesto acá.
                   No cambia el costo, baja el saldo.
*/
create type tipo_renglon as enum ('original', 'ajuste', 'pagado_antes');

create table presupuesto_renglones (
  id             uuid primary key default gen_random_uuid(),
  presupuesto_id uuid not null references presupuestos(id) on delete cascade,
  tipo           tipo_renglon not null,
  -- En centavos como todo, y nunca cero: un renglón de cero no dice nada.
  monto          numeric(16,2) not null check (monto <> 0),
  motivo         text not null check (length(trim(motivo)) > 0 and length(motivo) <= 300),
  fecha          date not null,
  creado_por     uuid not null references usuarios(id),
  creado_en      timestamptz not null default now(),
  -- Un renglón tampoco se borra. Mismo criterio que un movimiento.
  anulado_en     timestamptz,
  anulado_por    uuid references usuarios(id),
  motivo_anulado text,
  constraint anulacion_completa_del_renglon
    check (num_nulls(anulado_en, anulado_por, motivo_anulado) in (0, 3)),
  -- Lo ya pagado y el original son plata que existió: van en positivo.
  constraint signo_segun_el_tipo
    check (tipo = 'ajuste' or monto > 0)
);

create index on presupuesto_renglones (presupuesto_id) where anulado_en is null;

/*
  Un solo "original" vivo por presupuesto. Sin esto, dos originales harían que
  el costo fuera la suma de los dos y nadie se daría cuenta mirando la pantalla:
  diría un número más grande, que es exactamente el error que no se ve.
*/
create unique index un_solo_original_por_presupuesto
    on presupuesto_renglones (presupuesto_id)
 where tipo = 'original' and anulado_en is null;

-- ──────────────────────────────────────────────────────────── accesos

create table presupuesto_accesos (
  presupuesto_id uuid not null references presupuestos(id) on delete cascade,
  usuario_id     uuid not null references usuarios(id) on delete cascade,
  dado_por       uuid not null references usuarios(id),
  creado_en      timestamptz not null default now(),
  primary key (presupuesto_id, usuario_id)
);

create index on presupuesto_accesos (usuario_id);

-- ─────────────────────────────────────────────────────── imputaciones

/*
  Qué egreso descuenta de qué presupuesto.

  Está en su propia tabla y no como una columna de `movimientos` por una razón
  de permisos, no de orden: el libro de movimientos lo ve toda la obra. Si el
  vínculo viviera en `movimientos`, cada lectura del libro se llevaría el dato
  puesto y esconderlo dependería de que cada consulta se acuerde de borrarlo.
  Acá hay que pedirlo con un join, y el join lleva el chequeo de acceso
  adentro: lo que no se pide, no se ve.

  Clave primaria en `movimiento_id`: un egreso descuenta de un presupuesto, no
  de dos. El día que haga falta partir un pago entre varios, se cae esta clave
  y aparece una columna de monto; hasta entonces el monto sale del movimiento y
  no hay dos lugares que puedan contar distinto.
*/
create table presupuesto_imputaciones (
  movimiento_id  uuid primary key references movimientos(id) on delete cascade,
  presupuesto_id uuid not null references presupuestos(id) on delete cascade,
  creado_por     uuid not null references usuarios(id),
  creado_en      timestamptz not null default now()
);

create index on presupuesto_imputaciones (presupuesto_id);

/*
  Que la imputación tenga sentido: mismo obra, que sea un egreso, y que el
  egreso esté en la moneda del presupuesto.

  Diferido al commit como la forma del movimiento, y por lo mismo: cuando se
  carga un egreso imputado, el movimiento, sus patas y la imputación entran en
  la misma transacción y las patas todavía no están cuando se inserta la fila.
*/
create or replace function chequear_imputacion()
returns trigger language plpgsql as $$
declare
  v_obra_mov   uuid;
  v_tipo       tipo_mov;
  v_obra_pre   uuid;
  v_moneda_pre char(3);
  v_patas      int;
begin
  select m.obra_id, m.tipo into v_obra_mov, v_tipo
    from movimientos m where m.id = new.movimiento_id;
  -- Se borró en la misma transacción: no hay nada que chequear.
  if not found then return null; end if;

  select p.obra_id, p.moneda into v_obra_pre, v_moneda_pre
    from presupuestos p where p.id = new.presupuesto_id;
  if not found then return null; end if;

  if v_obra_mov <> v_obra_pre then
    raise exception 'El movimiento y el presupuesto no son de la misma obra'
      using errcode = 'check_violation';
  end if;

  if v_tipo <> 'egreso' then
    raise exception 'Solo un egreso se descuenta de un presupuesto, llegó un %', v_tipo
      using errcode = 'check_violation';
  end if;

  select count(*) into v_patas
    from movimiento_patas pa
   where pa.movimiento_id = new.movimiento_id and pa.moneda = v_moneda_pre;
  if v_patas <> 1 then
    raise exception 'El egreso no está en %, que es la moneda de ese presupuesto', v_moneda_pre
      using errcode = 'check_violation';
  end if;

  return null;
end;
$$;

create constraint trigger imputacion_valida
  after insert or update on presupuesto_imputaciones
  deferrable initially deferred
  for each row execute function chequear_imputacion();

-- ─────────────────────────────────────────────────────────── permisos

/*
  Quién ve un presupuesto.

  Tres puertas, y hay que estar en la obra para cruzar cualquiera:

    · lo creó la obra quien pregunta,
    · el presupuesto está abierto a todos los de la obra, o
    · le dieron acceso a ese presupuesto.

  Soporte NO está en la lista, y es a propósito. `soporte_abrio` le da a
  soporte las pantallas de la obra como administrador durante una hora, que es
  lo que hace falta cuando alguien escribe porque un número de la caja está
  mal. Los honorarios de un arquitecto no son ese número. Si algún día hace
  falta, el creador da acceso; que se lo tenga que dar es la diferencia.
*/
create or replace function ve_presupuesto(p_presupuesto uuid, p_usuario uuid)
returns boolean language sql stable as $$
  select exists (
    select 1
      from presupuestos p
      join obras o on o.id = p.obra_id
     where p.id = p_presupuesto
       and p.eliminado_en is null
       and exists (select 1 from obra_miembros m
                    where m.obra_id = p.obra_id and m.usuario_id = p_usuario)
       and (o.creada_por = p_usuario
            or p.visible_para_todos
            or exists (select 1 from presupuesto_accesos a
                        where a.presupuesto_id = p.id and a.usuario_id = p_usuario))
  );
$$;

/*
  Quién crea, edita y carga adicionales: solo quien creó la obra, y solo si
  además administra de verdad.

  Lo segundo no sobra. Al bajar de plan la obra se congela —se ve entera, no se
  escribe nada—, y sin `es_admin_efectivo` el creador seguiría cargando
  adicionales en una obra congelada. Es el mismo error que mirar `rol = 'admin'`
  a secas.
*/
create or replace function administra_presupuestos(p_obra uuid, p_usuario uuid)
returns boolean language sql stable as $$
  select exists (
    select 1 from obras o
     where o.id = p_obra
       and o.creada_por = p_usuario
       and es_admin_efectivo(o.id, p_usuario)
  );
$$;

-- ──────────────────────────────────────────────────────────── saldos

/*
  El costo, lo pagado y lo que queda de cada presupuesto.

  Ninguno de los tres es una columna, y eso es la mitad del diseño: el saldo
  sale de una resta cada vez que se mira. Si fuera un número guardado, anular
  un egreso imputado lo dejaría mal para siempre y nadie se enteraría —el
  egreso ya no está en el libro pero el presupuesto seguiría descontado—.

  Las patas de un egreso son negativas, así que lo imputado se suma en
  negativo y se da vuelta con el menos.
*/
create or replace view presupuesto_saldos as
select p.id as presupuesto_id,
       p.obra_id,
       p.moneda,
       t.costo,
       t.pagado,
       t.costo - t.pagado as saldo
  from presupuestos p
 cross join lateral (
   select
     coalesce((select sum(r.monto) from presupuesto_renglones r
                where r.presupuesto_id = p.id and r.anulado_en is null
                  and r.tipo in ('original', 'ajuste')), 0) as costo,
     coalesce((select sum(r.monto) from presupuesto_renglones r
                where r.presupuesto_id = p.id and r.anulado_en is null
                  and r.tipo = 'pagado_antes'), 0)
     + coalesce((select sum(-pa.monto)
                   from presupuesto_imputaciones i
                   join movimientos m      on m.id = i.movimiento_id
                   join movimiento_patas pa on pa.movimiento_id = m.id
                                          and pa.moneda = p.moneda
                  where i.presupuesto_id = p.id and m.anulado_en is null), 0) as pagado
 ) t
 where p.eliminado_en is null;

comment on table presupuestos is
  'Lo que algo va a costar, no plata que se movió. Privado de quien creó la obra '
  'salvo que lo abra. No entra al libro de movimientos ni a saldos_obra.';

comment on table presupuesto_imputaciones is
  'Qué egreso descuenta de qué presupuesto. Tabla aparte y no columna de movimientos: '
  'el libro lo ve toda la obra y esto no.';
