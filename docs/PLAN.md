# Plan de ARQuentina

App para seguir una obra: cuánta plata hay, en qué se gastó, qué falta hacer y qué hay que comprar. La usan arquitectos, constructoras, proveedores y clientes, en el celular y en la web.

## Decisiones ya tomadas

| Qué | Decisión | Por qué |
|---|---|---|
| Código | Monorepo: Expo (celular) + Next.js (web) + paquete compartido | La web necesita tablas y vistas de escritorio que react-native-web hace incómodas. El servidor de Next.js resuelve el webhook de WhatsApp y las llamadas a la IA sin servicio aparte. |
| Datos | Postgres en Neon, autenticación con Clerk | Hay plata de por medio: hacen falta transacciones para que un movimiento no quede a medias. Los permisos se validan en el servidor, en un solo lugar y con tests. |
| Permisos | Todos los de la obra ven todo; solo el administrador modifica | Lo pidió así el proyecto: la obra se ve entera o no se ve. El costo es que el plomero ve lo que cobra el electricista. |
| Tipos de usuario | Una sola clase de usuario | Ver abajo. |

### Por qué un solo tipo de usuario

La misma persona es arquitecto en una obra y cliente en otra. Si el tipo fuera global, los permisos saldrían mal el día que eso pase, y pasa seguido.

Entonces:

- El usuario tiene un campo `oficio` (arquitecto, proveedor, cliente, constructora, otro). Sirve para mostrarlo y filtrar contactos, nada más. No da ni quita permisos.
- Los permisos son por obra: `admin` o `miembro`. Quien crea la obra queda admin y puede nombrar más administradores.

## Cómo queda armado

```
arquentina/
  apps/
    mobile/          Expo — iOS y Android
    web/             Next.js — web, API, webhook de WhatsApp, cron
  packages/
    core/            dominio: plata, cambio de moneda, permisos, rubros, esquemas zod
    api-client/      cliente tipado que usan mobile y web
    ui-tokens/       colores, tipografía, medidas
```

`packages/core` es donde van las reglas que no pueden estar duplicadas: cómo se suma un movimiento, qué puede hacer cada rol, cómo se valida un cambio de dólares. Las dos apps lo importan. Si una regla vive en dos lados, tarde o temprano se despegan.

### Reglas del servidor

Toda escritura pasa por la API de Next.js, que verifica el rol antes de tocar la base. Row Level Security de Postgres queda como segunda barrera para las lecturas directas, no como única defensa: las reglas de RLS son difíciles de testear y acá hay plata.

## Fases

Cada fase deja algo usable. El orden no es caprichoso: la plata va antes que las tareas porque es lo que define si la app sirve.

**Fase 0 — Cimientos.** Monorepo, Postgres, registro con mail y teléfono, verificación del teléfono por SMS o WhatsApp, perfil. El teléfono verificado es requisito del bot, así que se hace desde el principio.

**Fase 1 — Obras y gente.** Crear una obra con dirección y ciudad (Google Places), invitar por mail o teléfono, roles, home del usuario en web y celular.

**Fase 2 — La plata.** El libro de movimientos, pesos y dólares, el cambio de moneda, la anulación. Es el corazón de la app y el lugar donde un error se nota. Acá conviene escribir los tests antes que el código: el modelo de dos patas de [MODELO-DE-DATOS.md](MODELO-DE-DATOS.md) tiene invariantes que se prueban solas.

**Fase 3 — Tareas y materiales.** Rubros, alta y edición a mano, marcar terminado, filtrar pendientes y terminadas.

**Fase 4 — Importar listas con IA.** Pegar un texto mal escrito y que salgan tareas y materiales con su rubro. Siempre con pantalla de revisión antes de guardar.

**Fase 5 — Audio.** Mandar una nota de voz y que pase por la misma tubería de la fase 4. Necesita un paso de transcripción que Claude no hace solo: ver [WHATSAPP-E-IA.md](WHATSAPP-E-IA.md).

**Fase 6 — Bot de WhatsApp.** En tres pedazos, de menor a mayor riesgo: primero consultas de lectura ("listame las tareas pendientes"), después carga de egresos con confirmación obligatoria, al final los mensajes de coordinación con proveedores.

