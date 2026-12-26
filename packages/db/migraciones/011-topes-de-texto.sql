/*
  Topes de largo para lo que escribe la gente.

  La pantalla de agregar una tarea ya cortaba en 500 caracteres, pero la
  importación no: `confirmar` es una acción de servidor y recibe la lista
  armada por el navegador, así que el tope de la pantalla no la toca. Con
  `descripcion` como `text` sin límite, un administrador de obra podía meter
  5.000 renglones de cualquier largo en la base compartida de una sola
  llamada.

  Va como restricción y no como chequeo en el código porque es el único lugar
  por el que pasan todos los caminos: la pantalla, la importación, el bot y
  lo que venga después.

  500 es el tope de la pantalla de tareas, y es largo: una tarea de obra no
  pasa de un renglón. El motivo de soporte y los nombres van más cortos
  todavía.
*/

alter table tareas
  add constraint tareas_descripcion_corta
  check (length(descripcion) <= 500);

alter table materiales
  add constraint materiales_descripcion_corta
  check (length(descripcion) <= 500);

/* El motivo de una anulación y el de soporte: un párrafo, no un libro. */
alter table movimientos
  add constraint movimientos_motivo_anulado_corto
  check (motivo_anulado is null or length(motivo_anulado) <= 500);

alter table soporte_acciones
  add constraint soporte_acciones_motivo_corto
  check (length(motivo) <= 500);

/*
  Lo demás que escribe la gente.

  Ninguna de estas tenía tope, ni en la pantalla ni acá. Son todas direcciones
  de servidor que reciben texto del navegador, así que el largo lo elegía
  quien mandaba el pedido. Los números son generosos a propósito: una
  dirección de obra larga entra en 200, un nombre de obra en 120, y 254 es el
  máximo que puede medir un mail según la norma.
*/

alter table obras
  add constraint obras_nombre_corto     check (length(nombre) <= 120),
  add constraint obras_direccion_corta  check (length(direccion) <= 200),
  add constraint obras_ciudad_corta     check (length(ciudad) <= 80);

alter table movimientos
  add constraint movimientos_concepto_corto
    check (length(concepto) <= 300),
  add constraint movimientos_comprobante_corto
    check (comprobante is null or length(comprobante) <= 60);

alter table invitaciones
  add constraint invitaciones_email_corto
    check (email is null or length(email) <= 254);

alter table rubros
  add constraint rubros_nombre_corto check (length(nombre) <= 80);
