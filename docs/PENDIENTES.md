# Pendientes

Dos listas que no se mezclan.

- **«Decime qué está pendiente»** → solo la primera parte: lo que se puede hacer ahora.
- **«Decime TODOS los pendientes»** → también los diferidos del final.

Última revisión: 23 de diciembre de 2026.

---

## Lo que puedo hacer yo

En orden de lo que más destraba.

| | Depende de | Por qué importa |
|---|---|---|
| **Cargar movimientos** | nada | Hoy el presupuesto solo se carga al crear la obra. Falta el gasto, el ingreso y el cambio de moneda, que es el uso de todos los días |
| **Tareas y materiales** | nada | Incluye la importación por IA, que ya está escrita y testeada en `packages/ia` pero no tiene pantalla |
| **Invitar gente a una obra** | nada | Sin esto la obra es de una sola persona y se pierde la promesa del producto |
| **Clerk en castellano** | nada | La pantalla de registro está en inglés |
| **El panel de soporte** | nada | Reusar lo de `microservicios` y `lavadero-ecommerce` |
| **Probar la transcripción de verdad** | clave de Gemini | Hoy está testeada contra un cliente falso |
| **El webhook de WhatsApp** | número de prueba de Meta | **Max lo dejó para después (23/12/2026).** No se toca hasta que avise |

### Andando

| | |
|---|---|
| Entrar y registrarse | Clerk, con email o Google. Sin SMS |
| Mis obras | Lista con saldos por moneda, estado vacío y aviso de teléfono faltante |
| Crear una obra | Con tipo, dirección, monedas y presupuesto opcional |
| Ver una obra | Saldos y movimientos, con el permiso adentro de la consulta |

## Lo que depende de vos

| | Para qué | Cuánto lleva |
|---|---|---|
| **Clave de Gemini** | transcribir audios e interpretar listas | en Google AI Studio. **Con facturación activa en el proyecto**: la cuota gratis entrena con lo que le mandás y por acá pasan datos de clientes |
| **Cuenta de Meta Business** | el número de prueba destraba el bot entero | diferido por Max el 23/12/2026 |
| **Cuenta de Vercel** | ver la web desde el celular | no urge, primero corre local |
| **Probar el formulario** | encontrar lo que yo no veo | creá una obra de verdad y contame qué molesta |

### Decidido y andando

| | |
|---|---|
| Base de datos | Neon, migrada. Las 34 comprobaciones del esquema pasan |
| Autenticación | Clerk, aplicación `arquentina`. Se registra con email + teléfono; el nombre de usuario se sacó el 23/12/2026 |
| Dominio | `arquentina.com`, comprado en Porkbun el 23/12/2026 |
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
