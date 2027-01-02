/*
  Las obras que una persona puede ver.

  Un invitado ve la obra entera igual que un administrador: eso se decidió al
  principio y es la promesa del producto. Lo que cambia es qué puede hacer, no
  qué puede ver, y eso lo resuelve `permisos.ts` en core.
*/

import { sql } from './cliente';
import { esUuid } from './uuid';

export interface SaldoDeMoneda {
  moneda: string;
  saldo: string;
}

export interface ObraEnLista {
  id: string;
  nombre: string;
  tipo: string;
  direccion: string;
  ciudad: string;
  pais: string;
  monedaPrincipal: string;
  monedaSecundaria: string | null;
  esAdmin: boolean;
  saldos: SaldoDeMoneda[];
  tareasPendientes: number;
  tareasHechas: number;
  /*
    Lo mismo para materiales. Faltaba, y sin esto la tarjeta de una obra podia
    decir "7 tareas pendientes" pero no que ademas faltaba comprar media lista:
    quien mira la pantalla de obras se llevaba la mitad de lo que falta.
  */
  materialesPendientes: number;
  materialesComprados: number;
}

export async function obrasDe(usuarioId: string): Promise<ObraEnLista[]> {
  /*
    El administrador se decide con es_admin_efectivo(), no mirando el rol: al
    bajar de plan, los administradores de más quedan suspendidos y no pueden
    tocar nada. Esa regla vive en la base para que no haya dos versiones.

    Los saldos salen de la vista `saldos_obra`, que ya deja afuera los
    movimientos anulados. No se suman monedas entre sí y no se convierte nada:
    cada moneda va por su lado, que es como se decidió mostrarlo.
  */
  const filas = await sql()`
    select o.id, o.nombre, o.tipo::text, o.direccion, o.ciudad, o.pais,
           o.moneda_principal, o.moneda_secundaria,
           es_admin_efectivo(o.id, m.usuario_id) as es_admin,
           coalesce((
             select json_agg(json_build_object('moneda', s.moneda,
                                               'saldo',  s.saldo::text)
                             order by s.moneda)
               from saldos_obra s where s.obra_id = o.id
           ), '[]'::json) as saldos,
           (select count(*) from tareas t
             where t.obra_id = o.id and t.eliminada_en is null
               and t.hecha_en is null)::int as tareas_pendientes,
           (select count(*) from tareas t
             where t.obra_id = o.id and t.eliminada_en is null
               and t.hecha_en is not null)::int as tareas_hechas,
           (select count(*) from materiales x
             where x.obra_id = o.id and x.eliminado_en is null
               and x.comprado_en is null)::int as materiales_pendientes,
           (select count(*) from materiales x
             where x.obra_id = o.id and x.eliminado_en is null
               and x.comprado_en is not null)::int as materiales_comprados
      from obras o
      join obra_miembros m on m.obra_id = o.id
     where m.usuario_id = ${usuarioId}
       and o.archivada_en is null
     order by o.creada_en desc;
  `;
  return filas.map((f) => ({
    id: f.id,
    nombre: f.nombre,
    tipo: f.tipo,
    direccion: f.direccion,
    ciudad: f.ciudad,
    pais: f.pais,
    monedaPrincipal: f.moneda_principal,
    monedaSecundaria: f.moneda_secundaria,
    esAdmin: f.es_admin,
    saldos: f.saldos,
    tareasPendientes: f.tareas_pendientes,
    tareasHechas: f.tareas_hechas,
    materialesPendientes: f.materiales_pendientes,
    materialesComprados: f.materiales_comprados,
  }));
}

/** Cuántas obras administra de verdad, sin contar las suspendidas ni las archivadas. */
export async function cuantasAdministra(usuarioId: string): Promise<number> {
  const filas = await sql()`
    select obras_administradas(${usuarioId}::uuid) as cuantas;
  `;
  return Number(filas[0]?.cuantas ?? 0);
}

export type TipoDeObra = 'refaccion' | 'obra_nueva' | 'edificio';

