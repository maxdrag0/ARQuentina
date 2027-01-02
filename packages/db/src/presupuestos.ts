/*
  Los presupuestos del arquitecto, contra la base.

  Todas las consultas de acá llevan el permiso adentro del SQL, no alrededor:

    · `ve_presupuesto(id, usuario)` en el `where` de cada lectura,
    · `administra_presupuestos(obra, usuario)` en el `where` de cada escritura.

  Chequear antes y escribir después deja una ventana en el medio; además una
  consulta nueva que se olvide del chequeo no tiene de dónde sacarlo. Las dos
  funciones están en la migración 013, con el porqué de cada puerta.

  La plata sale y entra como texto decimal, igual que en el resto del paquete:
  `db` no depende de `core`, así que pasar a centavos es trabajo de quien llama.
*/

import { sql } from './cliente';
import { NoAdministraPresupuestos } from './errores';
import { esUuid } from './uuid';

export interface RenglonDePresupuesto {
  id: string;
  tipo: 'original' | 'ajuste' | 'pagado_antes';
  /** Decimal. Negativo en una quita. */
  monto: string;
  motivo: string;
  fecha: string;
  anuladoEn: string | null;
  motivoAnulado: string | null;
  quienLoCargo: string;
}

export interface AccesoAPresupuesto {
  usuarioId: string;
  nombre: string;
}

export interface PresupuestoEnLista {
  id: string;
  obraId: string;
  nombre: string;
  moneda: string;
  visibleParaTodos: boolean;
  /** Decimales, ya calculados por la vista `presupuesto_saldos`. */
  costo: string;
  pagado: string;
  saldo: string;
  accesos: AccesoAPresupuesto[];
  renglones: RenglonDePresupuesto[];
  /** Cuántos egresos del libro lo descuentan. */
  egresos: number;
}

const aPresupuesto = (f: Record<string, any>): PresupuestoEnLista => ({
  id: f.id,
  obraId: f.obra_id,
  nombre: f.nombre,
  moneda: f.moneda,
  visibleParaTodos: f.visible_para_todos,
  costo: f.costo,
  pagado: f.pagado,
  saldo: f.saldo,
  accesos: f.accesos,
  renglones: f.renglones,
  egresos: f.egresos,
});

/*
  La única lectura. Los dos filtros van como parámetros que pueden ser null,
  así la lista de columnas —larga, con dos json_agg— se escribe una sola vez.
  Con dos consultas separadas, el día que cambie un campo hay que acordarse de
  las dos.
*/
async function leer(
  obraId: string | null,
  presupuestoId: string | null,
  usuarioId: string,
): Promise<PresupuestoEnLista[]> {
  const filas = await sql()`
    select p.id, p.obra_id, p.nombre, p.moneda, p.visible_para_todos,
           s.costo::text  as costo,
           s.pagado::text as pagado,
           s.saldo::text  as saldo,
           coalesce((
             select json_agg(json_build_object(
                      'usuarioId', a.usuario_id, 'nombre', u.nombre) order by u.nombre)
               from presupuesto_accesos a
               join usuarios u on u.id = a.usuario_id
              where a.presupuesto_id = p.id
           ), '[]'::json) as accesos,
           coalesce((
             select json_agg(json_build_object(
                      'id',            r.id,
                      'tipo',          r.tipo::text,
                      'monto',         r.monto::text,
                      'motivo',        r.motivo,
                      'fecha',         r.fecha::text,
                      'anuladoEn',     r.anulado_en,
                      'motivoAnulado', r.motivo_anulado,
                      'quienLoCargo',  u.nombre)
                    order by r.fecha, r.creado_en)
               from presupuesto_renglones r
               join usuarios u on u.id = r.creado_por
              where r.presupuesto_id = p.id
           ), '[]'::json) as renglones,
           (select count(*) from presupuesto_imputaciones i
              join movimientos m on m.id = i.movimiento_id
             where i.presupuesto_id = p.id and m.anulado_en is null)::int as egresos
      from presupuestos p
      join presupuesto_saldos s on s.presupuesto_id = p.id
     where p.eliminado_en is null
       and (${obraId}::uuid is null or p.obra_id = ${obraId}::uuid)
       and (${presupuestoId}::uuid is null or p.id = ${presupuestoId}::uuid)
       and ve_presupuesto(p.id, ${usuarioId}::uuid)
     order by p.orden, p.creado_en;
  `;
  return filas.map(aPresupuesto);
}

