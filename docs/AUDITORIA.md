# Auditoría de funcionamiento y seguridad

26 de diciembre de 2026. Commit auditado: `d32186d`, árbol limpio.

Lo que sigue es qué se revisó, qué se encontró, qué se arregló y qué queda
abierto. Las cosas que **no** se encontraron también están, porque saber que
algo se miró vale tanto como saber que algo falla.

## Lo que se arregló

### 1. Una planilla preparada podía voltear el servidor · grave

`packages/core/src/xlsx.ts` tenía un tope de 20 MB para lo que pesa una
planilla al abrirla. El tope existía, pero corría **después** de
`unzipSync`, o sea después de gastar la memoria que quería evitar.

Medido, no supuesto: un archivo de **390 KB alojó 401 MB** antes de que
saltara el error. El formulario acepta hasta 5 MB, así que el techo real
eran varios giga — suficiente para que una función de Vercel se quede sin
memoria con una sola subida, y el que la sube solo necesita ser
administrador de una obra, que es gratis.

Ahora el tope se mira en el índice del zip **antes** de descomprimir nada, y
se sigue mirando lo que realmente salió, porque el índice lo escribe quien
armó el archivo y puede mentir. Las dos bombas —la honesta y la mentirosa—
quedaron en `packages/core/src/xlsx.test.ts`, y la medición de memoria en
`packages/core/probar-bomba.mjs`.

### 2. El texto que escribe la gente no tenía tope · media

Las pantallas cortaban en 500 caracteres. La importación no: `confirmar` es
una acción de servidor y recibe la lista ya armada por el navegador, así que
el tope de la pantalla nunca la tocaba. Con `descripcion` como `text` sin
límite, se podían meter 5.000 renglones de cualquier largo en la base
compartida de una sola llamada.

El tope va ahora como restricción de la base (migración 011), que es el
único lugar por el que pasan todos los caminos: la pantalla, la importación,
el bot y lo que venga después. Y cada formulario tiene su `maxLength` para
que el rechazo llegue como una frase y no como un error de Postgres.

### 3. El cupo de la IA no lo contaba nadie · media, y la cara

`planes.ts` dice desde el principio que el plan gratis tiene **tres**
interpretaciones por mes y el pago doscientas. Ninguna de las dos se
controlaba en ningún lado. Con la clave de Gemini activa, cualquier
administrador de obra —cuenta gratis incluida— podía pedir interpretaciones
sin techo, con la facturación de ARQuentina.

Ahora se cuentan en la tabla `importaciones`, que existía desde la migración
002 sin que nadie le escribiera. Se anota el **pedido** antes de llamar, no
la confirmación: lo que se paga es la llamada, y si se anotara al final una
llamada que falla a la mitad saldría gratis del cupo habiéndose pagado
igual.

Leer una planilla de Excel **no** gasta cupo, porque no pasa por la IA.

### 4. Dos límites más del plan, también sin controlar · baja

`maxMiembrosPorObra` (3 en gratis) y `maxAdminsPorObra` (1 en gratis)
estaban escritos y no los miraba nadie. El de gente cuenta también las
invitaciones sin usar: si contara solo la gente que ya entró, mandar tres
links de una saltearía el tope.

### 5. El menú de la cuenta no mostraba "Mi teléfono" · funcional

`UserButton` con hijos solo funciona en un componente de cliente. Estaba en
una página de servidor, así que Clerk descartaba el renglón y lo avisaba por
consola, donde nadie lo leyó. Era exactamente la queja de que en el perfil no
había dónde cargar el teléfono.

### 6. La pantalla mostraba un número distinto del guardado · funcional

Se cargó 1.234,56 de prueba. La base guardó `-1234.56`, correcto, y la
pantalla dijo **$1.235**. `formatear` redondeaba siempre, con el argumento de
que en una obra nadie mira los centavos.