export interface ObraNueva {
  nombre: string;
  tipo: TipoDeObra;
  direccion: string;
  ciudad: string;
  pais: string;
  monedaPrincipal: string;
  monedaSecundaria: string | null;
  /** Decimal listo para Postgres, de `aDecimalSQL`. Nulo si no cargó presupuesto. */
  presupuestoPrincipal: string | null;
  presupuestoSecundario: string | null;
  creadaPor: string;
}

/*
  Crear una obra son hasta cuatro inserciones que tienen que entrar juntas o no
  entrar: la obra, quien la crea como administrador, y un movimiento de
  presupuesto por cada moneda que haya cargado.

  Si entrara la obra y fallara la membresía, quedaría una obra que nadie puede
  tocar. Por eso va todo en una transacción.

  Los id se generan acá y no en la base: así cada inserción ya sabe a qué se
  engancha, sin tener que leer el resultado de la anterior.

  Un presupuesto es un movimiento por moneda, no uno con dos patas: las dos
  patas son solo para los cambios de moneda, y la base lo rechaza si no.
*/
export async function crearObra(datos: ObraNueva): Promise<string> {
  const obraId = crypto.randomUUID();
  const s = sql();

  const consultas = [
    s`
      insert into obras (id, nombre, tipo, direccion, ciudad, pais,
                         moneda_principal, moneda_secundaria, creada_por)
        values (${obraId}, ${datos.nombre}, ${datos.tipo}::tipo_obra,
                ${datos.direccion}, ${datos.ciudad}, ${datos.pais},
                ${datos.monedaPrincipal}, ${datos.monedaSecundaria},
                ${datos.creadaPor});
    `,
    s`
      insert into obra_miembros (obra_id, usuario_id, rol, slot_tomado_en, invitado_por)
        values (${obraId}, ${datos.creadaPor}, 'admin', now(), ${datos.creadaPor});
    `,
  ];

  const presupuestos: Array<[string, string]> = [];
  if (datos.presupuestoPrincipal) {
    presupuestos.push([datos.monedaPrincipal, datos.presupuestoPrincipal]);
  }
  if (datos.monedaSecundaria && datos.presupuestoSecundario) {
    presupuestos.push([datos.monedaSecundaria, datos.presupuestoSecundario]);
  }

  for (const [moneda, monto] of presupuestos) {
    const movId = crypto.randomUUID();
    consultas.push(
      s`
        insert into movimientos (id, obra_id, tipo, fecha, concepto, creado_por)
          values (${movId}, ${obraId}, 'presupuesto', current_date,
                  'Presupuesto inicial', ${datos.creadaPor});
      `,
      s`
        insert into movimiento_patas (movimiento_id, moneda, monto)
          values (${movId}, ${moneda}, ${monto}::numeric);
      `,
    );
  }

  await s.transaction(consultas);
  return obraId;
}

export interface ObraConDetalle extends ObraEnLista {
  creadaEn: Date;
  /*
    Si la obra la creó quien pregunta. No es lo mismo que administrarla: los
    presupuestos y archivar la obra son del creador, y un administrador
    invitado no los toca.
  */
  esCreador: boolean;
  /** La está mirando soporte y no alguien de la obra. La pantalla avisa. */
  comoSoporte: boolean;
}

