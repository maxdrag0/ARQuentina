# ARQuentina

App para seguir una obra de forma simple, clara y transparente: cuánta plata hay, en qué se gastó, qué falta hacer y qué hay que comprar. La usan arquitectos, constructoras, proveedores y clientes.

Funciona en el celular y en la web. Las obras pueden ser una refacción, una obra desde cero o un edificio.

## Documentación

| Documento | Qué tiene |
|---|---|
| [docs/PLAN.md](docs/PLAN.md) | Decisiones de arquitectura, fases, riesgos, qué se reusa de budgetManager |
| [docs/MODELO-DE-DATOS.md](docs/MODELO-DE-DATOS.md) | Esquema de Postgres, el libro de movimientos de dos patas, permisos |
| [docs/WHATSAPP-E-IA.md](docs/WHATSAPP-E-IA.md) | Bot de WhatsApp e interpretación de listas y audios |
| [docs/FLUJO-DE-UNA-OBRA.md](docs/FLUJO-DE-UNA-OBRA.md) | Tres semanas de una obra real, paso a paso, con los números |
| [docs/PLANES-Y-COSTOS.md](docs/PLANES-Y-COSTOS.md) | Plan gratis y pago, qué cuesta plata, cuándo deja de ser gratis |
| [docs/PANEL-DE-SOPORTE.md](docs/PANEL-DE-SOPORTE.md) | El panel interno: métricas, umbrales de servicios, planes |
| [legales/LEEME.md](legales/LEEME.md) | Los dos textos legales y qué falta definir con el abogado |
| [packages/db/LEEME.md](packages/db/LEEME.md) | Las migraciones y qué garantiza la base sola |
| [docs/PENDIENTES.md](docs/PENDIENTES.md) | Lo que falta definir, quién lo decide y qué bloquea |

Las vistas previas de las pantallas están en un canvas de diseño aparte, con las dos vistas de web y seis de celular.

## Decisiones tomadas