/*
  Los presupuestos de una obra que esta persona puede ver.

  Alguien sin acceso a ninguno recibe una lista vacía, que es lo mismo que
  recibiría si la obra no tuviera ninguno cargado. A propósito: la pantalla no
  dibuja nada y quien mira no se entera de que existen.
*/
export async function presupuestosDe(
  obraId: string,
  usuarioId: string,
): Promise<PresupuestoEnLista[]> {
  if (!esUuid(obraId) || !esUuid(usuarioId)) return [];
  return leer(obraId, null, usuarioId);
}

/** Uno solo, si esta persona lo ve. Null si no existe o si no lo ve: es lo mismo. */
export async function presupuestoPara(
  presupuestoId: string,
  usuarioId: string,
): Promise<PresupuestoEnLista | null> {
  if (!esUuid(presupuestoId) || !esUuid(usuarioId)) return null;
  const filas = await leer(null, presupuestoId, usuarioId);
  return filas[0] ?? null;
}

// ──────────────────────────────────────────────────────────── escribir

export interface PresupuestoNuevo {
  obraId: string;
  nombre: string;
  moneda: string;
  /** Decimal listo para Postgres. */
  costo: string;
  /**
   * Lo que ya estaba pagado cuando se cargó acá. Decimal, en positivo, o null.
   * Sale de `costo − saldo` en la pantalla: el saldo no se guarda, se calcula.
   */
  pagadoAntes: string | null;
  fecha: string;
  creadoPor: string;
}

/*
  Crear un presupuesto son dos o tres inserciones que entran juntas o no entran.

  El permiso va en el `where` del primer insert. Si no pasa, no se inserta el
  presupuesto, el renglón se queda sin a quién engancharse, la clave foránea
  falla y la transacción entera se deshace. Es el mismo mecanismo que usa
  `crearMovimiento`, y es el que de verdad manda: el chequeo de arriba está
  solo para poder dar un mensaje que se entienda.
*/
export async function crearPresupuesto(datos: PresupuestoNuevo): Promise<string> {
  const s = sql();

  const permiso = await s`
    select administra_presupuestos(${datos.obraId}::uuid, ${datos.creadoPor}::uuid) as puede;
  `;
  if (!permiso[0]?.puede) throw new NoAdministraPresupuestos('cargar presupuestos');

  const id = crypto.randomUUID();
  const consultas = [
    s`
      insert into presupuestos (id, obra_id, nombre, moneda, creado_por, orden)
        select ${id}, ${datos.obraId}, ${datos.nombre}, ${datos.moneda}, ${datos.creadoPor},
               coalesce((select max(orden) + 10 from presupuestos
                          where obra_id = ${datos.obraId}::uuid), 0)
         where administra_presupuestos(${datos.obraId}::uuid, ${datos.creadoPor}::uuid);
    `,
    s`
      insert into presupuesto_renglones (presupuesto_id, tipo, monto, motivo, fecha, creado_por)
        values (${id}, 'original', ${datos.costo}::numeric, 'Presupuesto original',
                ${datos.fecha}::date, ${datos.creadoPor});
    `,
  ];

  if (datos.pagadoAntes) {
    consultas.push(s`
      insert into presupuesto_renglones (presupuesto_id, tipo, monto, motivo, fecha, creado_por)
        values (${id}, 'pagado_antes', ${datos.pagadoAntes}::numeric,
                'Pagado antes de cargarlo acá', ${datos.fecha}::date, ${datos.creadoPor});
    `);
  }

  await s.transaction(consultas);
  return id;
}

