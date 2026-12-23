# Panel de soporte

El panel interno, para ver cómo va el negocio y resolver problemas de la gente. Entra una sola persona: vos.

Se llama **soporte** y no admin a propósito. En ARQuentina `admin` ya significa administrador de una obra. Dos cosas distintas con el mismo nombre es como se escapan los permisos.

| | Administrador de obra | Soporte |
|---|---|---|
| Alcance | una obra | toda la plataforma |
| Dónde vive | `obra_miembros.rol` | un claim firmado en el token |
| Quién lo da | otro administrador de esa obra | nadie desde la app |
| Ruta | la app | `/soporte` |

## Quién puede entrar

Tres barreras, y ninguna se puede saltear desde la app.

### 1. El claim viene firmado

Esto es lo que ya hacés bien en lavadero y acá va igual:

> El permiso de admin vive en un custom claim firmado por Google, no en un campo del documento.
> — `src/contexts/auth/AuthProvider.jsx`

Con Clerk, lo mismo: `rol_plataforma: "soporte"` va en los claims de la sesión, se pone desde el panel de Clerk o con un script, y **no existe ningún camino desde la app para escribirlo**. En la base no hay columna `es_soporte`: si algún día alguien la agrega, se puede falsear desde un endpoint mal escrito.

El servidor verifica la firma del token en cada request a `/api/soporte/*`. No alcanza con llegar a la pantalla.

### 2. Segundo factor, siempre

Que alguien te saque el mail y la contraseña no le tiene que alcanzar.

- **TOTP obligatorio** para la cuenta con claim de soporte. Clerk lo trae.
- **Se vuelve a pedir cada 12 horas** dentro del panel, aunque la sesión siga abierta. Es un *step-up*: la sesión normal de la app no abre el panel.
- Si el claim está pero el segundo factor no se verificó en las últimas 12 horas, el servidor devuelve 403 y la pantalla pide el código.

### 3. Queda registrado

```sql
create table soporte_acciones (
  id           uuid primary key default gen_random_uuid(),
  actor_id     uuid not null references usuarios(id),
  accion       text not null,          -- vio_obra | cambio_plan | suspendio | ...
  objeto_tipo  text,                   -- usuario | obra | plan
  objeto_id    uuid,
  motivo       text,
  datos        jsonb,                  -- antes y después
  ip           inet,
  creado_en    timestamptz not null default now()
);
```

Todo lo que se hace en el panel escribe acá. No se borra.

## Lo que el panel no muestra

**Los montos de las obras no se ven desde el panel.** Se ve que una obra tiene 43 movimientos y que el último fue el martes; no se ve que son $18.654.600.

La app se vende diciendo que los números de la obra los ve solo quien está adentro. Un panel donde el dueño de la plataforma se pasea por la plata de sus clientes contradice eso, y la contradicción vale más que la comodidad de ver un número.

Para resolver un problema puntual se abre la obra con **motivo escrito**, queda en `soporte_acciones` con el texto, y se le avisa al administrador de esa obra por mail de que se miró y por qué. Es incómodo a propósito: así se usa solo cuando hace falta.

## Las pantallas

Estructura como en sumerios-web: una carpeta por sección bajo `features/soporte/`, un `SoporteLayout` con un solo origen de navegación, y la pestaña en la URL con lista blanca como en lavadero.

```js
// La pestaña vive en la URL: volver funciona, el botón del navegador
// funciona, y un link a una sección se puede guardar.
const VALIDAS = new Set(['resumen', 'usuarios', 'obras', 'planes', 'servicios', 'acciones']);
```

### Resumen

Los números que hacen falta para decidir, nada más.

| Bloque | Qué dice |
|---|---|
| Usuarios | registrados, activos en 30 días, nuevos esta semana |
| Planes | cuántos en gratis, cuántos en pago, cuántos congelados |
| Obras | activas, congeladas, archivadas, creadas este mes |
| Conversión | cuántos chocaron el límite este mes y cuántos de esos pagaron |
| Ingresos | suscripciones activas y lo que entra por mes |
| Servicios | cuánto falta para que algo deje de ser gratis |

