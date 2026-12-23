-- ARQuentina · cuentas de cortesía y el mes de prueba

/*
  Dos clases de cuenta:

    normal     sujeta al ciclo de pago. Arranca con un mes de plan pago y
               después queda en gratis salvo que pague.
    cortesia   siempre tiene todas las funciones, pague o no. No vence, no se
               corrobora pago, nada la baja de plan. La da soporte a mano.
*/
create type tipo_cuenta as enum ('normal', 'cortesia');

alter table usuarios
  add column tipo_cuenta tipo_cuenta not null default 'normal';

-- Todo el que se registra arranca con un mes de plan pago.
alter table usuarios alter column plan set default 'pago';

/*
  Una cuenta normal con plan pago TIENE que decir hasta cuándo. Sin esto, un
  update mal escrito deja a alguien con plan pago para siempre sin que nadie lo
  haya decidido: «pago sin vencimiento» solo existe como cortesía, y la
  cortesía se otorga a mano y queda registrada.
*/
alter table usuarios
  add constraint pago_normal_tiene_vencimiento
    check (tipo_cuenta = 'cortesia' or plan <> 'pago' or plan_hasta is not null);

comment on column usuarios.plan_hasta is
  'Cuándo se termina el plan pago. En una cuenta de cortesía se ignora.';

/*
  Qué plan corre de verdad ahora mismo.

  Es lo que tienen que mirar los permisos y los límites, no la columna `plan`:
  una cuenta con plan pago y `plan_hasta` vencido está en gratis aunque la
  columna diga otra cosa.
*/
create or replace function plan_efectivo(p_usuario uuid, p_ahora timestamptz default now())
returns codigo_plan language sql stable as $$
  select case
           when u.tipo_cuenta = 'cortesia' then 'pago'::codigo_plan
           when u.plan = 'gratis' then 'gratis'::codigo_plan
           when u.plan_hasta is null then 'gratis'::codigo_plan
           when u.plan_hasta > p_ahora then 'pago'::codigo_plan
           else 'gratis'::codigo_plan
         end
    from usuarios u
   where u.id = p_usuario;
$$;

/*
  Las que de verdad pagan. Para el panel.

  La cortesía NO cuenta acá, y es importante: si contara, el número de
  conversión mentiría, y ese número es justo el que hace falta para poner el
  precio. Una cuenta de prueba tampoco cuenta hasta que no pague.
*/
create or replace view cuentas_que_pagan as
select u.id, u.email, u.plan_hasta
  from usuarios u
 where u.tipo_cuenta = 'normal'
   and u.plan = 'pago'
   and u.plan_hasta > now()
   -- Dejar afuera el mes de regalo: una prueba todavía no es una venta.
   and u.plan_hasta > u.creado_en + interval '30 days';

create index on usuarios (tipo_cuenta) where tipo_cuenta = 'cortesia';
create index on usuarios (plan_hasta) where plan = 'pago' and tipo_cuenta = 'normal';