Es verdad para los montos redondos, que son casi todos —y por eso
$25.050.700 sigue saliendo sin coma—, pero el formulario deja escribir
centavos. En una app cuya promesa es que los números son serios, que la
pantalla y el libro digan lo mismo vale más que ahorrar dos dígitos.

## Lo que se revisó y está bien

**Ninguna acción de servidor está abierta.** Las 22 pasan por una puerta que
pregunta quién sos y si administrás esta obra. Y la capa de datos lo vuelve a
preguntar adentro del SQL, con `es_admin_efectivo` en el `where` de cada
insert y cada update: aunque una acción tuviera un error, la base no escribe
en una obra ajena.

**Ninguna pantalla con datos está abierta.** Las que no piden sesión son la
home, los planes y las dos de Clerk, a propósito.

**El permiso de soporte no se puede autoasignar.** Vive en un claim del
token, y la plantilla de sesión de Clerk lo llena desde `publicMetadata`
—verificado contra la configuración de la instancia, no contra el comentario
del código—, que solo escribe el backend. `unsafeMetadata`, que sí puede
escribir cualquiera desde el navegador, no toca ese claim.

**No hay inyección de SQL.** Todo lo que se interpola en una consulta va como
parámetro; no hay un solo identificador ni un `order by` armado con texto de
afuera. El `%` de las búsquedas va en el parámetro, no pegado al SQL.

**Los links de invitación son 24 bytes de `randomBytes`** en base64url, y se
consumen de forma atómica: un solo `update ... returning` adentro del mismo
statement que da de alta al miembro, así que no hay ventana para usar el
mismo link dos veces. El rol de una invitación es siempre `miembro`: un link
no puede repartir administración.

**La moneda de una pata no se puede falsear.** Un trigger de la base rechaza
cualquier moneda que la obra no lleve, así que mandar `EUR` en un pedido
armado a mano no entra.

**Lo que propone la IA llega con esquema fijo** (`responseSchema`), y nada
entra a la obra sin que una persona lo confirme en una pantalla. Un texto
preparado para confundir al modelo consigue, como mucho, que proponga
renglones raros que alguien va a leer antes de guardar.

**No hay credenciales en el repo**, ni `eval`, ni `child_process`, ni
`dangerouslySetInnerHTML`, ni un endpoint de depuración abierto. El
`.gitignore` cubre los `.env`.

## Lo que queda abierto

**La instancia de producción de Clerk todavía no existe**, y su configuración
no se hereda de la de desarrollo. El claim `metadata` hay que volver a
cargarlo ahí. Si se olvida, el panel de soporte no se abre para nadie —falla
cerrado, que es el lado correcto para fallar—, pero hay que saberlo.

**Los topes de largo son una restricción de la base, no un chequeo de las
acciones.** Un pedido armado a mano que se saltee el formulario va a recibir
un error 500 en vez de una frase. No es un agujero: la base rechaza igual.
Es una fealdad que solo ve quien está buscando problemas.

**`soporte_acciones` sigue siendo una llave.** Un insert con
`accion = 'abrir_obra'` reparte permiso de administrador sobre la obra de un
tercero durante una hora. Hoy ese insert existe en un solo archivo y está
documentado en tres lugares. Es una decisión, no un descuido, pero cualquiera
que agregue un segundo insert ahí tiene que saber qué está haciendo.

## Cómo volver a correr todo

```
npm test                                  # 450 en core + 90 en ia
cd apps/web && npx tsc --noEmit && npm run build
cd packages/core && npx tsx --expose-gc probar-bomba.mjs
cd packages/db
  node probar-topes.cjs                   # los topes de la 011
  node probar-soporte-admin.mjs           # los permisos de soporte
  npx tsx probar-cupo-ia.mjs              # el contador del cupo
  npx tsx probar-acceso.mjs               # que nadie vea la obra de otro
  npx tsx probar-anular.mjs probar-miembros.mjs probar-tareas.mjs
```