**Fase 7 — Cierre.** Fotos de comprobantes, exportar la planilla a PDF y Excel, avisos.

## Lo que puede salir mal

**No se puede mandar un WhatsApp cuando uno quiere.** Para escribirle a alguien que no te escribió en las últimas 24 horas hay que usar una plantilla aprobada por Meta, con variables, y la aprobación tarda días. El mensaje al plomero de la fase 6 es exactamente ese caso. Hay que diseñar la plantilla temprano y mandarla a aprobar mientras se programa el resto.

**Un teléfono no identifica a una persona para siempre.** Los números se reciclan. El bot verifica que el número esté en la obra, pero además conviene cortar la sesión del bot cada cierto tiempo y pedir confirmación para cualquier cosa que toque plata.

**El dólar no tiene un valor único en una obra.** Cambia varias veces durante los meses que dura. Por eso no existe un "total gastado" honesto en una sola moneda: los informes van separados por moneda, y cada cambio guarda su propia cotización. Si alguna vez hace falta un número combinado, tiene que decir con qué cotización y de qué fecha.

**En la obra no hay señal.** Decidir temprano si el celular encola los movimientos para mandarlos después. budgetManager ya tiene ese patrón armado (SQLite local y sincronización en segundo plano) y conviene mirarlo antes de inventar otro.

**La IA no escribe sola en la base.** Siempre propone y una persona confirma. Lo que propuso y lo que se confirmó quedan guardados, así se puede revisar después por qué una tarea terminó en el rubro equivocado.

## Qué se puede reusar de budgetManager

`C:\Users\Max\Desktop\Proyectos\budgetManager` resuelve varias cosas que acá vuelven a aparecer:

- El patrón offline-first: la interfaz se actualiza, después escribe SQLite, después sincroniza. Está en `src/controller/`.
- Grupos con miembros y gastos repartidos, que es la forma de `obra_miembros`.
- Selector de ubicación con `expo-location` y `react-native-maps`.
- Selector de imagen con `expo-image-picker`, que sirve para las fotos de comprobantes.
- El tema y los estilos.

Lo que no se reusa: Firebase y el esquema de SQLite, porque los datos ahora viven en Postgres y los permisos en el servidor.

## Decisiones que quedan abiertas

Las tres quedaron resueltas el 23 de diciembre de 2026.

1. **Cerrar una tarea es solo de administradores.** Un miembro no escribe nada en la obra.
2. **Neon para la base, Clerk para la autenticación.**
3. **El presupuesto puede quedar en negativo.**

### Por qué Neon y no Supabase

Supabase junta base, autenticación, storage y realtime en un solo lugar y ahorra la primera semana de trabajo. Para una app pensada para escalar en todo el país pesan más otras tres cosas:

- **La base escala sola y aparte.** Neon separa cómputo de almacenamiento, arranca en cero cuando no hay nadie y crece cuando hay carga. Con obras que se usan de 7 a 19 y los fines de semana no, eso se nota en la factura.
- **Una rama de base por cada deploy de prueba.** Neon copia la base en segundos. Probar una migración del libro de movimientos contra datos reales, sin tocar producción, es exactamente lo que esta app necesita.
- **No agota las conexiones.** El driver serverless de Neon va por HTTP y aguanta que cada request abra la suya, que es como funcionan las funciones de Vercel.

Lo que se pierde es la autenticación incluida. La pone Clerk, que maneja mail, teléfono y varias sesiones a la vez.

**El teléfono se verifica por WhatsApp, no por SMS.** El SMS a Argentina es caro y vamos a tener la cuenta de WhatsApp Business igual. Se manda el código por ahí: sale menos, llega mejor, y de paso confirma que ese número tiene WhatsApp, que es justo lo que el bot necesita saber.

Si esto se elige mal, el costo de cambiar es bajo mientras sea Postgres de los dos lados. Lo que cuesta mover después es la autenticación, así que esa es la decisión que conviene no apurar.

### Por qué el presupuesto puede quedar en negativo

Se permite. En una obra se paga igual y después el cliente pone la plata que falta.

Entonces:

