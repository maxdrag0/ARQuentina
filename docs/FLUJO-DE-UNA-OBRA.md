# Una obra de punta a punta

Casa Pérez, una refacción de cocina, baño e instalación eléctrica en Güemes 1847, Rosario. Es la obra que se ve en las pantallas de muestra. Sirve para probar que el modelo de datos aguanta lo que pasa de verdad.

La gente: **Maxi Drago**, arquitecto, dirige la obra. **Laura Pérez**, la dueña. **Jorge Salinas**, plomero. **Electricidad Núñez**, proveedor. **Constructora del Litoral**, que pone los albañiles.

## Lunes 1 de diciembre — Se crea la obra

Maxi abre la app y crea la obra. Escribe "Güemes 18" y Google Places completa la dirección; quedan guardados el texto, la ciudad, la provincia y las coordenadas.

Carga el presupuesto inicial: **$18.000.000 y US$12.000**. Entra como un movimiento de tipo `presupuesto_inicial` con dos patas, una por moneda.

Invita a Laura por mail y a Jorge por teléfono. Los dos entran como `miembro`: ven todo, no modifican nada.

> Qué prueba: alta de obra con georef, presupuesto de dos monedas, invitaciones por los dos canales.

## Lunes a la tarde — La lista del cliente

Laura le manda a Maxi por WhatsApp un audio de 48 segundos contando lo que quiere. Maxi lo reenvía a la app desde la pantalla de importar.

El audio se transcribe y el modelo devuelve siete tareas y tres materiales, cada uno con su rubro. Marca "cablear el circuito de los aires" como dudoso y propone climatización como alternativa. Maxi lo deja en electricidad, saca un ítem repetido y guarda.

> Qué prueba: audio a texto, texto a estructura, revisión antes de guardar, rastro de lo que propuso el modelo frente a lo que se confirmó.

## Viernes 5 — Primer pago

Anticipo de albañilería a Constructora del Litoral: **$2.400.000**, rubro albañilería. Maxi lo carga desde el celular, en la obra, y le saca una foto al recibo.

Quedan $15.600.000 y US$12.000.

> Qué prueba: egreso en pesos con rubro y comprobante.

## Viernes 12 — Compra de materiales

Cerámico 60×60, 48 m²: **$1.150.000**. Maxi carga el egreso y lo enlaza al material "cerámico 60×60" de la lista, que pasa a comprado.

Quedan $14.450.000 y US$12.000.

> Qué prueba: `materiales.movimiento_id`, que conecta la compra con lo que se pagó.

## Martes 16 — Hacen falta pesos

El presupuesto en pesos no alcanza para la semana. Maxi vende **US$2.000 a $1.245**.

En la pantalla de cambio escribe los dos números y antes de confirmar ve lo que va a quedar: US$10.000 y $16.940.000. Confirma.

Se guarda un movimiento `cambio` con dos patas: −US$2.000 y +$2.490.000, con la cotización 1.245 guardada en el movimiento.

> Qué prueba: el movimiento de dos patas y dos monedas, y que la cotización queda pegada a ese movimiento y no a la obra. Dentro de tres semanas el dólar va a estar en otro precio y este movimiento tiene que seguir diciendo 1.245.

## Miércoles 17 — Honorarios

Honorarios de dirección de obra, mes 1: **$900.000**, rubro honorarios.

Quedan $16.040.000 y US$10.000.

## Jueves 18 — Entra plata

Laura deposita **$3.000.000**. Maxi lo carga como ingreso a nombre de ella.

Quedan $19.040.000 y US$10.000.

> Qué prueba: que el presupuesto crece, no solo baja, y que el porcentaje ejecutado se recalcula sobre el total ingresado.

## Viernes 19 por la noche — Carga por WhatsApp

Maxi sale de la ferretería y le escribe al bot:

> agregá un egreso de 385400 por caños y accesorios de agua

El bot verifica que el número sea de un usuario registrado, que esté en la obra y que sea administrador. Como Maxi tiene tres obras, pregunta cuál. Maxi responde "Casa Pérez". El bot contesta:

> Egreso de $385.400 por "caños y accesorios de agua" en Casa Pérez, rubro plomería. ¿Lo cargo?

Maxi manda "sí" y queda cargado, con `origen = whatsapp` y el id del mensaje guardado.

Quedan **$18.654.600 y US$10.000**, que es lo que muestran las pantallas.

> Qué prueba: la cadena de verificación del bot, la pregunta por la obra cuando hay más de una, la confirmación obligatoria antes de tocar plata, y la idempotencia si Meta reintenta el webhook.

## Sábado 20 — Coordinar con el plomero

Maxi entra a la obra, va a tareas y toca "Avisarle a alguien". Elige a Jorge, marca dos tareas de plomería y dos materiales, y pone que van mañana.

El mensaje se arma solo y Maxi lo ve antes de mandarlo. Como Jorge no escribió en las últimas 24 horas, sale por plantilla aprobada: un mensaje corto. Jorge contesta "dale, a las 8 estoy". Esa respuesta abre la ventana de 24 horas, así que el detalle con las tareas y los materiales sale enseguida en un segundo mensaje.

La respuesta de Jorge queda guardada en la obra, con fecha y hora.

> Qué prueba: la plantilla, la ventana de 24 horas, y que la conformidad del proveedor queda registrada y no en el teléfono de alguien.

## Domingo 21 — Laura mira la obra

Laura entra desde la computadora. Ve los saldos, los nueve movimientos con quién cargó cada uno, el 21% ejecutado, las siete tareas pendientes por rubro y los seis materiales que faltan comprar.

No puede modificar nada. No necesita preguntarle nada a Maxi.

> Qué prueba: que el rol `miembro` ve lo mismo que el administrador, que es el punto de toda la app.

## Lunes 22 — Jorge marca lo que hizo

Jorge termina el desagüe del lavarropas y lo tilda desde el celular. La tarea pasa a terminadas con su nombre y la hora.

> Qué prueba: la única escritura que puede hacer un miembro. Si se decide que no la pueda hacer, este paso lo hace Maxi y conviene saber que alguien va a tener que cargarlo a mano.

## Cómo quedan los números

| | Pesos | Dólares |
|---|---|---|
| Presupuesto inicial | $18.000.000 | US$12.000 |
| Ingresos | $3.000.000 | — |
| Entró por cambio | $2.490.000 | — |
| Salió por cambio | — | −US$2.000 |
| Egresos | −$4.835.400 | — |
| **Disponible** | **$18.654.600** | **US$10.000** |

Los egresos: $2.400.000 de albañilería, $1.150.000 de cerámicos, $900.000 de honorarios y $385.400 de plomería.

No hay fila de total. Sumar las dos columnas obligaría a elegir una cotización, y en una obra de seis meses no hay una sola: la del 16 de diciembre fue 1.245 y la de marzo va a ser otra. Los informes salen por moneda. Si alguien pide un número combinado, tiene que decir con qué cotización y de qué día.
