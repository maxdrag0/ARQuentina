# La base

Postgres en Neon. **SQL a mano, sin ORM.**

Los invariantes de plata están escritos como restricciones y triggers de la
base. Un ORM pelearía con eso: generaría sus propias migraciones y tarde o
temprano pisaría un trigger. Acá la base es la última línea de defensa, así que
manda ella.

Las consultas van por el driver serverless de Neon con plantillas etiquetadas,
que parametriza sola.

## Migraciones

| | |
|---|---|
| `001-inicial.sql` | monedas, usuarios, obras, membresías, rubros, el libro de movimientos, tareas, materiales |
| `002-ia-bot-y-soporte.sql` | importaciones, mensajes de WhatsApp, planes, registro de soporte |
| `003-cuentas-y-prueba.sql` | tipo de cuenta, plan efectivo, el mes de prueba |
| `004-telefono-despues.sql` | el teléfono deja de ser obligatorio al registrarse |
| `005-comprobantes-por-foto.sql` | la foto de la factura y lo que la IA propone |
| `006-comprobantes-tablas.sql` | dónde se guardan los comprobantes |
| `007-rubro-de-la-obra.sql` | rubros propios de cada obra |
| `008-invitacion-por-link.sql` | el link al mail, sin contraseña |
| `009-planilla.sql` | la planilla de dos hojas |
| `010-soporte-administra.sql` | soporte administra la obra que abrió, por una hora |
| `011-topes-de-texto.sql` | cuánto puede medir cada texto que escribe la gente |
| `012-cupo-de-ia.sql` | `importaciones` cuenta también las fotos, y es el contador del cupo |

Se corren en orden y no se editan una vez aplicadas: lo que cambia va en una
migración nueva.

## Lo que la base garantiza sola

- **Un cambio de moneda lleva exactamente dos patas**, de monedas distintas y
  signos opuestos. Trigger diferido al commit, porque el movimiento se inserta
  antes que sus patas.
- **Un egreso va en negativo, un ingreso en positivo.** Mismo trigger.
- **Ninguna pata usa una moneda que la obra no lleva.**
- **Una moneda no se repite dentro de un movimiento** (clave primaria de
  `movimiento_patas`).
- **Un movimiento anulado tiene los tres datos de la anulación o ninguno.**
- **Una obra no puede tener la misma moneda dos veces.**
- **Un teléfono es una persona** (único, y con formato E.164).
- **El mismo movimiento encolado sin señal no entra dos veces**
  (`unique (obra_id, id_cliente)`), ni el mismo mensaje de WhatsApp
  (`wa_message_id` único).

## Lo que la base NO garantiza

Los permisos. `es_admin_efectivo()` y `obras_administradas()` están acá para
que la API y las políticas de RLS las usen, pero **quién puede hacer qué se
decide en `packages/core`**, con tests que corren sin base de datos.

Desde la migración 011 la base también impone cuánto puede medir cada texto
que escribe la gente —descripciones, conceptos, nombres de obra, motivos—. No
está en el formulario solamente porque la importación recibe la lista armada
por el navegador: el tope de la pantalla no la toca, y el de la base sí.

Con una excepción, desde la migración 010: `es_admin_efectivo()` también da
verdadero cuando soporte abrió esa obra hace menos de una hora, dejando el
motivo escrito en `soporte_acciones`. Es el único permiso que la base otorga
por su cuenta, y la consecuencia hay que decirla fuerte: **cualquier código
nuevo que inserte en `soporte_acciones` con `accion = 'abrir_obra'` está
repartiendo permiso de administrador sobre la obra de un tercero.** Hoy ese
insert existe en un solo lugar, `apps/web/app/soporte/obras/acciones.ts`, que
antes de escribirlo verifica el claim firmado y el segundo factor.

`packages/db/probar-soporte-admin.mjs` lo prueba contra Postgres, los casos que
tienen que dar que no incluidos: otra obra, una apertura vieja, y nadie.

RLS entra como segunda barrera cuando exista la API, no antes: una política mal
escrita sobre un esquema que todavía se mueve da falsa tranquilidad.

---

## Correrlas

