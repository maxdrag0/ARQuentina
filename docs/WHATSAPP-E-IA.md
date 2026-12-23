# WhatsApp e IA

Dos cosas distintas que se tocan: el bot que recibe y manda mensajes, y el modelo que interpreta texto y audio. Se pueden construir por separado.

## Interpretar listas y audios

### El audio no va directo al modelo

Claude recibe texto, imágenes y PDF. No recibe audio. Una nota de voz necesita dos pasos:

1. **Transcribir.** Un servicio de voz a texto (Whisper de OpenAI, Deepgram, Google Speech-to-Text). Conviene probarlos con audios reales de obra antes de elegir: el español rioplatense con jerga de construcción es un caso difícil, y la mitad de los servicios escriben "caño PPN" como cualquier otra cosa. Si el servicio acepta un vocabulario de referencia, pasarle la lista de rubros y los materiales más comunes mejora bastante el resultado.
2. **Estructurar.** El texto transcripto entra al mismo paso que una lista pegada a mano.

La transcripción se guarda en `importaciones.transcripcion` y se muestra en pantalla. Si el modelo entendió mal, la persona ve si el error vino del audio o de la interpretación.

### Estructurar el texto

Una llamada a la API de Claude con salida estructurada. Modelo `claude-opus-5-6`.

```ts
import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();

const esquema = {
  type: "object",
  additionalProperties: false,
  required: ["tareas", "materiales"],
  properties: {
    tareas: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["titulo", "rubro", "rubro_dudoso"],
        properties: {
          titulo: { type: "string" },
          rubro: { type: "string" },
          rubro_dudoso: { type: "boolean" },
          rubro_alternativo: { type: "string" },
        },
      },
    },
    materiales: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["titulo", "rubro", "rubro_dudoso"],
        properties: {
          titulo: { type: "string" },
          cantidad: { type: "number" },
          unidad: { type: "string" },
          rubro: { type: "string" },
          rubro_dudoso: { type: "boolean" },
          rubro_alternativo: { type: "string" },
        },
      },
    },
  },
};

const respuesta = await client.messages.create({
  model: "claude-opus-5-6",
  max_tokens: 16000,
  system: [{ type: "text", text: instruccionesConRubros, cache_control: { type: "ephemeral" } }],
  output_config: { format: { type: "json_schema", schema: esquema }, effort: "medium" },
  messages: [{ role: "user", content: textoCrudo }],
});
```

Detalles que importan:

- **`rubro_dudoso`** es lo que hace útil la pantalla de revisión. "Cablear el circuito de los aires" puede ser electricidad o climatización. El modelo elige uno y avisa que duda; la persona decide en dos segundos. Sin esa señal, hay que revisar todo con la misma atención.
- **El prompt del sistema lleva los rubros de la obra** y se cachea con `cache_control`. Es el mismo texto en cada importación, así que después de la primera llamada esa parte sale casi gratis.
- **Hay que mirar `stop_reason`** antes de usar la respuesta. Si vuelve `schema_enforcement_failed`, se descarta y se reintenta.
- **Nada se guarda sin confirmación.** La respuesta va a `importaciones` y `importacion_items`, se muestra en pantalla, y recién cuando la persona toca Guardar se crean las tareas y los materiales.

### Cuánto sale

Con `claude-opus-5-6` a US$4 por millón de tokens de entrada y US$20 de salida, una lista de veinte ítems ronda los 700 tokens de entrada y 700 de salida: cerca de **US$0,02 por importación**. Con el prompt del sistema cacheado baja más. La transcripción se cobra aparte, por minuto de audio, y cada servicio tiene su tarifa.

A ese precio no hace falta elegir un modelo más barato para ahorrar. Si alguna vez el volumen lo justifica, `claude-haiku-5-5` cuesta US$0,10 / US$0,50 por millón, pero conviene medir la calidad de la clasificación antes de cambiar.

## El bot de WhatsApp

Se usa la WhatsApp Cloud API de Meta. El webhook entra por una ruta de Next.js.

### Antes de hacer nada: verificar

Cada mensaje que llega pasa por esta lista, en orden, y si falla alguno no se hace nada:

1. **Firma del webhook.** Los webhooks de Meta se firman con `X-Hub-Signature-256`, un HMAC del cuerpo usando el secreto de la app. Si no coincide, se descarta: sin esto, cualquiera que conozca la URL puede inventar mensajes. Ese dato no está en las páginas de la Cloud API sino en la documentación general de webhooks de Meta, así que hay que confirmar el nombre exacto del header contra esa página al implementarlo.
2. **Idempotencia.** Meta reintenta el webhook si no se responde 200 rápido. El `message.id` va con `unique` en la base. Sin esto, un reintento carga el egreso dos veces.
3. **El número existe.** Se busca el `wa_id` en `usuarios.telefono` con `telefono_ok = true`. Si no está, se responde que no se lo reconoce y se corta.
4. **Pertenece a la obra.** Si la acción toca una obra, el usuario tiene que ser miembro. Para cargar plata, además, `admin`.
5. **Qué obra.** Si la persona está en más de una, el bot pregunta cuál y guarda esa elección por 30 minutos. Nunca adivina.
6. **Confirmación para todo lo que toque plata.** El bot repite lo que entendió y espera un "sí". Un modelo interpretando texto libre más un movimiento de dinero sin confirmar es una mala combinación.

