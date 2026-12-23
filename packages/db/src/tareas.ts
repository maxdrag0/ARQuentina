import type { OrigenDato } from '@arquentina/core';
import { sql } from './cliente';
import { NoEsAdministrador, RubroAjeno } from './errores';

/*
  Que el id tenga forma de uuid se revisa acá, antes de la consulta.

  La columna es `uuid`, así que Postgres castea el parámetro y revienta con
  22P02 antes de llegar al `where`: un id inventado pero bien formado devolvía
  false limpio, y uno mal formado tiraba excepción. Las acciones de servidor
  solo miran el booleano, así que eso era un 500 en vez de "no pudimos cambiar
  esa tarea" — y una acción de servidor es una dirección a la que cualquiera
  puede escribir, no solo nuestra propia pantalla.
*/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const esUuid = (x: string) => UUID.test(x);

/*
  Que el rubro sea de esta obra, o uno de los base.

  La base solo exige que el rubro exista: `rubro_id uuid references rubros(id)`
  no dice de qué obra. Eso dejaba pasar el rubro propio de una obra ajena, y la
  obra terminaba mostrando en pantalla el nombre de un rubro que su gente no
  tenía que ver nunca. El rubro llega del formulario, así que basta con mandar
  otro id para cruzarlos.

  Se revisa acá para poder decirlo con palabras, y un disparador en la base lo
  revisa otra vez para que no dependa de que esta función esté bien escrita.
*/
async function revisarRubros(obraId: string, ids: ReadonlyArray<string | null>) {
  const propios = [...new Set(ids.filter((x): x is string => x !== null))];
  if (propios.length === 0) return;

  if (propios.some((x) => !esUuid(x))) throw new RubroAjeno();

  const validos = await sql()`
    select id from rubros
     where id = any(${propios}::uuid[])
       and (obra_id is null or obra_id = ${obraId});
  `;
  if (validos.length !== propios.length) throw new RubroAjeno();
}


export interface Tarea {
  id: string;
  descripcion: string;
  rubro: string | null;
  rubroId: string | null;
  hecha: boolean;
  hechaPor: string | null;
  hechaEn: Date | null;
  orden: number;
}

/*
  Las tareas de una obra, sin las eliminadas.

  Vuelven en un solo viaje, hechas y pendientes juntas, y la pantalla las
  separa. Dos consultas serían dos viajes a la base para pintar una pantalla.

  El orden: primero por rubro, para que el plomero vea lo suyo junto, y dentro
  del rubro por el orden que se les dio al cargarlas.
*/
export async function tareasDe(obraId: string): Promise<Tarea[]> {
  const filas = await sql()`
    select t.id, t.descripcion, t.rubro_id, r.nombre as rubro, t.orden,
           t.hecha_en, u.nombre as hecha_por
      from tareas t
      left join rubros r on r.id = t.rubro_id
      left join usuarios u on u.id = t.hecha_por
     where t.obra_id = ${obraId} and t.eliminada_en is null
     order by r.orden nulls last, t.orden, t.creada_en;
  `;
  return filas.map((f) => ({
    id: f.id,
    descripcion: f.descripcion,
    rubro: f.rubro,
    rubroId: f.rubro_id,
    hecha: f.hecha_en !== null,
    hechaPor: f.hecha_por,
    hechaEn: f.hecha_en ? new Date(f.hecha_en) : null,
    orden: f.orden,
  }));
}

/*
  Agregar tareas. Varias de una, porque así llegan de la importación por IA y
  de a una es un viaje por tarea.

  El `where es_admin_efectivo(...)` va adentro del insert y no al lado: es el
  que de verdad manda. Si quien pide perdió el rol entre el chequeo y la
  escritura, no entra ninguna fila.
*/
export async function agregarTareas(
  obraId: string,
  usuarioId: string,
  tareas: ReadonlyArray<{ descripcion: string; rubroId: string | null }>,
  origen: OrigenDato = 'manual',
): Promise<number> {
  if (tareas.length === 0) return 0;

  await revisarRubros(obraId, tareas.map((t) => t.rubroId));

  const desde = await proximoOrden('tareas', obraId);

  const filas = await sql()`
    insert into tareas (obra_id, descripcion, rubro_id, orden, origen, creada_por)
      select ${obraId}, t.descripcion, t.rubro_id::uuid,
             ${desde} + (t.i::int), ${origen}::origen_dato, ${usuarioId}
        from jsonb_to_recordset(${JSON.stringify(
          tareas.map((t, i) => ({ descripcion: t.descripcion, rubro_id: t.rubroId, i })),
        )}::jsonb) as t(descripcion text, rubro_id text, i int)
       where es_admin_efectivo(${obraId}::uuid, ${usuarioId}::uuid)
    returning id;
  `;
  if (filas.length === 0) throw new NoEsAdministrador('agregar tareas');
  return filas.length;
}

