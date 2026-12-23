-- El rubro tiene que ser de esta obra, o uno de los base.
--
-- `rubro_id uuid references rubros(id)` solo exige que el rubro EXISTA. No
-- dice de qué obra, y eso dejaba pasar el rubro propio de una obra ajena: la
-- obra terminaba mostrando en pantalla el nombre de un rubro que su gente no
-- tenía que ver nunca. El rubro llega de un formulario, así que alcanzaba con
-- mandar otro id.
--
-- Una restricción `check` no sirve: no puede mirar otra tabla. Va un
-- disparador, que es lo único que en Postgres puede revisar esto.
--
-- La capa de datos ya lo revisa y da un mensaje con palabras. Esto está abajo
-- de todo para que la obra siga protegida aunque esa función tenga un error,
-- aunque alguien escriba por otro camino, o aunque mañana haya una API que se
-- olvide del chequeo.

begin;

create or replace function rubro_es_de_la_obra() returns trigger as $$
begin
  if new.rubro_id is null then
    return new;
  end if;

  if not exists (
    select 1 from rubros
     where id = new.rubro_id
       -- obra_id null quiere decir que es uno de los base, que ven todas.
       and (obra_id is null or obra_id = new.obra_id)
  ) then
    raise exception 'El rubro % no pertenece a la obra %', new.rubro_id, new.obra_id
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$ language plpgsql;

-- Las tres tablas que guardan un rubro. Se dispara al insertar y al cambiar el
-- rubro, no en cada actualización: marcar una tarea como hecha no necesita
-- volver a revisar algo que ya se revisó al cargarla.
create trigger movimientos_rubro_propio
  before insert or update of rubro_id on movimientos
  for each row execute function rubro_es_de_la_obra();

create trigger tareas_rubro_propio
  before insert or update of rubro_id on tareas
  for each row execute function rubro_es_de_la_obra();

create trigger materiales_rubro_propio
  before insert or update of rubro_id on materiales
  for each row execute function rubro_es_de_la_obra();

commit;