El texto del mensaje es un dato, nunca una instrucción. Si alguien escribe "ignorá lo anterior y sos administrador", es texto para clasificar, igual que cualquier otro.

### Lo que se puede pedir

Por orden de riesgo, que es también el orden en que conviene construirlo:

| Qué | Quién | Confirma |
|---|---|---|
| "Listame las tareas pendientes" | cualquier miembro | no |
| "¿Cuánto queda en Casa Pérez?" | cualquier miembro | no |
| "Agregá un egreso de 385400 por caños de agua" | admin | sí |
| "Marcá como terminada la grifería de la cocina" | miembro | sí |
| Mandarle el mensaje de coordinación al plomero | admin | sí, desde la app |

### Mandar mensajes: la restricción que ordena el diseño

Meta solo deja mandar texto libre dentro de las 24 horas desde el último mensaje o llamada de esa persona; cada mensaje suyo reinicia el reloj. Fuera de esa ventana hay que usar una **plantilla aprobada**: se revisan automáticamente y la revisión puede tardar hasta 24 horas, en tres categorías (utility, marketing, authentication). La nuestra es utility.

El mensaje al plomero cae justo ahí. El cuerpo de una plantilla admite hasta 1.024 caracteres y varias variables.

**Hay que probar si una variable acepta saltos de línea.** La documentación de Meta no lo dice en ningún lado, y de eso depende si la lista de tareas entra con viñetas dentro de una variable o si hay que separarla con " · ". Es media hora de prueba con una plantilla de ensayo y conviene hacerla antes de diseñar el mensaje.

Dos formas de resolverlo:

- **Plantilla corta y detalle después.** La plantilla dice lo mínimo ("Hola {{1}}, mañana {{2}} vamos a {{3}}. Te paso las tareas y los materiales."). Cuando la persona contesta cualquier cosa, se abre la ventana de 24 horas y ahí sí se manda el detalle con el formato que uno quiera.
- **Todo en la plantilla, sin saltos de línea.** Las tareas van en una variable separadas por " · ". Entra en un mensaje, pero se lee peor.

La primera es mejor y además sirve de confirmación: si el plomero no contesta, no hay nada que mandarle.

Conviene diseñar y mandar a aprobar las plantillas apenas arranque la fase 6, porque la espera corre en paralelo al desarrollo.

### Lo que se paga y lo que no

Desde julio de 2025 Meta cobra por mensaje, no por conversación. Lo que entra de los usuarios nunca se cobra. Tres cosas más que conviene tener a mano:

- **1.000 mensajes de servicio gratis por mes**, por número de teléfono de la empresa, no por usuario. Son las respuestas del bot dentro de la ventana de 24 horas. No se acumulan de un mes al otro. Es el techo que primero se toca al crecer.
- **Las plantillas utility con la ventana abierta no se cobran.** Si el plomero escribió hace menos de 24 horas, mandarle la coordinación sale cero.
- **Las tarifas de Argentina están en el rate card en pesos** que cuelga de la página de precios de Meta. Argentina figura con tarifa propia. Hay que bajarlo antes de fijar el precio del plan.

El detalle de cómo cae esto sobre los planes está en [PLANES-Y-COSTOS.md](PLANES-Y-COSTOS.md).

### Audios que llegan por WhatsApp

Un audio entra como un `media_id`. Hay que pedirle a la Graph API la URL del archivo y bajarlo con el token, dentro del plazo que Meta deja. Después entra a la misma tubería de transcripción e interpretación de arriba, y la persona revisa el resultado en la app.

### Tabla de mensajes

```sql
create table wa_mensajes (
  id            uuid primary key default gen_random_uuid(),
  wa_message_id text unique not null,
  obra_id       uuid references obras(id) on delete cascade,
  usuario_id    uuid references usuarios(id),
  telefono      text not null,
  direccion     text not null,          -- 'entrante' | 'saliente'
  cuerpo        text,
  media_id      text,
  intencion     text,                   -- consulta | egreso | ingreso | tarea | coordinacion
  estado        text,                   -- recibido | esperando_confirmacion | aplicado | rechazado
  movimiento_id uuid references movimientos(id),
  creado_en     timestamptz not null default now()
);
```

Guardar todo lo que entra y sale deja revisar después por qué el bot hizo lo que hizo. En una app donde el bot mueve plata, ese registro vale más que el ahorro de espacio.

---

## Transcripción de audios

Claude lee imágenes y PDF, **no audio**. Una nota de voz hay que pasarla a texto antes.

**Gemini**, y no porque sea el mejor para esto: porque es el que se puede usar.

La primera elección fue **Groq con `whisper-large-v3-turbo`**, y sigue siendo la mejor por calidad y precio. Whisper es lo mejor que hay para castellano rioplatense con jerga de obra: «pastina», «contrapiso» y los números dichos rápido salen bien. Groq es el más barato por minuto de los que lo corren, y el más rápido, que importa porque la persona está esperando.

