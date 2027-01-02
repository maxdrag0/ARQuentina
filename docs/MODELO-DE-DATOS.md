# Modelo de datos

Postgres. Los montos van en `NUMERIC`, nunca en `float`: con `float` los centavos se pierden al sumar.

## El problema central: dos monedas

Una obra puede tener presupuesto en pesos y en dólares. Se puede gastar de cualquiera de los dos, y se puede pasar dólares a pesos con una cotización que cambia cada vez.

Si se guarda un solo monto por movimiento, al primer cambio de moneda los números dejan de cerrar. La solución es que **un movimiento tenga una o dos patas**, y cada pata toque una sola moneda:

| Movimiento | Patas |
|---|---|
| Presupuesto inicial | `+18.000.000 ARS` y `+12.000 USD` |
| Egreso en pesos | `−385.400 ARS` |
| Egreso en dólares | `−1.200 USD` |
| Ingreso en pesos | `+3.000.000 ARS` |
| Cambio de dólares a pesos | `−2.000 USD` y `+2.490.000 ARS`, con cotización 1.245 |

El saldo de cada moneda es la suma de sus patas. Nunca se convierte nada para mostrar un total: se muestran los dos saldos, uno al lado del otro.

## Tablas

```sql
create type rol_obra      as enum ('admin', 'miembro');
create type tipo_obra     as enum ('refaccion', 'obra_nueva', 'edificio');
create type tipo_mov      as enum ('presupuesto_inicial', 'ingreso', 'egreso', 'cambio');
-- Las monedas NO son un enum: cada obra elige las suyas en ISO 4217.
-- Un enum ataba la app a una obra argentina.
create type origen_dato   as enum ('web', 'celular', 'whatsapp', 'importacion');

create table usuarios (
  id              uuid primary key default gen_random_uuid(),
  nombre          text not null,
  apellido        text,
  email           citext unique not null,
  telefono        text unique not null,          -- E.164: +5493415124408
  telefono_ok     boolean not null default false,
  oficio          text,                          -- descriptivo, no da permisos
  creado_en       timestamptz not null default now()
);

create table obras (
  id              uuid primary key default gen_random_uuid(),
  nombre          text not null,
  tipo            tipo_obra not null,
  direccion       text not null,
  ciudad          text not null,
  provincia       text,
  lat             numeric(9,6),                   -- la única excepción a los dos decimales: es el pin del mapa
  lng             numeric(9,6),
  place_id        text,                          -- Google Places
  pais            char(2) not null,            -- ISO 3166-1, sale del buscador de direcciones
  moneda_principal  char(3) not null,          -- ISO 4217: 'ARS', 'EUR', 'CLP'...
  moneda_secundaria char(3),                   -- null: la obra lleva una sola
  constraint monedas_distintas
    check (moneda_secundaria is null or moneda_secundaria <> moneda_principal),
  creada_por      uuid not null references usuarios(id),
  creada_en       timestamptz not null default now(),
  archivada_en    timestamptz
);

create table obra_miembros (
  obra_id         uuid not null references obras(id) on delete cascade,
  usuario_id      uuid not null references usuarios(id),
  rol             rol_obra not null default 'miembro',
  oficio_en_obra  text,                           -- "plomero", "clienta"
  invitado_por    uuid references usuarios(id),
  acepto_en       timestamptz,
  primary key (obra_id, usuario_id)
);

create table invitaciones (
  id              uuid primary key default gen_random_uuid(),
  obra_id         uuid not null references obras(id) on delete cascade,
  email           citext,
  telefono        text,
  rol             rol_obra not null default 'miembro',
  token           text unique not null,
  expira_en       timestamptz not null,
  usada_en        timestamptz,
  check (email is not null or telefono is not null)
);
```

### El libro de movimientos