export interface RenglonNuevo {
  presupuestoId: string;
  obraId: string;
  /** Decimal. Negativo en una quita. */
  monto: string;
  motivo: string;
  fecha: string;
  creadoPor: string;
}

/** Un adicional o una quita. El signo del monto decide cuál es. */
export async function agregarRenglon(datos: RenglonNuevo): Promise<boolean> {
  if (!esUuid(datos.presupuestoId) || !esUuid(datos.obraId) || !esUuid(datos.creadoPor)) {
    return false;
  }
  const filas = await sql()`
    insert into presupuesto_renglones (presupuesto_id, tipo, monto, motivo, fecha, creado_por)
      select p.id, 'ajuste', ${datos.monto}::numeric, ${datos.motivo},
             ${datos.fecha}::date, ${datos.creadoPor}
        from presupuestos p
       where p.id = ${datos.presupuestoId}
         and p.obra_id = ${datos.obraId}
         and p.eliminado_en is null
         and administra_presupuestos(p.obra_id, ${datos.creadoPor}::uuid)
    returning id;
  `;
  return filas.length > 0;
}

/*
  Anular un renglón, que no es borrarlo. Queda quién y por qué, como en el
  libro. El `and anulado_en is null` impide que una segunda anulación pise el
  motivo de la primera.
*/
export async function anularRenglon(
  renglonId: string,
  obraId: string,
  usuarioId: string,
  motivo: string,
): Promise<boolean> {
  if (!esUuid(renglonId) || !esUuid(obraId) || !esUuid(usuarioId)) return false;
  const filas = await sql()`
    update presupuesto_renglones r
       set anulado_en = now(), anulado_por = ${usuarioId}, motivo_anulado = ${motivo}
      from presupuestos p
     where r.id = ${renglonId}
       and p.id = r.presupuesto_id
       and p.obra_id = ${obraId}
       and r.anulado_en is null
       and administra_presupuestos(p.obra_id, ${usuarioId}::uuid)
    returning r.id;
  `;
  return filas.length > 0;
}

/** Abrirlo a toda la obra, o volver a cerrarlo. */
export async function cambiarVisibilidad(
  presupuestoId: string,
  obraId: string,
  usuarioId: string,
  visibleParaTodos: boolean,
): Promise<boolean> {
  if (!esUuid(presupuestoId) || !esUuid(obraId) || !esUuid(usuarioId)) return false;
  const filas = await sql()`
    update presupuestos
       set visible_para_todos = ${visibleParaTodos}
     where id = ${presupuestoId}
       and obra_id = ${obraId}
       and eliminado_en is null
       and administra_presupuestos(obra_id, ${usuarioId}::uuid)
    returning id;
  `;
  return filas.length > 0;
}

/*
  Mostrarle este presupuesto a una persona.

  El `exists` sobre `obra_miembros` no sobra: sin él se le podría dar acceso a
  alguien que no está en la obra, y ese acceso quedaría esperando a que entre.
*/
export async function darAcceso(
  presupuestoId: string,
  obraId: string,
  aQuien: string,
  usuarioId: string,
): Promise<boolean> {
  if (![presupuestoId, obraId, aQuien, usuarioId].every(esUuid)) return false;
  const filas = await sql()`
    insert into presupuesto_accesos (presupuesto_id, usuario_id, dado_por)
      select p.id, ${aQuien}, ${usuarioId}
        from presupuestos p
       where p.id = ${presupuestoId}
         and p.obra_id = ${obraId}
         and p.eliminado_en is null
         and administra_presupuestos(p.obra_id, ${usuarioId}::uuid)
         and exists (select 1 from obra_miembros m
                      where m.obra_id = p.obra_id and m.usuario_id = ${aQuien}::uuid)
    on conflict (presupuesto_id, usuario_id) do nothing
    returning presupuesto_id;
  `;
  return filas.length > 0;
}

