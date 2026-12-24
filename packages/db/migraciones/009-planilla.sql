-- Importar desde una planilla de Excel.
--
-- Es un origen aparte y no 'texto' a propósito. Los dos terminan en la misma
-- pantalla de confirmación, pero cuestan cosas distintas: 'texto' pasa por un
-- modelo y esa llamada se paga; una planilla se lee mapeando columnas que
-- definimos nosotros, y no cuesta nada.
--
-- Si se mezclaran, el panel de soporte contaría como llamadas a la IA cosas
-- que nunca la tocaron, y el número de "cuánto nos cuesta un usuario por mes"
-- —que es justo el que hace falta para poner el precio— quedaría inflado.
--
-- Y es lo que hace que importar en lote funcione en el plan gratis.

alter type origen_dato add value if not exists 'planilla';

comment on type origen_dato is
  'De dónde salió el dato. planilla: de un Excel, sin pasar por la IA.';