- **Monorepo**: Expo para el celular, Next.js para la web y la API, `packages/core` con la lógica compartida.
- **Postgres en Neon**, autenticación con Clerk, el teléfono verificado por WhatsApp y no por SMS. Toda escritura pasa por la API, que valida el rol. RLS como segunda barrera.
- **Un solo tipo de usuario.** El `oficio` es descriptivo. Los permisos son por obra: `admin` o `miembro`.
- **Todos los de la obra ven todo. Solo el administrador modifica**, cerrar una tarea incluido. Un miembro no escribe nada.
- **El presupuesto puede quedar en negativo**, en rojo y con el porcentaje pasado de 100. En una obra se paga igual y después entra la plata.
- **Cada obra elige sus monedas.** Una principal, una secundaria opcional, en ISO 4217. La principal se propone según **el país de la obra**, no el del teléfono. Sin secundaria, el bloque y el botón de cambio no existen. Un movimiento tiene una o dos patas, cada una de una sola moneda, y no existe un total combinado: cada cambio guarda su propia cotización.
- **Los montos se formatean con el país de la obra**, no con el de quien mira: si no, parecería que los números cambiaron al abrirla desde otro lado.
- **Los textos de interfaz van afuera de los componentes** desde el día uno, en un archivo por app. Solo se publica en español rioplatense, pero sacarlos después cuesta una refactorización entera.
- **SQL a mano, sin ORM.** Los invariantes de plata son restricciones y triggers de la base; un ORM generaría sus propias migraciones y tarde o temprano pisaría un trigger.
- **La IA propone, una persona confirma.** Nada entra a la base sin pantalla de revisión.
- **Los audios se transcriben con Gemini**, detrás de la interfaz `Transcriptor`. Se arrancó con Groq y hubo que cambiar porque su servicio de sesiones no deja entrar a Max; el de Groq queda escrito y testeado por si vuelve. Que el cambio fuera agregar una función es exactamente para lo que existía la interfaz.
- **Gemini no es un modelo de voz, es uno de lenguaje que además escucha.** Puede contestar en vez de transcribir, cortar a la mitad con HTTP 200, o bloquear por seguridad. Las tres están atajadas en `transcribir.ts` y testeadas; si se cambia de proveedor otra vez, hay que volver a pensarlas.
- **La cuota gratis de Gemini NO se usa, nunca.** Google entrena con lo que le mandan ahí y revisores humanos pueden leerlo. Por ARQuentina pasan presupuestos, pagos y nombres de clientes. Hay que tener facturación activa en el proyecto de Google Cloud: no es por el cupo, es por los datos, y contradice el documento de privacidad si no.
- **Un egreso se carga a mano o sacándole una foto a la factura.** Adjuntar la foto a un egreso que ya existe es gratis: es un comprobante guardado, no hay nada que interpretar ni que tenga que coincidir. **Que la IA lea la foto y proponga el egreso va en el plan pago**, igual que el audio y por el mismo motivo: la llamada cuesta plata y guardar un archivo casi no.
- **Un comprobante es UN egreso, con el total final que se pagó.** No uno por renglón. En una factura A los renglones van en neto y el total lleva IVA: cargando renglones el libro quedaría 21% corto en cada compra, para siempre, sin que nada avisara. El total no se calcula nunca sumando renglones; si la IA no lo lee, lo escribe una persona.
- **No se ofrece HEIC en el `accept` del campo de archivo.** Parece al revés, pero es lo que hace que iOS lo convierta a JPEG solo. Ofrecerlo rompe las dos puntas: macOS Safari deja de convertir y Safari 17 renombra a .heic archivos que son PNG o JPG. Y la foto se reprocesa siempre en el navegador antes de subirla: achica de 4 MB a 400 KB, que importa cuando se sube desde una obra, y Gemini cobra la imagen por resolución.
- **Cargar un movimiento sin señal funciona en los dos planes.** Encolar no es una función, es manejo de error: perder lo que alguien escribió porque no pagó es un bug con precio. Lo que separa los planes es el modo offline completo.
- **El cliente entra a la web por un link al mail**, sin instalar nada y sin contraseña, en modo lectura.
- **Borrar la cuenta pide resolver cada obra** donde sea único administrador: designa a otro o la elimina, avisando a los demás con 30 días.
- **Dos clases de cuenta.** `normal`: sujeta al ciclo de pago, arranca con **un mes de plan pago** y después queda en gratis salvo que pague. `cortesia`: siempre tiene todas las funciones, no vence y no se corrobora pago; la da soporte a mano. Lo que hay que mirar es `planEfectivo(cuenta, ahora)`, nunca la columna `plan`: una cuenta con plan pago y `planHasta` vencido está en gratis aunque la columna diga otra cosa.
- **Ni la cortesía ni la prueba cuentan como cuenta que paga.** Si contaran, el número de conversión del panel mentiría, y ese número es justo el que hace falta para poner el precio. Eso lo decide `pagaDeVerdad()` y la vista `cuentas_que_pagan`.
- **«Presupuesto» ya no quiere decir dos cosas.** Lo que entra a la caja es **dinero disponible** y lo ve toda la obra. Un **presupuesto** es lo que algo va a costar —plomería, honorarios, adicionales—, vive en sus propias tablas y **no entra al libro**: si entrara, la caja diría que hay plata que nadie puso.
- **Los presupuestos son de quien creó la obra, uno por uno.** Un administrador invitado no los ve ni los crea. El permiso es de cada presupuesto y no de la obra, que es lo que permite mostrarle plomería al cliente y esconderle los honorarios: con un permiso por obra, o ve todo o no ve nada, y el caso que importa se queda sin cubrir. **Soporte tampoco los ve**; si hace falta, el creador da acceso.
- **El costo de un presupuesto no se pisa, se le agrega un renglón.** Un adicional es una fila nueva con su motivo y su fecha. Con una columna que se actualiza, el adicional desaparece y al mes siguiente nadie sabe que esos 300.000 entraron después ni por qué; llevar ese registro es para lo que existen.
- **El saldo de un presupuesto se calcula, nunca se guarda.** Sale de `presupuesto_saldos`: costo menos lo pagado. Si fuera una columna, anular un egreso imputado la dejaría mal para siempre. Puede quedar en negativo, igual que la caja.
- **De qué presupuesto se descuenta un egreso vive en su propia tabla, no en `movimientos`.** El libro lo ve toda la obra y esto no: como columna, cada lectura del libro se llevaría el dato puesto y esconderlo dependería de que cada consulta se acuerde de borrarlo. Aparte hay que pedirlo con un join que lleva el chequeo adentro. Lo que no se pide, no se ve.
- **El precio final y los legales se definen recién después de terminar y testear todo.** Hasta entonces quedan anotados en `docs/PENDIENTES.md` y nada más.