- Nada bloquea cargar un egreso que deje el saldo abajo de cero.
- El número se muestra en rojo ladrillo con el signo menos, en todos lados donde se muestra plata.
- El porcentaje ejecutado pasa de 100 y se dice tal cual: «112% ejecutado».
- La barra de avance se pinta entera en rojo cuando se pasó.
- Cada moneda se pasa de cero por su cuenta. Se pueden deber pesos y tener dólares.
- Una obra en rojo se marca en la lista, para que se vea sin entrar.

Lo que **no** se hace es compensar entre monedas ni inventar una cotización para tapar el rojo.

---

# Decisiones del 23 de diciembre, segunda tanda

## Sin señal en la obra

En una obra no hay señal. La app tiene que servir igual.

### Lo que anda sin conexión en los dos planes

| | |
|---|---|
| Ver la obra que abriste | sí, queda en el teléfono |
| **Cargar un gasto, un ingreso o un cambio** | **sí, se encola y sale cuando vuelve la señal** |
| Sacarle la foto al comprobante | sí, se sube después |

**Encolar un movimiento no es una función del plan pago.** Es manejo de error.
Si no se encola, la alternativa es que la app pierda lo que la persona acaba de
escribir, y perder datos porque alguien no pagó es un bug con precio.

Hay dos razones más. La persona parada en la obra sin señal **es el caso de uso
central**: si falla en el plan gratis, el plan gratis nunca muestra para qué
sirve la app y entonces nunca convierte. Y a diferencia de WhatsApp o de la IA,
esto **no cuesta nada por uso**: es almacenamiento local y un trabajo de
sincronización. Los límites van sobre lo que cuesta plata o sobre lo que
delata a un estudio, y esto no es ninguna de las dos.

Lo peor sería que falle en silencio: el usuario gratis escribe el gasto, no hay
señal, lo pierde, y no piensa «tendría que pagar», desinstala.

### Lo que sí separa gratis de pago

| | gratis | pago |
|---|---|---|
| La obra abierta queda cacheada | sí | sí |
| Encolar movimientos sin señal | sí | sí |
| **Todas tus obras cacheadas, no solo la última** | no | sí |
| **Tareas y materiales editables sin señal** | no | sí |
| **Fotos subiendo en segundo plano** | no | sí |
| **Aviso de qué quedó sin sincronizar** | básico | detallado, con reintento |

Es una diferencia real y no rompe nada en el plan gratis.

### Cómo se implementa

El patrón ya está escrito en budgetManager, en `src/controller/`: despachar a
Redux para que la pantalla responda, escribir en SQLite, y sincronizar en
segundo plano marcando lo sincronizado.

Acá es más delicado porque son movimientos de plata. Las reglas:

- **Cada movimiento lleva un identificador generado en el teléfono.** El
  servidor lo usa para no duplicar, igual que el `wa_message_id` del bot.
- **La cola es visible.** Se ve qué está esperando señal y desde cuándo. Un
  movimiento encolado se muestra distinto de uno confirmado, porque hasta que
  el servidor no lo acepta, el saldo que ves es una estimación.
- **Nada se encola si tocaría un límite de plan.** Esa verificación necesita el
  servidor, así que crear una obra o nombrar un administrador no funcionan sin
  señal. Cargar un movimiento en una obra que ya administrás, sí.
- **La cola no se vacía sola ante un error.** Si el servidor rechaza un
  movimiento, queda a la vista con el motivo y la persona decide.

## El cliente entra a la web sin instalar nada

Laura no se va a instalar una app para mirar la obra de su casa una vez por
semana.

**Entra por un link que le llega al mail**, sin contraseña y sin instalar nada.
El link la deja adentro de la obra en modo lectura.

- El link es personal, vive 30 días y se renueva solo cada vez que le llega un
  resumen por mail.
- Si quiere, puede crearse una cuenta y entonces entra como cualquiera.
- El mismo mecanismo sirve para el plomero, que tampoco se va a instalar nada
  para ver dos tareas.

Lo que esto arrastra: la web tiene que funcionar entera en modo lectura sin
sesión de Clerk, con el token del link como única credencial. Hay que tratarlo
con el mismo cuidado que una sesión: expira, se puede revocar desde la obra, y
cada uso queda registrado.

## Borrar la cuenta

Quien administra puede pedir la baja en cualquier momento. Si es el único
administrador de una obra, antes tiene que **designar a otro administrador o
eliminar la obra**.