```sql
create table movimientos (
  id              uuid primary key default gen_random_uuid(),
  obra_id         uuid not null references obras(id) on delete cascade,
  tipo            tipo_mov not null,
  concepto        text not null,
  rubro_id        uuid references rubros(id),
  fecha           date not null,
  nota            text,
  cotizacion      numeric(14,2),                  -- solo para tipo = 'cambio'
  origen          origen_dato not null default 'celular',
  wa_message_id   text unique,                    -- idempotencia del bot
  creado_por      uuid not null references usuarios(id),
  creado_en       timestamptz not null default now(),
  anulado_en      timestamptz,
  anulado_por     uuid references usuarios(id),
  motivo_anulado  text,
  check (tipo <> 'cambio' or cotizacion is not null)
);

create table movimiento_patas (
  id              bigserial primary key,
  movimiento_id   uuid not null references movimientos(id) on delete cascade,
  moneda          char(3) not null,
  monto           numeric(16,2) not null,         -- con signo: negativo si sale
  unique (movimiento_id, moneda),
  check (monto <> 0)
);

create index on movimientos (obra_id, fecha desc);
create index on movimiento_patas (movimiento_id);
```

**Un movimiento no se borra, se anula.** `anulado_en` lo saca de los saldos y lo deja visible tachado, con quién lo anuló y por qué. Borrar plata de una obra compartida rompe la confianza que es el punto de la app.

### Invariantes que hay que testear

Van en `packages/core` y se prueban sin base de datos:

1. Un `cambio` tiene exactamente dos patas, de monedas distintas y signos opuestos.
1b. Ninguna pata usa una moneda que la obra no tenga configurada.
1c. Una obra sin `moneda_secundaria` no admite movimientos de tipo `cambio`.
2. En un `cambio`, `|pata_destino| = |pata_origen| × cotizacion`, redondeado a 2 decimales.
3. Un `egreso` tiene una sola pata, negativa. Un `ingreso`, una sola, positiva.
4. Un `presupuesto_inicial` tiene una o dos patas, todas positivas, y hay uno solo por obra.
5. El saldo de una moneda es la suma de las patas de esa moneda en movimientos no anulados.
6. Ninguna función devuelve un total que mezcle monedas.

### Saldos

```sql
create view saldos_obra as
select m.obra_id, p.moneda, sum(p.monto) as saldo
from movimientos m
join movimiento_patas p on p.movimiento_id = m.id
where m.anulado_en is null
group by m.obra_id, p.moneda;
```

Para el porcentaje ejecutado que muestran las tarjetas: egresos en pesos sobre todo lo que entró en pesos (presupuesto inicial, ingresos y lo que llegó por cambios). Se calcula por moneda y no se mezcla.

## Tareas y materiales

```sql
create table rubros (
  id              uuid primary key default gen_random_uuid(),
  obra_id         uuid references obras(id) on delete cascade,  -- null = rubro base
  nombre          text not null,
  orden           smallint not null default 100
);

create table tareas (
  id              uuid primary key default gen_random_uuid(),
  obra_id         uuid not null references obras(id) on delete cascade,
  rubro_id        uuid references rubros(id),
  titulo          text not null,
  terminada_en    timestamptz,
  terminada_por   uuid references usuarios(id),
  origen          origen_dato not null default 'web',
  importacion_id  uuid references importaciones(id),
  creada_por      uuid not null references usuarios(id),
  creada_en       timestamptz not null default now(),
  orden           integer not null default 0
);

create table materiales (
  id              uuid primary key default gen_random_uuid(),
  obra_id         uuid not null references obras(id) on delete cascade,
  rubro_id        uuid references rubros(id),
  titulo          text not null,
  cantidad        numeric(12,2),
  unidad          text,                            -- u, m, m2, kg, bolsa
  comprado_en     timestamptz,
  comprado_por    uuid references usuarios(id),
  movimiento_id   uuid references movimientos(id),  -- con qué egreso se pagó
  origen          origen_dato not null default 'web',
  importacion_id  uuid references importaciones(id),
  creada_por      uuid not null references usuarios(id),
  creada_en       timestamptz not null default now(),
  orden           integer not null default 0
);
```

`movimiento_id` en materiales conecta la compra con el egreso que la pagó. Sirve para responder "este cerámico, ¿cuánto salió?" sin buscar a mano.

### Rubros base

Albañilería, plomería, electricidad, gas, pintura, carpintería, herrería, techos, aberturas, pisos y revestimientos, movimiento de suelos, estructura y hormigón, climatización, impermeabilización, limpieza, honorarios, otros.

Cada obra puede agregar los suyos. Los base entran con `obra_id` nulo.

## Rastro de las importaciones

Guarda qué propuso la IA y qué confirmó la persona. Sin esto no se puede revisar un error de clasificación.