## Reglas al programar

- **La web es mobile first.** Los estilos base son los del celular; `sm:` y `md:` agregan, nunca al revés. La gente de una obra mira esto parada ahí, con el celular en una mano. Y mientras no exista la app de Expo, el navegador del celular ES la app. Antes de dar una pantalla por terminada, verla a 375 px de ancho. Las cifras se apilan, no van en fila: ya se rompió una vez con los presupuestos saliéndose de la card.

- **Los colores y los tamaños salen de los mockups, no de lo que viene por defecto.** La paleta entera vive en `apps/web/app/globals.css`, adentro de `@theme`, con nombres de lo que la cosa ES y no de qué color es: `tinta`, `papel`, `apagado`, `linea`, `oro`, `ladrillo`, `verde`. Ninguna pantalla elige un gris propio. Las esquinas son de 3 px y eso está fijado en la escala de radios, así que `rounded-md` ya sale bien. La tipografía es Archivo con su eje de ancho (`wdth`), que los diseños usan para títulos y montos. Esto se escribió porque la web corrió semanas con la plantilla de create-next-app sin tocar: a quien tenía el celular en oscuro le llegaba gris sobre negro, con colores que nadie había diseñado.

- **El modo oscuro está apagado a propósito.** `@custom-variant dark` lo ata a una clase `.oscuro` que no se pone en ningún lado. Los `dark:` escritos quedan dormidos, no borrados. No agregar `dark:` nuevos hasta que se diseñe de verdad.

- **44 px donde el dedo importa, 36 en lo secundario.** La fila entera de una tarea, los campos y el botón grande van a 44. Los botones comunes van a 36 y los filtros son pastillas de 12 px: tres botones de 44 arriba de una lista ocupaban media pantalla para no decir nada. Los campos de texto se quedan en 16 px en el celular porque con menos iOS hace zoom solo.

- La plata se prueba antes de escribirse. Los invariantes del libro de movimientos están en `docs/MODELO-DE-DATOS.md` y se testean sin base de datos.
- Un movimiento no se borra, se anula, y queda a la vista quién y por qué.
- **La plata lleva dos decimales, siempre.** Un monto y una cotización, dos y no más. **La cantidad de un material llega a tres, y cuántos admite lo decide la unidad**: una bolsa se pide entera, 2,5 m³ de hormigón y 12,75 m² de cerámico son normales, 1,250 tn de hierro necesita tres. El catálogo está en `packages/core/src/unidades.ts` y en la tabla `unidades`, con un trigger que lo impone. Las cantidades pueden llevar más decimales que la plata porque no se suman a ningún libro: no corren el riesgo de que los números no cierren contra el banco. `obras.lat` y `obras.lng` llevan seis porque no son un número que alguien lea sino el pin del mapa: con dos, el pin cae a un kilómetro de la obra. El formulario avisa con `montoEscribible`; `aCentavos` redondea, porque el camino de la IA necesita redondear y no fallar.
- Los montos van en `NUMERIC` en la base y en **centavos enteros** en el código. En JavaScript `0.1 + 0.2` da `0.30000000000000004`: un libro de plata que deriva no sirve. Se entra y se sale de centavos con `aCentavos` y `deCentavos`.
- Las dos patas de un cambio se guardan completas. La cotización **sugiere** el monto de la otra pata, no lo deriva: si se derivara, el redondeo haría que el libro no cierre contra el resumen del banco.
- La interfaz esconde lo que no se puede hacer; la API lo rechaza igual.
- Correr `graphify --update` a medida que avanza el código, para ver las relaciones entre roles, acciones y datos, y encontrar agujeros de permisos.