Hace falta una cadena de conexión. Copiá `.env.local.example` a `.env.local` y pegá la que te da la consola de Neon. **`.env.local` no se sube al repo** y no hace falta que la pegues en ningún chat.

```
npm run migrar --workspace @arquentina/db
```

Aplica las que falten, en orden, cada una en su transacción, y anota cuáles corrieron en `migraciones_aplicadas`. Si una falla, muestra la línea exacta y no deja nada a medias.

Una migración aplicada **no se vuelve a correr ni se edita**: lo que cambia va en una migración nueva.

## Verificarlas

```
npm run verificar --workspace @arquentina/db
```

Esto es lo que vale la pena. **Prueba que la base rechaza lo que decimos que rechaza**, porque hasta que el SQL no se ejecuta contra un Postgres de verdad, cada invariante es una afirmación en un comentario.

34 comprobaciones, cada una en su transacción y deshecha al final: no deja datos.

| | |
|---|---|
| **El libro** | un cambio con una sola pata, con las dos del mismo signo, sin cotización; un egreso en positivo, con dos patas, sin patas; una pata en cero; una moneda que la obra no lleva; la misma moneda dos veces; una anulación a medias; el mismo movimiento encolado dos veces |
| **Los saldos** | los de la Casa Pérez cierran en $18.654.600 y US$10.000; un movimiento anulado no cuenta |
| **Las obras** | la misma moneda como principal y secundaria; un teléfono que no es E.164; el mismo teléfono en dos cuentas |
| **Los materiales** | 1,5 bolsas no; 2,5 y 2,125 m³ sí; 12,755 m² no, porque el m² llega a dos; 1,25 tn sí |
| **Las cuentas** | una normal con plan pago y sin vencimiento no; una de cortesía sin vencimiento sí; la cortesía no vence nunca; una prueba vencida cae a gratis; `cuentas_que_pagan` deja afuera la cortesía y la prueba |

### Los presupuestos (migración 013)

`probar-presupuestos.mjs` prueba 49 cosas contra la base, y casi todas son de permiso:
ahí es donde vive, adentro del SQL de cada consulta. Probarlo en TypeScript no diría
nada —lo que hay que ver es que la base le niegue la fila a quien no corresponde,
aunque llame a la función directamente—.

```powershell
npx tsx probar-presupuestos.mjs
```

Las dos funciones que manda todo: `ve_presupuesto(presupuesto, usuario)` en el `where`
de cada lectura, `administra_presupuestos(obra, usuario)` en el de cada escritura.

Los saldos no son columnas. La vista `presupuesto_saldos` los calcula cada vez, así que
anular un egreso imputado devuelve el saldo del presupuesto sin que nadie lo toque.

Los triggers diferidos se fuerzan con `set constraints all immediate`, porque si no saltarían recién al commit y acá no hay commit.

**Corré esto después de tocar cualquier migración.** No está en `npm test` a propósito: necesita una base viva y los tests no.

---

## Lo que encontró la primera corrida

El 23 de diciembre de 2026 el esquema se ejecutó por primera vez contra un Postgres de verdad. De las 34 comprobaciones fallaron 7, y una era un bug grave.

En `chequear_forma_del_movimiento()`, una sola función servía a los dos triggers:

```sql
where m.id = coalesce(new.id, old.id);
```

En `movimientos` la fila tiene `id`; en `movimiento_patas` tiene `movimiento_id` y **`id` no existe**. En PL/pgSQL leer un campo que no existe no devuelve nulo: es un error en tiempo de ejecución. Y `coalesce(new.…, old.…)` tampoco sirve, porque en un alta no hay `OLD` y en una baja no hay `NEW`.

Resultado: **no se podía guardar ni un movimiento válido.** Cargar un gasto habría fallado siempre.

Lo que importa no es el bug, es lo que tapaba: **trece comprobaciones daban ✓ por el motivo equivocado.** Los casos que esperan un rechazo pasaban porque la base rechazaba *todo*, también lo correcto. Parecían verdes y no probaban nada.

Por eso el verificador tiene casos de los dos tipos. Una prueba que solo confirma que algo falla no distingue entre «falla por la razón correcta» y «falla siempre». Si agregás comprobaciones, agregá siempre el caso válido al lado del inválido.