```sql
create table importaciones (
  id              uuid primary key default gen_random_uuid(),
  obra_id         uuid not null references obras(id) on delete cascade,
  origen          text not null,                   -- 'texto' | 'audio'
  texto_crudo     text,
  audio_path      text,
  transcripcion   text,
  modelo          text,                            -- claude-opus-5-6
  respuesta_cruda jsonb,
  creada_por      uuid not null references usuarios(id),
  creada_en       timestamptz not null default now(),
  confirmada_en   timestamptz
);

create table importacion_items (
  id               bigserial primary key,
  importacion_id   uuid not null references importaciones(id) on delete cascade,
  tipo             text not null,                  -- 'tarea' | 'material'
  propuesta        jsonb not null,
  rubro_sugerido   text,
  rubro_dudoso     boolean not null default false,
  aceptado         boolean
);
```

## Permisos

Con la decisión de que todos ven todo, quedan dos roles.

| Acción | admin | miembro |
|---|---|---|
| Ver saldos, movimientos, tareas y materiales | sí | sí |
| Cargar o anular un movimiento | sí | no |
| Crear o editar tareas y materiales | sí | no |
| Marcar una tarea terminada | sí | no |
| Marcar un material comprado | sí | no |
| Importar una lista o un audio | sí | no |
| Invitar gente y nombrar administradores | sí | no |
| Pedirle cosas al bot | sí | solo consultas |
| Cargar plata por el bot | sí | no |
| Archivar la obra | solo quien la creó | no |
| Ver los presupuestos | solo con acceso a cada uno | solo con acceso a cada uno |
| Crear presupuestos y cargar adicionales | solo quien la creó | no |
| Descontar un egreso de un presupuesto | sí, si lo ve | no |

Un miembro no escribe nada. Ve todo y no toca nada, ni siquiera para dar una tarea por terminada: eso lo hace un administrador. Queda registrado quién la cerró y cuándo.

La consecuencia hay que tenerla presente: el plomero termina el trabajo y le avisa al arquitecto por afuera, y el arquitecto la cierra. Si más adelante eso molesta, la salida sin romper el modelo es que el miembro pueda *proponer* que una tarea está lista y el administrador la confirme de un toque.

La tabla se escribe una sola vez, en `packages/core/permisos.ts`, y la usan la API, la web y el celular. La interfaz esconde lo que no se puede hacer; la API lo rechaza igual, porque esconder un botón no es un permiso.

## Presupuestos

Dos cosas distintas se llamaban «presupuesto». La que ya existía es **el dinero
disponible** de la obra: plata que entró, vive en el libro de movimientos y la ve
toda la obra. Un **presupuesto**, de acá en más, es lo que algo va a costar
—plomería, electricidad, honorarios, adicionales— y es privado de quien creó la obra.

```
presupuestos            id, obra_id, nombre, moneda, visible_para_todos, orden
presupuesto_renglones   presupuesto_id, tipo, monto, motivo, fecha, anulado_*
presupuesto_accesos     presupuesto_id, usuario_id, dado_por
presupuesto_imputaciones  movimiento_id (PK), presupuesto_id
```

No tocan `saldos_obra` ni entran al libro. Si entraran, la caja diría que hay plata
que nadie puso: un presupuesto es una promesa, no un movimiento.

### Los renglones, y por qué no hay una columna `costo`

Un presupuesto nace con un renglón `original` y cambia agregando renglones, nunca
pisando un número:

| tipo | qué es | signo |
|---|---|---|
| `original` | lo que se presupuestó al principio. Uno solo vivo, lo impone un índice único | positivo |
| `ajuste` | un adicional (positivo) o una quita (negativo). Los que haga falta | cualquiera |
| `pagado_antes` | lo que ya estaba pagado al cargarlo en la app. No cambia el costo | positivo |

El signo del `ajuste` decide si es adicional o quita; no hacen falta dos valores en el
enum. Llevar ese registro es para lo que existen los presupuestos: con una columna
`costo` que se actualiza, el adicional desaparece y al mes siguiente nadie sabe que
esos 300.000 entraron después ni por qué.

### El saldo se calcula, no se guarda

La vista `presupuesto_saldos` da los tres números:

