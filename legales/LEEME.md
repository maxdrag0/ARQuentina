# Los legales de ARQuentina

Dos documentos. Escritos para que los revise un abogado, no para publicarlos
como están.

| Documento | Archivo | Qué es |
|---|---|---|
| Términos y Condiciones y Política de Privacidad | `textos/TERMINOS-Y-PRIVACIDAD.md` | el contrato, en cuatro capítulos |
| Aviso de Privacidad para invitados | `textos/AVISO-INVITADOS.md` | información, no contrato |

**Un solo contrato, aceptado una vez al registrarse.** En ARQuentina hay una
sola clase de usuario: la misma persona administra una obra y, en otra, es
invitada a mirarla. Partirlo en varios archivos obligaría a pedir aceptaciones
separadas en momentos distintos, y a que alguien quedara vinculado por un texto
que nunca leyó entero.

Los cuatro capítulos: I el servicio y la cuenta, II las funcionalidades
automatizadas y la mensajería, III la privacidad, IV los datos de terceros.

**Lo único que no se unifica** es el aviso para quien entra por invitación sin
registrar cuenta. No es un contrato y no hay nada que aceptar: es la
información que el artículo 6 de la Ley 25.326 obliga a darle a alguien cuyos
datos están en un sistema. Hacerlo leer las condiciones comerciales —precios,
renovación, baja— para encontrar sus dos párrafos sería peor para esa persona,
no mejor. Si después se crea una cuenta, ahí acepta el contrato entero.

## Los datos de la sociedad no van adentro de los textos

Aparecen como marcadores entre corchetes y se completan una sola vez en
`datos.js`. Hoy faltan siete, todos de la sociedad. `faltantes()` los lista.

## Por qué el Capítulo IV

Es la parte que más importa acá y la que no suele estar.

La app guarda el nombre y el teléfono de **gente que nunca se registró**: el
plomero, el electricista, el proveedor. Esos datos los carga el arquitecto, no
ellos. En los términos de la Ley 25.326, el arquitecto es el **responsable** de
esos datos y nosotros el **encargado**: los tratamos por su cuenta y orden.

El Capítulo IV escribe quién responde por qué. Sin él, el día que un plomero
reclame por recibir mensajes, no hay nada que diga quién tenía que pedirle el
consentimiento.

## Lo que hay que mirar con el equipo de legales

1. **La vigencia de la Ley 25.326.** Hubo proyectos para reemplazarla. Los
   textos citan 25.326 y el Decreto 1558/2001; conviene confirmar qué está en
   vigor a la fecha de publicación y si cambiaron los plazos de respuesta.
2. **Si corresponde inscribir la base ante la AAIP**, y quién: nosotros, el
   arquitecto, o los dos.
3. **Los plazos de conservación.** Propuestos, no decididos:

   | Dato | Propuesta | Por qué |
   |---|---|---|
   | Obra borrada | 12 meses | una obra termina y medio año después alguien pregunta qué se le pagó al plomero. Un año cubre un ciclo fiscal |
   | Registro de mensajes | 6 meses | es el dato más expuesto: teléfonos de gente que no se registró. Alcanza para resolver un "yo nunca dije eso" y limita el riesgo |
   | Registro de operaciones | 24 meses | un incidente de seguridad suele descubrirse tarde, y acá hay menos dato personal |

   **Lo que hay que preguntar:** la responsabilidad del constructor por ruina
   total o parcial corre diez años (arts. 1273 a 1277 del CCyC). Si un juez
   pidiera el registro de una obra al año ocho, nosotros no lo tendríamos. La
   pregunta es si eso es problema nuestro o del arquitecto, que puede exportar
   su obra cuando quiera. Mi lectura es que es de él, pero no es una lectura
   que deba hacer yo.
4. **Las transferencias internacionales.** Todos los prestadores están en
   Estados Unidos salvo el de cobros. Los textos invocan la Disposición
   60-E/2016 de la AAIP; hay que confirmar que siga siendo el instrumento
   correcto y firmar las cláusulas con cada prestador.
5. **La figura societaria y el IVA** sobre servicios digitales, con el contador.
6. **El valor probatorio del "dale" del plomero.** Los términos aclaran que no
   es firma digital de la Ley 25.506 y que no perfecciona contrato. Vale
   confirmar que alcance.

## Los dos botones que exige la ley

`/arrepentimiento` y `/baja`, por la Resolución 424/2020. Van en el pie de
**todas** las páginas públicas, destacados y sin pedir sesión, porque la norma
dice «a simple vista, en lugar destacado y en el primer acceso».

Son obligatorios desde la primera suscripción cobrada, no antes.

## Dónde van a vivir

Cuando exista `apps/web`, esta carpeta se muda a
`apps/web/src/features/legales/`. Las rutas que los textos enlazan
(`/legales/terminos` y `/legales/aviso-invitados`) ya están escritas pensando
en eso.

La app del celular **no lleva copia**: enlaza a esas mismas páginas. Un `.md`
metido adentro de la app queda viejo el día que se cambia el texto y nadie se
entera.

## Estado

Al 23/12/2026: los dos textos escritos, **ninguno publicado**, diez datos sin
completar, sin revisión del equipo de legales.