export async function sacarAcceso(
  presupuestoId: string,
  obraId: string,
  aQuien: string,
  usuarioId: string,
): Promise<boolean> {
  if (![presupuestoId, obraId, aQuien, usuarioId].every(esUuid)) return false;
  const filas = await sql()`
    delete from presupuesto_accesos a
     using presupuestos p
     where a.presupuesto_id = ${presupuestoId}
       and a.usuario_id = ${aQuien}
       and p.id = a.presupuesto_id
       and p.obra_id = ${obraId}
       and administra_presupuestos(p.obra_id, ${usuarioId}::uuid)
    returning a.presupuesto_id;
  `;
  return filas.length > 0;
}

/*
  Eliminar uno. Se marca, no se borra: sus renglones cuentan la historia de los
  adicionales y un egreso imputado tiene que poder decir de dónde se descontó.
*/
export async function eliminarPresupuesto(
  presupuestoId: string,
  obraId: string,
  usuarioId: string,
): Promise<boolean> {
  if (![presupuestoId, obraId, usuarioId].every(esUuid)) return false;
  const filas = await sql()`
    update presupuestos
       set eliminado_en = now()
     where id = ${presupuestoId}
       and obra_id = ${obraId}
       and eliminado_en is null
       and administra_presupuestos(obra_id, ${usuarioId}::uuid)
    returning id;
  `;
  return filas.length > 0;
}

// ──────────────────────────────────────────────────────── imputaciones

/*
  Descontar un egreso de un presupuesto.

  Dos permisos, los dos adentro del SQL: administrar la obra —lo pidió Max, un
  administrador con acceso puede descontar— y ver ESE presupuesto. Sin el
  segundo, cualquier administrador descontaría de los honorarios del creador
  sin poder verlos, y el saldo se movería sin que quien lo mira entienda por qué.

  `do nothing` y no `do update`: cambiar a qué presupuesto apunta un egreso que
  ya estaba imputado movería el saldo de uno que quizá no se ve. Para cambiarlo
  hay que quitar la imputación primero, y quitarla pide ver la de ahora.
*/
export async function imputar(
  movimientoId: string,
  presupuestoId: string,
  obraId: string,
  usuarioId: string,
): Promise<boolean> {
  if (![movimientoId, presupuestoId, obraId, usuarioId].every(esUuid)) return false;
  const filas = await sql()`
    insert into presupuesto_imputaciones (movimiento_id, presupuesto_id, creado_por)
      select ${movimientoId}, p.id, ${usuarioId}
        from presupuestos p
       where p.id = ${presupuestoId}
         and p.obra_id = ${obraId}
         and p.eliminado_en is null
         and es_admin_efectivo(p.obra_id, ${usuarioId}::uuid)
         and ve_presupuesto(p.id, ${usuarioId}::uuid)
    on conflict (movimiento_id) do nothing
    returning movimiento_id;
  `;
  return filas.length > 0;
}

/** Sacarle la marca a un egreso. Pide ver el presupuesto del que se descuenta hoy. */
export async function quitarImputacion(
  movimientoId: string,
  obraId: string,
  usuarioId: string,
): Promise<boolean> {
  if (![movimientoId, obraId, usuarioId].every(esUuid)) return false;
  const filas = await sql()`
    delete from presupuesto_imputaciones i
     using presupuestos p
     where i.movimiento_id = ${movimientoId}
       and p.id = i.presupuesto_id
       and p.obra_id = ${obraId}
       and es_admin_efectivo(p.obra_id, ${usuarioId}::uuid)
       and ve_presupuesto(p.id, ${usuarioId}::uuid)
    returning i.movimiento_id;
  `;
  return filas.length > 0;
}

