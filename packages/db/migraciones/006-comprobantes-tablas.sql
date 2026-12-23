/*
  Lo que la migración 005 no podía hacer en la misma transacción.

  Postgres no deja usar un valor de enum recién agregado dentro de la misma
  transacción que lo agrega. Por eso van partidas: 005 agrega los valores, 006
  los usa.
*/

alter table importaciones add column if not exists imagen_path text;

/*
  Lo que la IA leyó del comprobante, separado de los renglones.

  `total_leido` es el número que la IA dice haber visto en el comprobante.
  Se guarda aparte del monto del movimiento a propósito: si alguien corrige el
  monto en la pantalla de revisión, queda registro de que lo corrigió y de qué
  decía la foto. Cuando no cierran, la diferencia es la pregunta.
*/
alter table importaciones add column if not exists total_leido numeric(16,2);
alter table importaciones add column if not exists moneda_leida char(3) references monedas(codigo);

-- Ahora que existe 'egresos', la restricción tiene que contemplar la foto.
alter table importaciones drop constraint if exists algo_que_interpretar;
alter table importaciones add constraint algo_que_interpretar
  check (texto_crudo is not null or audio_path is not null or imagen_path is not null);

/*
  De qué importación salió un movimiento.

  Así la foto vive UNA sola vez, en la importación, y los movimientos que
  salieron de ella la señalan. Si mañana un comprobante genera dos egresos
  —Max lo pidió al principio y después lo simplificó—, los dos apuntan a la
  misma imagen sin copiarla.

  `on delete set null`: borrar el rastro de una importación no puede borrar
  plata registrada.
*/
alter table movimientos add column if not exists importacion_id uuid
  references importaciones(id) on delete set null;

create index if not exists movimientos_por_importacion
  on movimientos (importacion_id) where importacion_id is not null;
