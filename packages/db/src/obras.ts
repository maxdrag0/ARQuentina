/*
  Las obras que una persona puede ver.

  Un invitado ve la obra entera igual que un administrador: eso se decidió al
  principio y es la promesa del producto. Lo que cambia es qué puede hacer, no
  qué puede ver, y eso lo resuelve `permisos.ts` en core.
*/

import { sql } from './cliente';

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
               and t.hecha_en is not null)::int as tareas_hechas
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
  }));
}
