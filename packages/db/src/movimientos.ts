import { sql } from './cliente';
import { esUuid, soloUuids } from './uuid';
import { NoEsAdministrador } from './errores';

/*
  El Rubro es el de core, no uno propio.

  Había dos tipos con el mismo nombre y distinta forma —core con obraId y
  orden, db sin ellos— y eso ya hizo fallar una pantalla: pasar los rubros de
  la base a una función de core no compilaba, y el arreglo fácil habría sido
  mapear en cada lugar. El tipo de core es el bueno: la base devuelve la fila
  entera y no hay dos verdades sobre qué es un rubro.
*/
import type { Rubro } from '@arquentina/core';
export type { Rubro };

/** Los rubros base más los propios de la obra, en el orden en que se muestran. */
export async function rubrosPara(obraId: string): Promise<Rubro[]> {
  const filas = await sql()`
    select id, obra_id, nombre, orden from rubros
     where obra_id is null or obra_id = ${obraId}
     order by orden, nombre;
  `;
  return filas.map((f) => ({
    id: f.id,
    // null quiere decir que es uno de los base, que ven todas las obras.
    obraId: f.obra_id,
    nombre: f.nombre,
    orden: f.orden,
  }));
}

export interface PataNueva {
  moneda: string;
  /** Decimal listo para Postgres, de `aDecimalSQL`. Negativo saca plata. */
  monto: string;
}

export interface MovimientoNuevo {
  obraId: string;
  tipo: 'ingreso' | 'egreso' | 'cambio' | 'presupuesto';
  fecha: string;
  concepto: string;
  rubroId: string | null;
  /** Solo en los cambios. Decimal con dos lugares. */
  cotizacion: string | null;
  comprobante: string | null;
  patas: PataNueva[];
  creadoPor: string;
  /*
    De qué presupuesto se descuenta, si se descuenta de alguno. Solo en los
    egresos. Entra en la misma transacción que el movimiento a propósito: con
    dos llamadas, una falla entre medio dejaría el egreso cargado y sin marca,
    y nadie se enteraría salvo mirando el presupuesto.
  */
  presupuestoId?: string | null;
}

/*
  Cargar un movimiento son dos o tres inserciones que entran juntas o no entran.
  Media carga —el movimiento sin sus patas— sería un movimiento sin plata, y
  los triggers de la base lo rechazan al cerrar la transacción de todos modos.

  El permiso se chequea dos veces a propósito:

  1. Una consulta aparte, para poder dar un mensaje que se entienda.
  2. Un `where es_admin_efectivo(...)` adentro del insert, que es el que de
     verdad manda. Si entre el chequeo y la escritura alguien pierde el rol
     —baja de plan, lo sacan de la obra—, la inserción no mete ninguna fila,
     las patas se quedan sin movimiento al que engancharse, la clave foránea
     falla y la transacción entera se deshace. Que es lo correcto.
*/
export async function crearMovimiento(datos: MovimientoNuevo): Promise<string> {
  const s = sql();

  const permiso = await s`
    select es_admin_efectivo(${datos.obraId}::uuid, ${datos.creadoPor}::uuid) as puede;
  `;
  if (!permiso[0]?.puede) throw new NoEsAdministrador('cargar movimientos');

  const movId = crypto.randomUUID();

  const consultas = [
    s`
      insert into movimientos (id, obra_id, tipo, fecha, concepto, rubro_id,
                               cotizacion, comprobante, creado_por)
        select ${movId}, ${datos.obraId}, ${datos.tipo}::tipo_mov,
               ${datos.fecha}::date, ${datos.concepto}, ${datos.rubroId}::uuid,
               ${datos.cotizacion}::numeric, ${datos.comprobante}, ${datos.creadoPor}
         where es_admin_efectivo(${datos.obraId}::uuid, ${datos.creadoPor}::uuid);
    `,
    ...datos.patas.map(
      (p) => s`
        insert into movimiento_patas (movimiento_id, moneda, monto)
          values (${movId}, ${p.moneda}, ${p.monto}::numeric);
      `,
    ),
  ];

  /*
    La imputación lleva sus dos permisos adentro del insert, igual que todo lo
    demás: administrar la obra y ver ESE presupuesto. Si no pasa, no se inserta
    la fila y el egreso queda cargado sin marca, que es lo correcto: la plata
    salió igual.
  */
  if (datos.presupuestoId) {
    consultas.push(s`
      insert into presupuesto_imputaciones (movimiento_id, presupuesto_id, creado_por)
        select ${movId}, p.id, ${datos.creadoPor}
          from presupuestos p
         where p.id = ${datos.presupuestoId}
           and p.obra_id = ${datos.obraId}
           and p.eliminado_en is null
           and es_admin_efectivo(p.obra_id, ${datos.creadoPor}::uuid)
           and ve_presupuesto(p.id, ${datos.creadoPor}::uuid);
    `);
  }

  await s.transaction(consultas);
  return movId;
}

/*
  Anular, que no es borrar. La fila se queda con quién lo anuló y por qué, y la
  pantalla lo muestra tachado. Los saldos lo dejan afuera.

  El `and anulado_en is null` evita que una segunda anulación pise el motivo y
  la fecha de la primera.
*/
export async function anularMovimiento(
  movimientoId: string,
  obraId: string,
  usuarioId: string,
  motivo: string,
): Promise<boolean> {
  if (!esUuid(movimientoId) || !esUuid(obraId) || !esUuid(usuarioId)) return false;

  const filas = await sql()`
    update movimientos
       set anulado_en = now(), anulado_por = ${usuarioId}, motivo_anulado = ${motivo}
     where id = ${movimientoId}
       and obra_id = ${obraId}
       and anulado_en is null
       and es_admin_efectivo(${obraId}::uuid, ${usuarioId}::uuid)
    returning id;
  `;
  return filas.length > 0;
}

/*
  Anular varios de una, que es lo que pide la multiselección.

  Una sola sentencia y no un for: si fueran N consultas, perder la señal a la
  mitad dejaría la mitad anulada y la otra mitad no, y quien lo hizo vería un
  error sin saber qué quedó. Así o entran todos o no entra ninguno.

  Devuelve los ids que realmente se anularon. Un movimiento ya anulado, de otra
  obra o inventado no entra en la lista: la pantalla se entera de cuáles
  cambiaron sin tener que creerle al pedido.
*/
export async function anularMovimientos(
  ids: readonly string[],
  obraId: string,
  usuarioId: string,
  motivo: string,
): Promise<string[]> {
  const limpios = soloUuids(ids);
  if (limpios.length === 0 || !esUuid(obraId) || !esUuid(usuarioId)) return [];

  const filas = await sql()`
    update movimientos
       set anulado_en = now(), anulado_por = ${usuarioId}, motivo_anulado = ${motivo}
     where id = any(${limpios}::uuid[])
       and obra_id = ${obraId}
       and anulado_en is null
       and es_admin_efectivo(${obraId}::uuid, ${usuarioId}::uuid)
    returning id;
  `;
  return filas.map((f) => f.id as string);
}