El de conversión es el que más vale. Si mucha gente choca el límite y nadie paga, el problema es el precio o el valor, no el límite. Si nadie lo choca, el límite está alto.

### Servicios y umbrales

Lo que pediste: ver de una cuánto falta para que cada cosa empiece a costar.

| Servicio | Para qué | Métrica | Umbral | Qué pasa al pasarlo |
|---|---|---|---|---|
| WhatsApp | el bot | mensajes de servicio del mes | **1.000** | se paga por mensaje |
| Clerk | las cuentas | usuarios activos del mes | 10.000 | plan pago |
| Neon | la base | almacenamiento y cómputo | el del plan gratis | Launch, US$19 |
| Cloudflare R2 | fotos de comprobantes | GB guardados | 10 GB | US$0,015 por GB |
| Vercel | web y API | — | cobrar la primera suscripción | Pro, US$20 |
| Claude | interpretar listas | gasto del mes | — | es por uso |
| Transcripción | los audios | minutos del mes | — | es por uso |

Cada fila con barra de consumo y **la proyección**: «al ritmo de los últimos 30 días, los 1.000 mensajes se agotan el 18 de abril» y «da para unos 47 usuarios más con el bot prendido».

La proyección se calcula con el consumo de los últimos 30 días dividido por los usuarios activos de ese período. Es tosca y alcanza: lo que hace falta saber es si falta un mes o faltan seis.

El dato de cada servicio sale de su API donde la haya, y de lo que registramos nosotros donde no. Los mensajes de WhatsApp los contamos en `wa_mensajes`, que ya existe, así que ese número es nuestro y no depende de nadie.

### Usuarios

Buscador por mail, teléfono o nombre. Cada fila: mail, teléfono verificado o no, plan, obras que administra, obras donde es miembro, última vez que entró.

Al abrir uno: sus obras (nombre, dirección, estado, **sin montos**), su historial de plan, sus suscripciones, y las acciones de soporte que se hicieron sobre él.

Acciones: cambiar el plan a mano, dar días de regalo, suspender la cuenta, reenviar la verificación del teléfono. Todas piden motivo.

### Obras

Tabla con nombre, dirección, ciudad, tipo, quién administra, estado, cantidad de movimientos, cantidad de gente adentro, última actividad. Filtros por estado y por ciudad.

Sirve para dos cosas: ver si la app se usa de verdad (una obra con tres movimientos y nada más es una obra abandonada) y encontrar la obra de alguien que escribió pidiendo ayuda.

### Planes

**Los límites viven en la base, no en el código.** Así se cambia «2 obras» por «3» y se mide, sin esperar un deploy ni una revisión de las tiendas.

```sql
create table planes (
  codigo                   text primary key,       -- 'gratis' | 'pago'
  nombre                   text not null,
  max_obras_administradas  integer,                -- null = sin límite
  max_miembros_por_obra    integer,
  max_admins_por_obra      integer,
  importaciones_por_mes    integer,
  audio                    boolean not null default false,
  bot_completo             boolean not null default false,
  precio_mensual_ars       numeric(12,2),
  actualizado_en           timestamptz not null default now()
);
```

`packages/core/planes.ts` los lee de ahí con los valores del código como respaldo, por si la tabla no responde. Cambiar un límite queda en `soporte_acciones` con el valor de antes y el de después.

**Bajar un límite no echa a nadie.** Si mañana el plan gratis pasa de 2 obras a 1, el que tiene 2 se queda con 2; el límite nuevo aplica a la próxima que quiera crear. Cambiar las reglas y quitarle algo a alguien que ya lo tenía es la forma más rápida de perder un cliente.

### Acciones

