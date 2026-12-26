# Pendientes

Dos listas que no se mezclan.

- **«Decime qué está pendiente»** → solo la primera parte: lo que se puede hacer ahora.
- **«Decime TODOS los pendientes»** → también los diferidos del final.

Última revisión: 26 de diciembre de 2026, después de la auditoría.

---

## Lo que puedo hacer yo

En orden de lo que más destraba.

| | Depende de | Por qué importa |
|---|---|---|
| **Los textos de interfaz afuera de los componentes** | nada | Es la regla del CLAUDE.md que el código todavía no cumple. Hoy están escritos adentro de cada pantalla, y ya son veinte archivos |
| **Las rutas de la API** | nada | Es el prerrequisito de la app de celular. La web habla con la base directo, y Expo no puede |
| **Guardar la foto del comprobante** | dónde guardarla | El campo `importaciones.imagen_path` está listo y vacío: hoy la foto se lee y se tira. Hace falta un lugar donde poner los archivos (Vercel Blob o similar) |
| **Atar el material comprado al egreso** | decisión | `materiales.movimiento_id` existe y no se usa. Marcar algo como comprado no lo liga a la plata que salió |
| **La barra de % ejecutado de los mockups** | decisión | Falta definir qué cuenta como presupuesto y como gastado cuando hay cambios de moneda |
| **Apagarle el segundo factor a alguien desde soporte** | nada | Si una persona pierde el teléfono, hoy no hay forma de devolverle la cuenta. Tiene que quedar anotado en `soporte_acciones`, como todo lo que hace soporte |
| **La app de celular (Expo)** | las rutas de la API | Después de la web, como se decidió |
| **Probar la transcripción y la interpretación de verdad** | clave de Gemini | Hoy están testeadas contra un cliente falso. La planilla de Excel anda igual sin clave |
| **El webhook de WhatsApp** | número de prueba de Meta | **Max lo dejó para después (23/12/2026).** No se toca hasta que avise |

### Andando

| | |
|---|---|
| Entrar y registrarse | Clerk, en castellano, con email o Google. Sin SMS |
| Mis obras | Lista con saldos por moneda, estado vacío y aviso de teléfono faltante que lleva a cargarlo |
| Crear una obra | Con tipo, dirección, monedas y presupuesto opcional |
| Caja | Saldos y movimientos, con el permiso adentro de la consulta |
| Cargar movimientos | Gasto, ingreso y cambio de moneda, con la fecha en la hora de la obra |
| **Anular movimientos** | Deslizando el renglón, con el tacho en computadora, o varios con mantener apretado. El saldo vuelve solo. Lo anulado no se ve salvo que se pida |
| Tareas y materiales | Por rubro, con filtros, firma de quién terminó cada una, y cantidades que respetan la unidad |
| **Importar en lote** | Pegando la lista, con un archivo de texto, o con una planilla de Excel que primero se baja. La planilla no usa la IA |
| Foto de una factura | Lee el comprobante y propone un egreso para revisar. Falta la clave de Gemini |
| Invitar gente | Link con token, que vence en siete días y se quema al usarlo |
| Mi cuenta | Cargar y cambiar el teléfono. El 0 y el 15 se sacan solos |
| **El panel de soporte** | Obras, usuarios, planes y registro, con segundo factor y motivo escrito para entrar a una obra ajena |
| **Cookies** | Las de la sesión no se piden; las de preferencias sí, y rechazarlas borra lo que había |
| La paleta de los mockups | Colores, tipografía y tamaños de los diseños originales, vistos a 375 px con datos reales |

## Lo que depende de vos