## Plata

Plan gratis y plan pago. **Sin publicidad**, decidido: deja centavos y ataca lo único que vende el producto, que es que los números ahí son serios.

- **El límite gratis son 2 obras activas donde sos administrador**, contadas por administración y no por creación, y controlado también **al nombrar administrador a otro, mirando el plan del otro**. Sin eso, el plan gratis se escapa por la promoción.
- **Entrar a una obra como miembro nunca tiene límite** ni cuesta plata.
- **Al dejar de pagar se suspende, no se borra.** Quedan administrables las 2 obras más viejas; el resto se congela (se ven enteras, no se escribe nada). Volver a pagar descongela todo. **Nada se reactiva solo**: traer una obra de vuelta es una elección explícita y ese lugar queda tomado 30 días.
- **El cobro es siempre por la web**, con Mercado Pago. Adentro de la app no hay botón de comprar, ni link, ni precio: eso evita la comisión de 15% a 30% de Apple y Google y pasa revisión sin discusión. Cuando alguien choca con el límite, la app lo dice y el link va por mail.
- **Las interpretaciones de la IA tienen cupo por cuenta y por mes**, y se cuentan en la tabla `importaciones`: tres en el plan gratis, doscientas en el pago. Se anota el PEDIDO antes de llamar a Gemini, no la confirmación, porque lo que se paga es la llamada. Leer una planilla de Excel **no** gasta cupo: eso se lee acá, sin IA. El número vive en `planes.ts` y lo decide `puedeInterpretar`.
- **Lo que cuesta plata es WhatsApp, no la IA.** Meta da 1.000 respuestas del bot gratis por mes **por número de la empresa**, no por usuario: se agotan a los 50 usuarios. Por eso el bot completo y el audio van en el plan pago.
- **Al arrancar todo corre en planes gratis** (Vercel Hobby, Neon, Clerk, R2) y cuesta el dominio. Vercel Pro entra el día que se cobra la primera suscripción. iOS se posterga: Android y web primero.

## El panel de soporte

Se llama **soporte**, no admin: en ARQuentina `admin` ya es el administrador de una obra y mezclar los dos nombres es como se escapan los permisos. El permiso vive en un **claim firmado** del token, nunca en una columna de la base, con segundo factor cada 12 horas. **El listado del panel no muestra los montos de las obras**: entrar a una pide motivo escrito, queda registrado y se le avisa al administrador. Adentro se ve todo y, durante una hora, soporte usa las pantallas de la obra como administrador. Eso lo decide `es_admin_efectivo` mirando `soporte_acciones`, así que **un insert nuevo ahí con `accion = 'abrir_obra'` reparte permiso de administrador sobre la obra de un tercero**.

## Idioma

El código, los nombres de tablas y columnas y los textos de interfaz van en español rioplatense. Los documentos también.

## Pendientes: dos listas

`docs/PENDIENTES.md` está partido en dos a pedido de Max.

- **«Qué está pendiente»** → solo la primera parte. **No nombrar** los datos de la sociedad, el precio del plan pago ni el `.com.ar`.
- **«TODOS los pendientes»** → ahí sí van los tres.

Dependen de su contador y de decisiones ya diferidas; repetirlos en cada repaso tapa lo que sí se puede hacer.