/*
  Dar una tarea por hecha, o volverla a abrir. Decisión de Max: solo un
  administrador la cierra.

  Queda quién y cuándo, y por eso no es un booleano: "hecha" sin saber quién
  la dio por hecha no sirve para nada cuando alguien discute.
*/
export async function marcarTarea(
  tareaId: string,
  obraId: string,
  usuarioId: string,
  hecha: boolean,
): Promise<boolean> {
  if (!esUuid(tareaId) || !esUuid(obraId)) return false;

  const filas = await sql()`
    update tareas
       set hecha_en = ${hecha ? 'now()' : null}::timestamptz,
           hecha_por = ${hecha ? usuarioId : null}::uuid
     where id = ${tareaId}
       and obra_id = ${obraId}
       and eliminada_en is null
       and es_admin_efectivo(${obraId}::uuid, ${usuarioId}::uuid)
    returning id;
  `;
  return filas.length > 0;
}

/* Eliminar no borra: deja la fila con fecha, por si alguien pregunta. */
export async function eliminarTarea(
  tareaId: string,
  obraId: string,
  usuarioId: string,
): Promise<boolean> {
  if (!esUuid(tareaId) || !esUuid(obraId)) return false;

  const filas = await sql()`
    update tareas set eliminada_en = now()
     where id = ${tareaId} and obra_id = ${obraId} and eliminada_en is null
       and es_admin_efectivo(${obraId}::uuid, ${usuarioId}::uuid)
    returning id;
  `;
  return filas.length > 0;
}

// ─────────────────────────────────────────────────────────── materiales

export interface Material {
  id: string;
  descripcion: string;
  rubro: string | null;
  rubroId: string | null;
  cantidad: string | null;
  unidad: string | null;
  comprado: boolean;
  orden: number;
}

export async function materialesDe(obraId: string): Promise<Material[]> {
  const filas = await sql()`
    select m.id, m.descripcion, m.rubro_id, r.nombre as rubro,
           m.cantidad::text, m.unidad, m.orden, m.comprado_en
      from materiales m
      left join rubros r on r.id = m.rubro_id
     where m.obra_id = ${obraId} and m.eliminado_en is null
     order by r.orden nulls last, m.orden, m.creado_en;
  `;
  return filas.map((f) => ({
    id: f.id,
    descripcion: f.descripcion,
    rubro: f.rubro,
    rubroId: f.rubro_id,
    cantidad: f.cantidad,
    unidad: f.unidad,
    comprado: f.comprado_en !== null,
    orden: f.orden,
  }));
}

export async function agregarMateriales(
  obraId: string,
  usuarioId: string,
  materiales: ReadonlyArray<{
    descripcion: string;
    rubroId: string | null;
    /** Decimal con hasta tres lugares, o null. La unidad decide cuántos. */
    cantidad: string | null;
    unidad: string | null;
  }>,
  origen: OrigenDato = 'manual',
): Promise<number> {
  if (materiales.length === 0) return 0;

  await revisarRubros(obraId, materiales.map((m) => m.rubroId));

  const desde = await proximoOrden('materiales', obraId);

  const filas = await sql()`
    insert into materiales (obra_id, descripcion, rubro_id, cantidad, unidad,
                            orden, origen, creado_por)
      select ${obraId}, m.descripcion, m.rubro_id::uuid, m.cantidad::numeric,
             m.unidad, ${desde} + (m.i::int), ${origen}::origen_dato, ${usuarioId}
        from jsonb_to_recordset(${JSON.stringify(
          materiales.map((m, i) => ({
            descripcion: m.descripcion,
            rubro_id: m.rubroId,
            cantidad: m.cantidad,
            unidad: m.unidad,
            i,
          })),
        )}::jsonb) as m(descripcion text, rubro_id text, cantidad text, unidad text, i int)
       where es_admin_efectivo(${obraId}::uuid, ${usuarioId}::uuid)
    returning id;
  `;
  if (filas.length === 0) throw new NoEsAdministrador('agregar materiales');
  return filas.length;
}

export async function marcarMaterial(
  materialId: string,
  obraId: string,
  usuarioId: string,
  comprado: boolean,
): Promise<boolean> {
  if (!esUuid(materialId) || !esUuid(obraId)) return false;

  const filas = await sql()`
    update materiales
       set comprado_en = ${comprado ? 'now()' : null}::timestamptz
     where id = ${materialId} and obra_id = ${obraId} and eliminado_en is null
       and es_admin_efectivo(${obraId}::uuid, ${usuarioId}::uuid)
    returning id;
  `;
  return filas.length > 0;
}

export async function eliminarMaterial(
  materialId: string,
  obraId: string,
  usuarioId: string,
): Promise<boolean> {
  if (!esUuid(materialId) || !esUuid(obraId)) return false;

  const filas = await sql()`
    update materiales set eliminado_en = now()
     where id = ${materialId} and obra_id = ${obraId} and eliminado_en is null
       and es_admin_efectivo(${obraId}::uuid, ${usuarioId}::uuid)
    returning id;
  `;
  return filas.length > 0;
}

/*
  Dónde sigue la numeración. Se lee antes de insertar para que lo que se carga
  junto quede junto y en el orden en que lo escribieron.
*/
async function proximoOrden(tabla: 'tareas' | 'materiales', obraId: string): Promise<number> {
  const filas =
    tabla === 'tareas'
      ? await sql()`select coalesce(max(orden), 0) + 1 as n from tareas where obra_id = ${obraId}`
      : await sql()`select coalesce(max(orden), 0) + 1 as n from materiales where obra_id = ${obraId}`;
  return Number(filas[0]?.n ?? 1);
}