export interface MarcaDePresupuesto {
  movimientoId: string;
  presupuestoId: string;
  nombre: string;
}

/*
  Qué egresos del libro llevan marca, para quien puede verla.

  Esto es lo que hace que la marca sea privada sin que el libro sepa nada: la
  lista de movimientos se arma aparte y esta consulta le agrega las marcas que
  a esta persona le corresponden. A quien no tiene acceso le vuelve vacía y la
  fila del egreso se dibuja igual que cualquier otra.
*/
export async function marcasDePresupuesto(
  obraId: string,
  usuarioId: string,
): Promise<MarcaDePresupuesto[]> {
  if (!esUuid(obraId) || !esUuid(usuarioId)) return [];
  const filas = await sql()`
    select i.movimiento_id, i.presupuesto_id, p.nombre
      from presupuesto_imputaciones i
      join presupuestos p  on p.id = i.presupuesto_id
      join movimientos m   on m.id = i.movimiento_id
     where m.obra_id = ${obraId}
       and p.eliminado_en is null
       and ve_presupuesto(p.id, ${usuarioId}::uuid);
  `;
  return filas.map((f) => ({
    movimientoId: f.movimiento_id,
    presupuestoId: f.presupuesto_id,
    nombre: f.nombre,
  }));
}

export interface PresupuestoParaElegir {
  id: string;
  nombre: string;
  moneda: string;
  saldo: string;
}

/*
  Los que se le pueden ofrecer a quien carga un egreso.

  Vienen los de las dos monedas y el formulario filtra por la que eligió: la
  moneda se cambia en la misma pantalla y pedir la lista de nuevo a cada cambio
  sería un viaje al servidor para filtrar cuatro filas.
*/
export async function presupuestosParaElegir(
  obraId: string,
  usuarioId: string,
): Promise<PresupuestoParaElegir[]> {
  if (!esUuid(obraId) || !esUuid(usuarioId)) return [];
  const filas = await sql()`
    select p.id, p.nombre, p.moneda, s.saldo::text as saldo
      from presupuestos p
      join presupuesto_saldos s on s.presupuesto_id = p.id
     where p.obra_id = ${obraId}
       and p.eliminado_en is null
       and es_admin_efectivo(p.obra_id, ${usuarioId}::uuid)
       and ve_presupuesto(p.id, ${usuarioId}::uuid)
     order by p.orden, p.creado_en;
  `;
  return filas.map((f) => ({
    id: f.id,
    nombre: f.nombre,
    moneda: f.moneda,
    saldo: f.saldo,
  }));
}

export interface ResumenDePresupuestos {
  moneda: string;
  cuantos: number;
  costo: string;
  saldo: string;
}

/*
  El resumen de la tarjeta de la caja. Consulta propia y no `presupuestosDe`
  porque se dibuja cada vez que alguien abre la obra: traer los renglones de
  todos los presupuestos para mostrar dos números sería leer de más en la
  pantalla más visitada.

  Una línea por moneda, sin total combinado, por lo mismo que los saldos de la
  obra: pesos y dólares no se suman.
*/
export async function resumenDePresupuestos(
  obraId: string,
  usuarioId: string,
): Promise<ResumenDePresupuestos[]> {
  if (!esUuid(obraId) || !esUuid(usuarioId)) return [];
  const filas = await sql()`
    select s.moneda,
           count(*)::int      as cuantos,
           sum(s.costo)::text as costo,
           sum(s.saldo)::text as saldo
      from presupuesto_saldos s
     where s.obra_id = ${obraId}
       and ve_presupuesto(s.presupuesto_id, ${usuarioId}::uuid)
     group by s.moneda
     order by s.moneda;
  `;
  return filas.map((f) => ({
    moneda: f.moneda,
    cuantos: f.cuantos,
    costo: f.costo,
    saldo: f.saldo,
  }));
}
