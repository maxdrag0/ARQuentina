/*
  Que la tabla `importaciones` pueda contar también las fotos.

  El límite de interpretaciones por mes estaba escrito en `packages/core`
  —tres en el plan gratis, doscientas en el pago— y no lo controlaba nadie:
  cualquier administrador de obra podía pedirle a Gemini que interpretara
  listas todo el día, con la clave y la facturación de ARQuentina. Lo que
  faltaba era dónde llevar la cuenta, y la tabla ya existía sin que nadie le
  escribiera.

  `algo_que_interpretar` pedía texto o audio. Una foto de factura no es
  ninguno de los dos: lo que se interpreta es la imagen, que no se guarda
  acá. Por eso ahora el origen 'foto' también vale como "había algo".
*/

alter table importaciones
  drop constraint algo_que_interpretar;

alter table importaciones
  add constraint algo_que_interpretar
  check (texto_crudo is not null or audio_path is not null or origen = 'foto');

/*
  Para contar el mes de una persona sin recorrer la tabla entera. Va por
  `creada_por` y no por obra: el cupo es de la cuenta, porque el plan es de la
  cuenta. Si fuera por obra, crear obras sería la forma de multiplicarlo.
*/
create index if not exists importaciones_por_persona_y_mes
    on importaciones (creada_por, creada_en desc);

comment on table importaciones is
  'Cada pedido de interpretación a la IA, haya confirmado la persona o no. '
  'Es el registro de lo que costó plata y también el contador del cupo del plan.';