| | Para qué | Cuánto lleva |
|---|---|---|
| **Clave de Gemini** | transcribir audios e interpretar listas | en Google AI Studio. **Con facturación activa en el proyecto**: la cuota gratis entrena con lo que le mandás y por acá pasan datos de clientes |
| **Cuenta de Meta Business** | el número de prueba destraba el bot entero | diferido por Max el 23/12/2026 |
| **El claim de la instancia de producción de Clerk** | que el panel de soporte abra en producción | cuando crees la instancia de producción hay que volver a cargar `metadata = {{user.public_metadata}}`. No se copia de la de desarrollo. Si falta, el panel no abre para nadie |
| **Probar el formulario** | encontrar lo que yo no veo | creá una obra de verdad y contame qué molesta |
| **Abrir las planillas en Excel de verdad** | confirmar que el archivo que generamos abre bien | están en tu Escritorio: `ARQuentina-tareas.xlsx` y `ARQuentina-materiales.xlsx`. El lector y el escritor están probados uno contra el otro, pero Excel de verdad no lo puedo abrir yo |

### Decidido y andando

| | |
|---|---|
| Base de datos | Neon, migrada. Las 34 comprobaciones del esquema pasan |
| Autenticación | Clerk, aplicación `arquentina`. Se registra con email + teléfono; el nombre de usuario se sacó el 23/12/2026 |
| Dominio | `arquentina.com`, comprado en Porkbun el 23/12/2026 |
| Vercel | proyecto creado, repositorio `maxdrag0/ARQuentina` privado, variables cargadas salvo la de Gemini |
| Transcripción | Gemini, detrás de la interfaz `Transcriptor`. El de Groq queda escrito por si su login vuelve a andar |
| Sin señal | cargar un movimiento se encola en los dos planes; el modo offline completo es pago |
| Publicidad | no se implementa |
| Cobro | siempre por la web, nunca por las tiendas |
| Monedas | cada obra elige las suyas en ISO 4217 |
| Plazos | 12 meses la obra borrada, 6 los mensajes, 24 el registro de operaciones |

---

# Diferidos

> **Esto no va en el repaso normal.** Aparece solo cuando Max pide **todos** los pendientes.
>
> El precio final y los legales se definen recién después de sacar las pruebas, testear todo y verificar que está funcional. Decidido por Max el 23 de diciembre de 2026, y confirmado otra vez ese mismo día.

## Los datos de la sociedad

**Decide:** Max con su contador.
**Bloquea:** publicar los legales. Nada más.

Faltan siete marcadores en [legales/datos.js](../legales/datos.js): `RAZON SOCIAL`, `CUIT`, `DOMICILIO`, `JURISDICCION`, `MAIL DE CONTACTO`, `FECHA DE PUBLICACION` y `DONDE ESTEN PUBLICADOS` —este último sale solo cuando exista la web.

Mientras falten, `LEGALES_PUBLICADOS` queda en `false` y las páginas de legales no se enlazan desde ningún lado.

Hay un cruce que conviene tener presente: **la verificación de empresa de Meta también pide CUIT.** Si el CUIT tarda, el número real de WhatsApp tarda. El de prueba no lo necesita.

## El precio del plan pago

**Decide:** Max.
**Bloquea:** la pantalla de cobro y los textos de conversión.
**Depende de:** el rate card de WhatsApp para Argentina, que Meta no publica en abierto. Sin eso no se sabe cuánto cuesta un usuario activo por mes, y el precio es una corazonada.
**Rango estimado:** US$8 a 15 por mes, de [PLANES-Y-COSTOS.md](PLANES-Y-COSTOS.md). Al cobrarlo en pesos hay que decidir si se ajusta por inflación o se fija anual.

## El `.com.ar` como defensa de marca

**Decide:** Max. No bloquea nada.

`arquentina.com.ar` sigue libre, $8.500 al año. Solo se compra en [nic.ar/buscar-dominio](https://nic.ar/buscar-dominio) —ningún registrador internacional lo vende— y pide CUIT con Clave Fiscal Nivel 2. Sirve para que no lo tenga otro, redirigiendo al `.com`. Mismo trámite que los legales, así que se hacen juntos.