```
costo  = suma de los renglones original y ajuste, sin los anulados
pagado = renglones pagado_antes + los egresos imputados, sin los anulados
saldo  = costo − pagado
```

Si el saldo fuera una columna, anular un egreso imputado la dejaría mal para siempre:
el egreso ya no está en el libro pero el presupuesto seguiría descontado, y nadie se
enteraría. Calculado, el saldo vuelve solo.

Puede quedar en negativo y la pantalla lo muestra en rojo, igual que la caja. En una
obra se paga de más y después se negocia el adicional: un número que se niega a ser
negativo esconde justo eso.

### Quién ve qué

El permiso es **de cada presupuesto**, no de la obra. Eso es lo que permite mostrarle
plomería al cliente y esconderle los honorarios; con un permiso por obra, o ve todo o
no ve nada, y el caso que importa —los honorarios— se queda sin cubrir.

`ve_presupuesto(presupuesto, usuario)` abre tres puertas, y hay que estar en la obra
para cruzar cualquiera: lo creó la obra quien pregunta, el presupuesto está abierto a
todos, o le dieron acceso a ese presupuesto.

`administra_presupuestos(obra, usuario)` es más angosta: solo quien creó la obra, y
solo si además es administrador efectivo. Sin lo segundo seguiría cargando adicionales
en una obra congelada por baja de plan.

**Soporte no los ve.** `soporte_abrio` le da las pantallas de la obra como
administrador durante una hora, que es lo que hace falta cuando alguien escribe porque
un número de la caja está mal. Los honorarios de un arquitecto no son ese número. Si
hace falta, el creador da acceso; que se lo tenga que dar es la diferencia.

### La imputación está en su propia tabla

El libro de movimientos lo ve toda la obra; de qué presupuesto se descuenta un egreso,
no. Si el vínculo fuera una columna de `movimientos`, cada lectura del libro se
llevaría el dato puesto y esconderlo dependería de que cada consulta se acuerde de
borrarlo. En una tabla aparte hay que pedirlo con un join, y el join lleva el chequeo
de acceso adentro: **lo que no se pide, no se ve.**

La clave primaria está en `movimiento_id`: un egreso descuenta de un presupuesto, no de
dos. El monto no se guarda, sale del movimiento. Un trigger diferido exige que sean de
la misma obra, que el movimiento sea un egreso y que esté en la moneda del presupuesto.

### Invariantes que hay que testear

- Un administrador invitado no ve ni crea presupuestos, aunque administre todo lo demás.
- Abrir uno a todos no abre los otros.
- Sacarle el acceso a alguien lo deja afuera en el acto.
- No se le da acceso a quien no está en la obra.
- Anular un egreso imputado devuelve el saldo del presupuesto.
- Un egreso en otra moneda no se imputa.
- Quien no ve el presupuesto no ve la marca del egreso en el libro.
- Pasarse del saldo no es un error: queda en negativo.

## Límites del plan

El plan vive en el usuario, no en la obra.

```sql
alter table usuarios
  add column plan        text not null default 'gratis'
      check (plan in ('gratis', 'pago')),
  add column plan_hasta  timestamptz;   -- null en gratis
```

El límite **no cuenta las obras que creaste, cuenta las obras activas donde sos administrador**. Si contara las creadas se escapa por la promoción: alguien crea sus obras gratis y después lo nombran administrador de otras.

```sql
create or replace function obras_administradas(p_usuario uuid)
returns integer language sql stable as $
  select count(*)::int
    from obra_miembros m
    join obras o on o.id = m.obra_id
   where m.usuario_id = p_usuario
     and m.rol = 'admin'
     and o.archivada_en is null;
$;
```

Límites por plan, en `packages/core/planes.ts`:

| | gratis | pago |
|---|---|---|
| `maxObrasAdministradas` | 2 | sin límite |
| `maxMiembrosPorObra` | 3 | sin límite |
| `maxAdminsPorObra` | 1 | sin límite |
| `importacionesPorMes` | 3 | 200 |
| `audio` | no | sí |
| `botCompleto` | no | sí |

### Dónde se controla

Tres puntos, no uno. El segundo es el que cierra el agujero.

| Acción | A quién se le mira el plan y el contador |
|---|---|
| Crear una obra | a quien la crea |
| Nombrar administrador a alguien | **al otro**, no a quien lo nombra |
| Aceptar una invitación con rol `admin` | a quien acepta |