- La app no deja terminar la baja hasta que resolvió cada obra, una por una.
- Eliminar una obra que tiene otra gente adentro **avisa a todos con 30 días de
  anticipación** y durante ese plazo se puede bajar la información.
- Las obras donde era solo miembro no lo detienen: se va y listo.

El motivo es que la información de una obra es también de los demás. Borrarla
porque el arquitecto se fue le saca al cliente el registro de lo que pagó.

---

# Estado del código al 23 de diciembre de 2026

## Hecho

| | |
|---|---|
| `packages/db/migraciones/` | el esquema entero, SQL a mano, con los invariantes de plata como triggers |
| `packages/core/src/planes.ts` | límites de plan, suspensión por baja, los tres puntos de control |
| `packages/core/src/permisos.ts` | quién puede hacer qué en una obra |
| `packages/core/src/monedas.ts` | cómo se representa y se escribe la plata, centavos enteros, dos decimales |
| `packages/core/src/movimientos.ts` | el libro: validación, anulación, saldos por moneda, porcentaje ejecutado |
| `packages/core/src/obra.ts` | tareas y materiales: agrupar por rubro, separar lo hecho, atar una compra a su egreso |
| `packages/core/src/rubros.ts` | de «electrico» o «ceramicos» al rubro de la obra, marcando lo que cae en dos |
| `packages/core/src/unidades.ts` | si se puede pedir 1,5: bolsas enteras, metros cúbicos con decimales |
| `packages/core/src/planes.ts` (cuentas) | el mes de prueba, las cuentas de cortesía, qué plan corre de verdad |
| `packages/core/src/importar.ts` | el prompt, el esquema de salida y la revisión de lo que devuelve Claude |
| `packages/ia/src/claude.ts` | la llamada: modelo, caché del prompt, errores, costo por importación |
| `packages/ia/src/transcribir.ts` | audio a texto con Gemini (y Groq, por si vuelve), detrás de una interfaz chica |
| `packages/db/migrar.mjs` | aplica las migraciones en orden y anota cuáles corrieron |
| `packages/db/verificar.mjs` | 34 comprobaciones de que la base rechaza lo que decimos |

**330 tests** (294 en `core`, 36 en `ia`), tipos limpios con `strict` y
`noUncheckedIndexedAccess`, cero vulnerabilidades. `npm test` desde la raíz
corre todo.

Dos tests que valen más que los otros:

- **Los movimientos de la Casa Pérez** están cargados con los números exactos de [FLUJO-DE-UNA-OBRA.md](FLUJO-DE-UNA-OBRA.md). Si alguien cambia el documento y no el código, se cae.
- **Los diecisiete rubros base** se leen del SQL de la migración y se comparan con la lista de TypeScript. Si se separan, una obra nueva arrancaría con rubros distintos a los que el código espera.
- **La lista de Laura**, escrita a las apuradas, cae entera en su rubro: «cambiar toda la instalacion electrica», «poner ceramicos en el baño chico», «sacar los escombros del fondo». Lo que no es una tarea de obra —«hablar con el cliente del presupuesto»— queda sin rubro, que es lo correcto.

## Lo que sigue

1. **La transcripción de audios**, detrás de la misma clase de interfaz que la llamada al modelo, para poder testearla con un cliente de mentira. Se escribió para Groq y se cambió a Gemini sin tocar a quien la llama, que es para lo que existía la interfaz.
2. **La API de Next.js**: una ruta por acción, cada una chequeando permiso antes de tocar nada.
3. **El webhook de WhatsApp**: firma, idempotencia, confirmación obligatoria para todo lo que toque plata.
4. **Las pantallas**, que ya están diseñadas.

## Lo que hace falta de afuera

| | Estado |
|---|---|
| Proyecto en **Neon** | **listo y migrado.** Las 34 comprobaciones del esquema pasan |
| Claves de **Clerk** | pendiente |
| **WhatsApp Business** | pendiente. El número de prueba de Meta alcanza para programar |

El esquema corrió contra Postgres el 23 de diciembre de 2026 y las 34
comprobaciones pasan. La primera corrida encontró un bug que habría impedido
guardar cualquier movimiento (ver `packages/db/LEEME.md`).

El resto del código se escribe y se testea igual: los tests de `core` y `ia` corren sin base de datos y sin red, a propósito.
