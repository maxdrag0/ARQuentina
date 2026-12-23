# Planes y costos

Para la última etapa, cuando la app ya esté armada y probada. El orden importa: primero qué cuesta plata, después qué se cobra.

## Los planes

### Gratis

| | |
|---|---|
| Obras donde sos administrador | **2 activas** |
| Obras donde te invitaron | sin límite |
| Gente invitada por obra | 3 |
| Otros administradores en tus obras | ninguno |
| Movimientos, tareas, materiales | sin límite |
| Importar lista escrita | 3 por mes |
| Importar audio | no |
| Bot de WhatsApp | solo consultas: cuánto queda, qué falta hacer |
| Mensajes de coordinación | no |
| Descargas | PDF de la planilla, con el nombre de ARQuentina al pie |
| Obras cerradas | se pueden ver 6 meses |

### Pago

| | |
|---|---|
| Obras donde sos administrador | sin límite |
| Gente invitada | sin límite |
| Otros administradores | los que quieras |
| Importar lista y audio | sin límite, con un tope razonable |
| Bot de WhatsApp | completo: cargar movimientos, cerrar tareas, consultar |
| Mensajes de coordinación | sí |
| Descargas | PDF, Excel, ZIP de comprobantes |
| Rendición para el cliente | con el logo del estudio |
| Obras cerradas | para siempre |

### Por qué cada cosa cae de un lado

- **El bot completo es pago** porque es lo que cuesta plata. Dejar las consultas gratis sale casi nada y muestra para qué sirve.
- **El audio es pago** porque suma transcripción a la cuenta, y porque es lo que más impresiona en una demo.
- **El logo del estudio en la rendición es pago** y no cuesta nada producirlo. Un arquitecto que le manda la rendición a su cliente quiere que diga su nombre, no el nuestro.
- **Más de un administrador es pago** porque es la señal de que hay un estudio y no una persona sola. Y porque sin ese límite el plan gratis se rompe, como se ve abajo.
- **Excel es pago.** El que lo pide ya tiene un contador atrás.

**Dos obras y no cinco.** Un arquitecto independiente lleva entre dos y cinco obras a la vez. Con cinco, el que tendría que pagar no paga nunca. Con dos alcanza para entender la app con una obra de verdad y una de prueba, y el límite aparece justo cuando el trabajo empieza a ser trabajo. Es un número para ajustar con datos reales de los primeros meses, no una verdad.

## El límite se cuenta por administración, no por creación

Si el límite contara las obras que creaste, se escapa por todos lados. El caso que hay que cerrar:

> Alguien con plan gratis crea sus 3 obras. Después otro lo invita a una cuarta y lo hace administrador. Ahora administra 4 obras gratis.

Y el otro, peor:

> Alguien abre cuatro cuentas gratis. Cada una crea sus obras. Después se invitan entre ellas y se nombran administradores. Nadie pagó nunca.

### La regla

**El límite cuenta las obras activas donde sos administrador, sin importar quién las creó.**

```sql
-- las que cuentan para el límite
select count(*)
  from obra_miembros m
  join obras o on o.id = m.obra_id
 where m.usuario_id = :usuario
   and m.rol = 'admin'
   and o.archivada_en is null;
```

Se controla en **tres** momentos, no en uno:

| Momento | Qué se mira |
|---|---|
| Crear una obra | las obras que administra **quien la crea** |
| Nombrar administrador a alguien | las obras que administra **el otro**, con el plan **del otro** |
| Aceptar una invitación que viene con rol de administrador | las obras que administra **quien acepta** |

El segundo es el que cierra el agujero. Cuando Maxi quiere hacer administradora a Laura, el servidor no mira el plan de Maxi: mira el de Laura. Si Laura está en gratis y ya administra dos obras, la promoción se rechaza y la pantalla lo dice con todas las letras: «Laura ya administra 2 obras con el plan gratis. Puede entrar a esta obra como miembro, o pasar a plan pago.»

Que Laura entre como **miembro** no tiene límite y no se toca. Ve todo, no escribe nada, y no le cuesta plata a nadie.

### Lo que la regla arrastra

- **Archivar una obra libera un lugar.** El límite es sobre obras activas. Si no, se vuelve un tope de por vida y la gente queda trabada.
- **Bajar a alguien de administrador le libera un lugar.** Simétrico.
- **Una obra siempre tiene al menos un administrador.** Bajar al último se rechaza.
- **Al dejar de pagar con diez obras, quedan administrables las dos más viejas.** Las otras ocho se congelan: se siguen viendo enteras, no se escribe nada en ellas. Volver a pagar las descongela todas de una vez, sin perder nada.
- **Nada se reactiva solo.** Si archivás una de las dos activas, la pantalla te pregunta cuál traés de vuelta. Ese lugar queda tomado 30 días, para que nadie rote diez obras por dos lugares.
- **El cliente sigue viendo su obra congelada.** Que el arquitecto deje de pagarnos no es motivo para esconderle sus números al dueño de la obra.