```ts
// packages/core/planes.ts — el mismo chequeo en los tres puntos
export function puedeAdministrarOtraObra(usuario: Usuario, administradas: number) {
  const tope = limites(usuario.plan).maxObrasAdministradas;
  return tope === null || administradas < tope;
}
```

Al promover, la API carga el usuario **destino**, cuenta sus obras administradas y aplica el tope de **su** plan. Si no entra, rechaza con un error que la interfaz pueda mostrar con nombre y número, no un «no se pudo» genérico.

### Invariantes

Se testean sin base, como los del libro de movimientos.

1. Nadie con plan gratis administra más de 2 obras activas al mismo tiempo.
2. Archivar una obra baja en uno el contador de cada uno de sus administradores.
3. Bajar a alguien de administrador a miembro baja su contador en uno.
4. Toda obra activa tiene al menos un administrador: bajar al último se rechaza.
5. Entrar como miembro nunca toca ningún contador ni se rechaza por plan.
6. Bajar de plan pago a gratis no borra ninguna membresía ni cambia ningún `rol` guardado.

## Qué pasa al dejar de pagar

Alguien administra diez obras con plan pago y deja de pagar. El rol no se borra: **se suspende**.

```sql
alter table obra_miembros
  add column admin_suspendido_en timestamptz,
  add column slot_tomado_en      timestamptz;
```

El rol guardado sigue siendo `admin`. Lo que manda es el **rol efectivo**:

```sql
create or replace function es_admin_efectivo(p_usuario uuid, p_obra uuid)
returns boolean language sql stable as $
  select exists (
    select 1 from obra_miembros
     where usuario_id = p_usuario
       and obra_id = p_obra
       and rol = 'admin'
       and admin_suspendido_en is null
  );
$;
```

### Cuáles quedan

**Las dos más viejas por fecha de creación de la obra.** Es el criterio menos discutible: no depende de cuánto se usó ni de cuánta plata tiene adentro, y el usuario puede predecirlo sin que se lo expliquen.

```sql
-- al bajar de plan: suspender todas menos las N más viejas
with conservadas as (
  select m.obra_id
    from obra_miembros m
    join obras o on o.id = m.obra_id
   where m.usuario_id = :usuario
     and m.rol = 'admin'
     and m.admin_suspendido_en is null
     and o.archivada_en is null
   order by o.creada_en asc
   limit :tope
)
update obra_miembros m
   set admin_suspendido_en = now()
  from obras o
 where o.id = m.obra_id
   and m.usuario_id = :usuario
   and m.rol = 'admin'
   and m.admin_suspendido_en is null
   and o.archivada_en is null
   and m.obra_id not in (select obra_id from conservadas);
```

### Una obra con la administración suspendida

- **Se sigue viendo entera.** Los saldos, los movimientos, las tareas, todo. Para el administrador suspendido y para los miembros por igual.
- **No se escribe nada.** Ni movimientos, ni tareas, ni invitaciones, ni el bot.
- **No queda huérfana.** La fila de administrador sigue ahí, suspendida. Volver a pagar la reactiva en el acto, sin tocar nada.
- **Se marca en la lista** para que se vea sin entrar.

Que el cliente la siga viendo es deliberado: la obra es suya tanto como del arquitecto, y que el arquitecto deje de pagarnos no es motivo para esconderle sus propios números.

### Nada se reactiva solo

Esta es la regla que evita el prendido y apagado permanente.

**Una obra suspendida solo vuelve si el usuario la elige, una por una.** Ningún otro evento la reactiva: ni archivar otra obra, ni marcar una tarea terminada, ni cerrar un rubro, ni que pase el mes.

Si alguien archiva una de las dos activas, queda con un lugar libre y **la pantalla le pregunta cuál quiere traer de vuelta**. No elige el sistema.

```ts
// El único camino de vuelta. No hay recálculo automático en ningún lado.
export function puedeTomarElSlot(m: ObraMiembro, ahora: Date) {
  if (!m.slotTomadoEn) return true;
  return diasEntre(m.slotTomadoEn, ahora) >= DIAS_DE_ESPERA; // 30
}
```