El registro de `soporte_acciones`, filtrable. Qué se tocó, cuándo, con qué motivo, y el antes y el después.

## Lo que se trae de los otros dos proyectos

| De dónde | Qué |
|---|---|
| lavadero, `AuthProvider.jsx` | el permiso en un claim firmado, nunca en un campo escribible |
| lavadero, `navegacionPanel.js` | la pestaña en la URL con lista blanca, y validar el destino del botón Volver para que no se pueda convertir en una salida a otro sitio |
| lavadero, `firestore.rules` | las reglas de la base como segunda barrera, con la misma función de permiso |
| sumerios-web, `AdminLayout.jsx` | un solo `NAV_ITEMS` que alimenta la barra lateral, la barra de abajo en el celular y la hoja de «Más» |
| sumerios-web, `features/admin/` | una carpeta por sección, con sus hooks adentro |
| sumerios-web, `DashboardAdmin.jsx` | las tarjetas de resumen arriba de todo |

Lo que **no** se trae es el patrón de `AdminDashboard.jsx` de lavadero, que junta productos, pedidos, clientes, mensajes y precios en un solo componente con sesenta imports. Cada sección va en su carpeta con sus propios datos.

---

## Cambiar el plan de una cuenta

Es lo que más se va a usar al principio: Max le da la app a alguien para que la pruebe y le pone el plan completo a mano, sin cobrarle.

### Las dos clases de cuenta

| | **normal** | **cortesía** |
|---|---|---|
| Sujeta al ciclo de pago | sí | **no** |
| Arranca con | un mes de plan pago | la da soporte a mano |
| Vence | sí, en `plan_hasta` | **nunca** |
| Se corrobora el pago | sí | **no, nunca** |
| Al vencer | cae a gratis sola | no vence |
| Cuenta como venta | sí, una vez que paga | **no** |

Las cuentas normales son las gratis y las pagas: es el mismo carril, lo único que cambia es si están dentro del período pago o no.

### Las tres acciones

| Acción | Qué hace |
|---|---|
| **Dar cortesía** | plan completo para siempre. No vence, no pide pago, nada la baja |
| **Extender el plan pago** | plan completo hasta una fecha. A diferencia de la cortesía, esto sí vence |
| **Sacar la cortesía** | vuelve a cuenta normal en gratis |

Las tres piden motivo escrito y quedan en `soporte_acciones` con el antes y el después. No porque haya desconfianza, sino porque dentro de seis meses va a hacer falta saber por qué esa cuenta tiene el plan completo.

### Lo que pasa al sacarle la cortesía

Lo mismo que cuando alguien deja de pagar, sin código aparte: **quedan administrables las 2 obras más viejas** y el resto se congela. Si administraba diez, ocho se congelan. Se ven enteras, no se escribe nada, y nada las reactiva solo.

El panel lo avisa antes de confirmar, con el número: «Administra 10 obras. Al sacarle la cortesía se le congelan 8.»

### La cortesía no es una venta

Lo más importante de todo esto, y lo más fácil de arruinar.

**Una cuenta de cortesía no cuenta como cliente que paga, y una en el mes de prueba tampoco.** Si contaran, el panel mostraría ventas que no existen, y el precio se pondría sobre un número inventado.

Por eso las métricas salen de la vista `cuentas_que_pagan`, que deja afuera las tres cosas que no son una venta: la cortesía, el mes de regalo, y el plan extendido a mano. Lo mismo del lado del código, en `pagaDeVerdad()`.

El Resumen muestra los cuatro números por separado, nunca sumados:

```
Cuentas          412
  en prueba       38   ← el mes de regalo corriendo
  gratis         347
  pagando         19   ← las únicas que son una venta
  cortesía         8   ← dadas a mano, no se cobran
```

### Lo que el panel nunca muestra

Los montos de las obras. Cambiarle el plan a alguien no necesita ver cuánta plata tiene adentro, y la cuenta de soporte no está para eso.