### Lo que la regla no cierra

Quedan las cuentas títere: cuatro cuentas gratis, cada una administrando sus dos obras, y el dueño real entrando a todas como miembro para mirar. Para **cargar** un movimiento tendría que cambiar de cuenta cada vez, que es bastante incómodo.

Lo que más encarece esa maniobra ya está en el modelo: **cada cuenta necesita un teléfono distinto, verificado por WhatsApp**. Conseguir cuatro números con WhatsApp para no pagar una suscripción barata es más trabajo que pagarla.

No hace falta hacer nada más. Lo que sí conviene es mirar el dato: si aparecen muchas cuentas con el mismo mail de recuperación o con obras en la misma dirección, es una señal, no una infracción. Se mira y se decide.

## Dónde se cobra

**Siempre en la web. Nunca adentro de la app.**

Apple y Google se quedan con 15% a 30% de lo que se cobre por sus tiendas, y además obligan a usar su sistema de pago, que en Argentina convierte peor que Mercado Pago.

La forma limpia y que no tiene problemas de revisión es **no vender nada adentro de la app**: ni botón de comprar, ni link al checkout, ni mención del precio. La app es la herramienta; la cuenta y el plan se manejan en el sitio.

### Cómo se ve eso en la app

Cuando alguien con plan gratis toca «Crear obra» con dos obras ya administradas, la pantalla dice qué pasa y nada más:

> **Llegaste al límite del plan gratis**
> Administrás 2 obras. Para abrir otra, ampliá tu plan desde tu cuenta en arquentina.com.ar.
> También podés archivar una obra terminada y liberar un lugar.

Sin botón que lleve al pago, sin precio. Esa pantalla pasa revisión en las dos tiendas sin discusión.

La conversión la hace el canal que ya tenemos: cuando alguien toca ese límite, **le llega un mail** con el link para ampliar. El mail está afuera de la tienda y ahí sí se puede decir todo: precio, link directo, lo que haga falta. Es el mismo modelo que usan Netflix y Spotify, y funciona.

### El cobro

- **Mercado Pago, suscripción recurrente** (preapproval). Es lo que la gente tiene en Argentina y lo que convierte. Comisión alrededor de 5% a 6% más IVA, que hay que meter en el precio.
- **Precio entre US$8 y US$15 por mes**, cobrado en pesos y ajustado cada tanto. El número fino sale después de bajar el rate card de Meta.
- **Hay IVA de 21% sobre servicios digitales** y según la jurisdicción, Ingresos Brutos. Va al precio desde el principio, no después.

**Otra forma, para probar más adelante:** cobrar por obra activa en vez de una cuota fija. Un estudio con doce obras paga más que uno con dos. Se vende peor pero acompaña mejor el costo real, que sube con las obras y no con los usuarios.

## Publicidad: no se implementa

Decidido: **no va publicidad** y revisarlo recién cuando haya varios miles de usuarios gratis. Cuatro razones:

1. **La plata es poca.** En Argentina un usuario gratis deja entre US$0,05 y US$0,10 por mes. Con 500 usuarios gratis son entre 25 y 50 dólares al mes. No alcanza ni para la infraestructura, y hasta llegar a 500 usuarios no alcanza para nada.
2. **Cuesta trabajo.** Integrar AdMob, el consentimiento, las políticas de las tiendas y las pruebas son varios días que rinden más en cualquier otra parte del producto.
3. **La app muestra la plata de otra gente.** Un aviso al lado de un número ataca lo único que vende el producto, que es que ahí los números son serios.
4. **Los avisos empeoran la conversión.** El que se va molesto por un aviso no paga nunca. El que ama la app y choca contra el límite de dos obras, paga. El límite convierte, el aviso espanta.

El plan gratis ya está contenido por lo que cuesta plata: sin bot completo, sin audio, sin Excel, dos obras. No necesita avisos para no ser un agujero.

**Si más adelante se ponen igual**, una sola ubicación y nada más: un banner abajo en la lista de obras. Nunca adentro de una obra, nunca a la gente invitada, nunca mientras se carga un movimiento, nunca en la rendición que se descarga.

## Qué cuesta plata, de verdad

### Al arrancar: entre US$1 y US$5 por mes

Casi todo tiene un plan gratis que alcanza y sobra para los primeros cientos de obras.

| Qué es | Para qué | Al arrancar |
|---|---|---|
| **Vercel** | hospeda la web, la API y el webhook de WhatsApp | **Hobby, gratis** |
| **Neon** | la base de datos Postgres | **gratis** |
| **Clerk** | las cuentas: mail, teléfono, sesiones | **gratis** hasta 10.000 usuarios activos por mes |
| **Cloudflare R2** | las fotos de los comprobantes | **gratis** hasta 10 GB |
| **Google Play** | publicar la app de Android | **ya está paga** |
| **Apple Developer** | publicar la app de iPhone | **US$0 hasta que publiques en iOS** |
| **Dominio** | arquentina.com.ar | ~US$1 por mes |
| **WhatsApp Cloud API** | el bot | la cuenta no cuesta; se paga por mensaje |
| **Claude** | interpretar listas y mensajes | centavos |
| **Transcripción** | los audios | centavos por minuto |