**Después de traer una obra de vuelta, ese lugar queda tomado 30 días.** Sin esa espera, alguien con diez obras rota dos lugares todos los días y tiene las diez gratis. Treinta días no molesta a quien archivó una obra terminada y arranca otra, que es el caso real, y hace impracticable la rotación.

### Invariantes del congelamiento

7. Al bajar de plan, la cantidad de obras con administración efectiva es exactamente el tope del plan nuevo, o menos.
8. Las que quedan son las de `creada_en` más antigua.
9. Ninguna acción que no sea una elección explícita del usuario cambia `admin_suspendido_en` a `null`.
10. Una obra con la administración suspendida rechaza toda escritura y permite toda lectura.
11. Volver al plan pago levanta todas las suspensiones del usuario de una vez.
12. Tomar un lugar antes de los 30 días se rechaza, y el error dice qué día se puede.

### Lo que no se puede cerrar desde el modelo

Cuentas títere: varias cuentas gratis administrando sus dos obras cada una. El costo de hacerlo ya está puesto por otro lado — **cada cuenta necesita un teléfono distinto verificado por WhatsApp**, y para cargar un movimiento hay que cambiar de cuenta cada vez. No se bloquea nada más. Si aparecen muchas cuentas con el mismo mail de recuperación o con obras en la misma dirección, es una señal para mirar, no una infracción para castigar automáticamente.


---

## Monedas: cada obra elige las suyas

Atar la app a pesos y dólares era describir una obra argentina, no la app. Una obra tiene una **moneda principal** y, si la quiere, una **secundaria**.

```sql
alter table obras
  add constraint moneda_principal_conocida
    check (moneda_principal in ('ARS','USD','EUR','UYU','CLP','PYG','BOB','BRL','PEN','COP','MXN'));

-- Toda pata usa una moneda de la obra.
create or replace function pata_usa_moneda_de_la_obra(p_movimiento uuid, p_moneda char(3))
returns boolean language sql stable as $$
  select exists (
    select 1 from movimientos m join obras o on o.id = m.obra_id
     where m.id = p_movimiento
       and p_moneda in (o.moneda_principal, coalesce(o.moneda_secundaria, o.moneda_principal))
  );
$$;
```

### Qué moneda se propone

**Sale del país de la obra, no del teléfono del que la crea.** El país ya lo tenemos del buscador de direcciones. Un arquitecto español que dirige una obra en Rosario tiene que ver pesos argentinos propuestos; si fuera por su teléfono, vería euros.

Sin dirección cargada todavía, se cae al país del dispositivo. Sin nada, pesos argentinos.

### Cómo se escriben los números

**Con el país de la obra, no con el de quien mira.** Si la clienta abre la obra desde España, `$18.654.600` tiene que seguir leyéndose como se lee en Argentina. Formatear con el locale del visitante haría parecer que los números cambiaron.

Vive en `packages/core/monedas.ts`, con tests. En pantalla no se muestran centavos: en una obra nadie los mira.

### Lo que cambia en las vistas

Las pantallas no cambian de forma. Cuando la obra no tiene moneda secundaria:

- El bloque de la segunda moneda desaparece de las tarjetas y del detalle.
- El botón de **Cambio** no existe. No está deshabilitado: no está.
- La tabla de movimientos pierde la columna de la segunda moneda.
- El resto queda igual.

### Cuándo se pueden cambiar

| | |
|---|---|
| Antes del primer movimiento | se cambia cualquiera de las dos |
| Con movimientos cargados | **la principal no se toca**: reinterpretaría plata ya registrada |
| Agregar una secundaria | siempre se puede |
| Sacar la secundaria | solo si ningún movimiento la usó |

### Lo que esto habilita

La app deja de ser argentina por construcción. Para usarla en otro país faltan dos cosas más, y conviene saber cuál cuesta y cuál no:

- **Los textos de interfaz afuera de los componentes**, en un archivo por app. Hacerlo ahora cuesta poco; hacerlo después de escribir todas las pantallas cuesta una refactorización entera. Se hace ahora aunque solo se publique en español rioplatense.
- **Los rubros base traducidos y adaptados.** Eso sí espera: los diecisiete de hoy son los de una obra argentina y habría que rehacerlos por país.

Lo que **no** cambia es el idioma del código: tablas, columnas y funciones siguen en español rioplatense.