/*
  Una obra, si quien pregunta es miembro o es soporte con la obra abierta.

  El `left join` con `obra_miembros` sigue siendo el permiso, igual que cuando
  era un `join` común: sin la condición de abajo, cualquiera que adivine un id
  vería la obra entera, con los montos. Devolver `null` hace que la pantalla
  muestre "no existe", que es lo correcto: a quien no tiene nada que ver no se
  le confirma ni que existe.

  La segunda puerta es `soporte_abrio`, verdadera durante una hora después de
  que soporte escribió por qué entra. Con ella soporte usa las pantallas de
  verdad y las usa como administrador, que es lo que se pidió. El permiso no
  está acá sino en la migración 010, donde está explicado por qué una fila de
  `soporte_acciones` alcanza para abrir esta puerta.
*/
export async function obraPara(
  obraId: string,
  usuarioId: string,
): Promise<ObraConDetalle | null> {
  /*
    El id viene de la barra de direcciones, así que puede ser cualquier cosa.
    Sin esta guarda, /obras/2 le manda un "2" a Postgres, que corta la
    consulta con un error de tipo y la pantalla sale como un 500. Quien
    escribe un id a mano tiene que ver un 404 igual que quien escribe uno que
    no existe: las dos cosas significan lo mismo —ahí no hay nada para esa
    persona— y además un 500 cuenta de qué está hecho el backend.
  */
  if (!esUuid(obraId) || !esUuid(usuarioId)) return null;
  const filas = await sql()`
    select o.id, o.nombre, o.tipo::text, o.direccion, o.ciudad, o.pais,
           o.moneda_principal, o.moneda_secundaria, o.creada_en,
           es_admin_efectivo(o.id, ${usuarioId}::uuid) as es_admin,
           o.creada_por = ${usuarioId}::uuid as es_creador,
           m.usuario_id is null as como_soporte,
           coalesce((
             select json_agg(json_build_object('moneda', s.moneda,
                                               'saldo',  s.saldo::text)
                             order by s.moneda)
               from saldos_obra s where s.obra_id = o.id
           ), '[]'::json) as saldos,
           (select count(*) from tareas t
             where t.obra_id = o.id and t.eliminada_en is null
               and t.hecha_en is null)::int as tareas_pendientes,
           (select count(*) from tareas t
             where t.obra_id = o.id and t.eliminada_en is null
               and t.hecha_en is not null)::int as tareas_hechas,
           (select count(*) from materiales x
             where x.obra_id = o.id and x.eliminado_en is null
               and x.comprado_en is null)::int as materiales_pendientes,
           (select count(*) from materiales x
             where x.obra_id = o.id and x.eliminado_en is null
               and x.comprado_en is not null)::int as materiales_comprados
      from obras o
      left join obra_miembros m on m.obra_id = o.id and m.usuario_id = ${usuarioId}
     where o.id = ${obraId} and o.archivada_en is null
       and (m.usuario_id is not null or soporte_abrio(o.id, ${usuarioId}::uuid));
  `;
  const f = filas[0];
  if (!f) return null;
  return {
    id: f.id,
    nombre: f.nombre,
    tipo: f.tipo,
    direccion: f.direccion,
    ciudad: f.ciudad,
    pais: f.pais,
    monedaPrincipal: f.moneda_principal,
    monedaSecundaria: f.moneda_secundaria,
    esAdmin: f.es_admin,
    saldos: f.saldos,
    tareasPendientes: f.tareas_pendientes,
    tareasHechas: f.tareas_hechas,
    materialesPendientes: f.materiales_pendientes,
    materialesComprados: f.materiales_comprados,
    creadaEn: new Date(f.creada_en),
    esCreador: f.es_creador,
    comoSoporte: f.como_soporte,
  };
}

export interface ObraVistaPorSoporte extends ObraConDetalle {
  archivadaEn: Date | null;
}