### Qué es cada cosa y cuándo deja de ser gratis

**Vercel.** Es donde vive la web de Next.js: las páginas, la API y el webhook que recibe los mensajes de WhatsApp. El plan Hobby es gratis y alcanza de sobra en tráfico, pero según los términos de Vercel es para uso no comercial. Mientras estés construyendo y probando con tus propias obras, Hobby. **El día que cobrás la primera suscripción, Pro: US$20 por mes.**

Si esos 20 dólares molestan, hay dos salidas: **Cloudflare Workers**, cuyo plan gratis sí permite uso comercial y aguanta muchísimo, o **un VPS de Hetzner** a unos 5 euros corriendo Next.js. El VPS es el más barato y el que no da sorpresas de facturación, a cambio de que lo mantenés vos. Para empezar, Vercel Hobby y no pensar en esto.

**Neon.** Es la base de datos. Acá me equivoqué antes: puse 19 dólares por el plan Launch, y **el plan gratis alcanza perfectamente al principio**. Los datos de esta app son texto: una obra con 200 movimientos, 100 tareas y 50 materiales pesa menos de 1 MB. Con el plan gratis entran cientos de obras. La base se apaga sola cuando no hay nadie y la primera consulta después de un rato tarda un poco más en despertar, cosa que en esta app no se nota.

Pasás a plan pago cuando necesites más almacenamiento, más ramas de prueba o que no se apague. Eso llega bastante después de la primera suscripción cobrada.

**Clerk.** Maneja las cuentas, el login y la verificación. Gratis hasta 10.000 usuarios activos por mes, que es mucho más de lo que vas a tener en el primer año. **La verificación del teléfono la hacemos por WhatsApp y no por SMS**, así que tampoco hay costo de SMS, que es lo que suele encarecer esta parte en Argentina.

**Cloudflare R2.** Guarda las fotos de los comprobantes. Gratis hasta 10 GB y sin cobrar por lo que sale, que es la diferencia con S3. A 300 KB por foto son unas 33.000 fotos. Una obra usa 50.

**Apple.** Son 99 dólares por año y no los necesitás todavía. **Arrancá con Android y la web**, que es donde está la mayoría del mercado acá y la cuenta de Google Play ya la tenés. iOS entra después, cuando haya ingresos que lo paguen. TestFlight también necesita la cuenta paga, así que las pruebas en iPhone esperan.

### Lo que crece con el uso

Tres cosas, y una sola importa.

**WhatsApp** es la cara. Meta cobra por mensaje desde julio de 2025:

| Tipo de mensaje | Costo |
|---|---|
| Lo que escribe el usuario al bot | gratis |
| Respuesta del bot, dentro de las 24 h | **1.000 gratis por mes, después se paga** |
| Plantilla utility con la ventana abierta | gratis |
| Plantilla utility con la ventana cerrada | se paga |

**Los 1.000 gratis son por número de teléfono de la empresa, no por usuario.** Con 20 mensajes de bot por usuario al mes, se agotan a los 50 usuarios. Las tarifas de Argentina están en el rate card en pesos que Meta publica junto a su [página de precios](https://developers.facebook.com/docs/whatsapp/pricing); hay que bajarlo antes de fijar el precio del plan.

**La IA** no es problema: una importación de veinte ítems sale unos US$0,02, un mensaje al bot menos de un centavo. Una obra entera, menos de US$0,50.

**La transcripción** se cobra por minuto. Un audio de un minuto por obra por semana no mueve la aguja.

### El salto

| Momento | Qué se suma |
|---|---|
| Primera suscripción cobrada | Vercel Pro, US$20 por mes |
| Pasar de 50 usuarios con el bot prendido | WhatsApp arriba de los 1.000 gratis |
| Publicar en iOS | Apple, US$8 por mes |
| Cientos de obras activas | Neon pago, US$19 |
| 10.000 usuarios activos por mes | Clerk pago |

Hasta la primera suscripción cobrada, esto cuesta el dominio. Después del primer cliente, unos 30 dólares. Los 100 por mes llegan con bastantes clientes adentro.

## Qué hay que medir antes de fijar el precio

1. El rate card de Meta en pesos: cuánto sale una plantilla utility a Argentina.
2. Cuántos mensajes de bot y cuántas plantillas usa de verdad una obra en un mes.
3. Cuántas obras a la vez lleva la gente que prueba la app. Eso dice si el límite gratis son dos o tres.
4. Cuántos chocan contra el límite y cuántos de esos pagan.
