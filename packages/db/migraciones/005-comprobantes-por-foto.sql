/*
  Cargar un egreso sacándole una foto a la factura.

  Max lo pidió así, y la forma importa: UN egreso por comprobante, con el
  total final que se pagó, y el detalle de los renglones guardado al lado.

  Eso no es solo más simple de usar. Disuelve un problema que la otra forma
  —un egreso por renglón— traía atado: en una factura A los renglones van en
  neto y el total lleva IVA, así que la suma de los renglones es 21% menor que
  lo que salió del bolsillo. Cargando renglones, el libro quedaba corto en cada
  compra, para siempre, sin que nada avisara.

  Tomando el total del comprobante no hay nada que prorratear, ni centavos que
  repartir, ni suma que pueda no cerrar. El número que se pagó es el número que
  se guarda.
*/

-- Una foto es una forma de cargar, como el texto y el audio.
alter type origen_dato add value if not exists 'foto';

-- Y un comprobante es algo que interpretar, como una lista de tareas.
alter type clase_importacion add value if not exists 'egresos';