/*
  La misma obra, pero sin el `join` que pide ser miembro: la que ve soporte.

  Acá SÍ vienen los saldos. El listado del panel no los trae a propósito, pero
  una obra que se abrió con motivo escrito y registrado se ve entera: a soporte
  se le escribe justamente cuando alguien dice que un número está mal, y una
  pantalla sin los números no sirve para contestarle.

  Esta función no decide nada, y por eso el nombre dice para quién es. El
  permiso es del que llama y vive en `apps/web/lib/soporte.ts`: claim firmado,
  segundo factor de menos de 12 horas y una apertura registrada para esta obra.
  Llamada desde cualquier otro lado no hay nada que frene a nadie.

  Trae también las archivadas, al revés que `obraPara`. El día que alguien
  escriba va a ser porque archivó lo que no quería archivar.
*/
export async function obraParaSoporte(obraId: string): Promise<ObraVistaPorSoporte | null> {
  if (!esUuid(obraId)) return null;
  const filas = await sql()`
    select o.id, o.nombre, o.tipo::text, o.direccion, o.ciudad, o.pais,
           o.moneda_principal, o.moneda_secundaria, o.creada_en, o.archivada_en,
           coalesce((
             select json_agg(json_build_object('moneda', s.moneda,
                                               'saldo',  s.saldo::text)
                             order by s.moneda)
               from saldos_obra s where s.obra_id = o.id
           ), '[]'::json) as saldos,
           (select count(*) from tareas t
             where t.obra_id = o.id and t.eliminada_en is null
               and t.hecha_en is null)::int as tareas_pendientes,
           (select count(*) from tareas t
             where t.obra_id = o.id and t.eliminada_en is null
               and t.hecha_en is not null)::int as tareas_hechas,
           (select count(*) from materiales x
             where x.obra_id = o.id and x.eliminado_en is null
               and x.comprado_en is null)::int as materiales_pendientes,
           (select count(*) from materiales x
             where x.obra_id = o.id and x.eliminado_en is null
               and x.comprado_en is not null)::int as materiales_comprados
      from obras o
     where o.id = ${obraId};
  `;
  const f = filas[0];
  if (!f) return null;
  return {
    id: f.id,
    nombre: f.nombre,
    tipo: f.tipo,
    direccion: f.direccion,
    ciudad: f.ciudad,
    pais: f.pais,
    monedaPrincipal: f.moneda_principal,
    monedaSecundaria: f.moneda_secundaria,
    /*
      Siempre false. Soporte no escribe en la obra de nadie, así que todo lo
      que la interfaz esconde detrás de `esAdmin` queda escondido también acá.
    */
    esAdmin: false,
    /*
      Tampoco es el creador, aunque la obra sea de quien sea: de eso cuelgan los
      presupuestos, que son privados de quien creó la obra. Soporte no los ve.
    */
    esCreador: false,
    saldos: f.saldos,
    tareasPendientes: f.tareas_pendientes,
    tareasHechas: f.tareas_hechas,
    materialesPendientes: f.materiales_pendientes,
    materialesComprados: f.materiales_comprados,
    creadaEn: new Date(f.creada_en),
    comoSoporte: true,
    archivadaEn: f.archivada_en ? new Date(f.archivada_en) : null,
  };
}
export interface PataDeMovimiento {
  moneda: string;
  monto: string;
}

export interface MovimientoEnLista {
  id: string;
  tipo: 'presupuesto' | 'ingreso' | 'egreso' | 'cambio';
  fecha: string;
  concepto: string;
  rubro: string | null;
  cotizacion: string | null;
  anulado: boolean;
  motivoAnulado: string | null;
  cargadoPor: string;
  patas: PataDeMovimiento[];
}

/*
  Los movimientos de una obra, los anulados incluidos.

  Un movimiento anulado se muestra tachado, no se esconde: el libro es un
  registro, y una plata que estuvo y se dio de baja es información. Los saldos
  sí lo ignoran, que es lo que hace la vista `saldos_obra`.
*/
export async function movimientosDe(obraId: string): Promise<MovimientoEnLista[]> {
  const filas = await sql()`
    select m.id, m.tipo::text, m.fecha::text, m.concepto,
           r.nombre as rubro, m.cotizacion::text, m.motivo_anulado,
           m.anulado_en is not null as anulado,
           u.nombre as cargado_por,
           coalesce((
             select json_agg(json_build_object('moneda', p.moneda,
                                               'monto',  p.monto::text)
                             order by p.monto desc)
               from movimiento_patas p where p.movimiento_id = m.id
           ), '[]'::json) as patas
      from movimientos m
      join usuarios u on u.id = m.creado_por
      left join rubros r on r.id = m.rubro_id
     where m.obra_id = ${obraId}
     order by m.fecha desc, m.creado_en desc
     limit 100;
  `;
  return filas.map((f) => ({
    id: f.id,
    tipo: f.tipo,
    fecha: f.fecha,
    concepto: f.concepto,
    rubro: f.rubro,
    cotizacion: f.cotizacion,
    anulado: f.anulado,
    motivoAnulado: f.motivo_anulado,
    cargadoPor: f.cargado_por,
    patas: f.patas,
  }));
}