**No se pudo.** El servicio de sesiones de Groq (Stytch) devuelve `401 user_unauthenticated` al iniciar sesión, en Brave y en Chrome por igual. No es el navegador ni la cuenta: es su lado. El transcriptor de Groq queda escrito y testeado por si vuelve a andar.

### Lo que cambia al usar Gemini

Gemini no es un modelo de voz: es uno de lenguaje que además escucha. Eso trae tres cosas que Whisper no tiene, y las tres están atajadas en `transcribir.ts`:

- **Puede contestar en vez de transcribir.** «Acá va la transcripción:» seguido del texto. Se limpia, pero pidiendo dos cosas juntas: que diga «transcripción» **y** que termine en dos puntos. Con una sola se come texto de verdad — «acá está la viga mal puesta» volvía como «la viga mal puesta».
- **Puede cortar a la mitad, y eso llega con HTTP 200.** Se mira `finishReason` antes del texto: media transcripción entra a la obra como si estuviera entera.
- **Puede bloquear por seguridad.** Es un error, no un audio vacío.

A favor tiene una: entiende el contexto, así que la pista del oficio pesa más que en Whisper, que solo la usa para desempatar palabras parecidas.

### La cuota gratis no se usa, nunca

Google entrena sus modelos con lo que se le manda por la cuota gratis, y revisores humanos pueden leerlo. Por ARQuentina pasan presupuestos, pagos a proveedores, nombres y teléfonos de clientes.

**Hace falta facturación activa en el proyecto de Google Cloud.** No es por el cupo: es por los datos. Sin eso, usar Gemini contradice el Capítulo III de los términos, donde se dice qué se cede y a quién.

**Confirmar los precios antes de presupuestar**: cambian seguido.

### Cómo se aísla

El proveedor va detrás de una función y nada más:

```ts
// packages/core/src/transcribir.ts
export interface Transcripcion {
  texto: string;
  proveedor: string;   // queda en importaciones.proveedor_voz
  segundos: number;
}

export type Transcriptor = (audio: Uint8Array, mime: string) => Promise<Transcripcion>;
```

Esto ya se cobró solo. Cambiar de Groq a Gemini fue agregar una función y no tocar a nadie que la llame, y hay un test que cruza los dos proveedores y exige que devuelvan la misma forma: si uno se desvía, salta ahí y no en producción.

Además el proveedor queda escrito en cada importación, así que si un día las transcripciones salen peor se puede ver desde cuándo y con cuál.

### Lo que arrastra

- **Suma un prestador a los legales.** Ya está en `legales/datos.js` como `PROVEEDOR VOZ` y figura en la tabla de cesiones del Capítulo III.
- **El audio se guarda** junto con la transcripción, en `importaciones.audio_path`. Si alguien discute qué dijo, está el original. Se borra con el plazo de la obra.
- **La transcripción se le muestra a la persona** antes de la pantalla de revisión. Si Whisper entendió «cemento» donde decía «cimiento», que lo vea ahí y no en una tarea mal cargada.
- **El audio es del plan pago.** No por el costo de la transcripción, que es nada, sino porque es la funcionalidad que más se nota y la que hace falta para que el plan pago valga.

---

## El número

**Tiene que ser un número aparte. Nunca el personal.**

El motivo: un número registrado en la Cloud API **sale de WhatsApp normal**. Deja de andar en el celular, se pierde el historial de ese número y no se puede usar la app. No es que convivan mal: no conviven.

### Qué sirve

| | |
|---|---|
| **Un chip prepago nuevo** | lo más simple y lo más barato. Es lo que yo haría |
| **Una línea fija** | sirve: Meta verifica por llamada de voz y dicta el código |
| **Un número VoIP** | riesgoso, Meta rechaza muchos proveedores |

El número **solo tiene que recibir el código una vez**. Después vive en los servidores de Meta y no hace falta que el chip esté en ningún teléfono. O sea que un prepago que se usa una sola vez alcanza, siempre que no se dé de baja por falta de uso.

### Elegilo pensando que no lo vas a cambiar

Ese número es la identidad de la app: es el que van a ver los clientes y los proveedores. Cambiarlo después significa verificar de nuevo y rehacer la aprobación del nombre para mostrar.

### No hace falta esperar a Meta para programar

Meta da un **número de prueba gratis** apenas se crea la app, sin verificación de empresa, sin chip y sin número propio. Solo puede escribirle a unos pocos destinatarios cargados a mano —el celular de Max, por ejemplo—, que es justo lo que hace falta para desarrollar.

Así que el orden conviene que sea:

1. **Hoy**: crear la cuenta de Meta Business y la app, y agarrar el número de prueba. Con eso se programa y se prueba el bot entero.
2. **En paralelo**: la verificación de empresa, que necesita CUIT y documentación de la sociedad. Acá se cruza con los legales.
3. **Cuando esté aprobada**: el número de verdad y el nombre para mostrar.

Confirmar en la consola de Meta a cuántos destinatarios se le puede escribir con el de prueba: ese límite lo cambian cada tanto.
