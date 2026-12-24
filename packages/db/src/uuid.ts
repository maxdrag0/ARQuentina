/*
  El guardia de los ids, en un solo lugar.

  Postgres no compara un uuid con cualquier texto: le pasa algo que no tiene la
  forma y levanta `invalid input syntax for type uuid`. Eso sale de la consulta
  como un error de base de datos, no como un "no existe", y termina en una
  pantalla rota en vez de un 404.

  Toda función que reciba un id de afuera —una dirección, un formulario, el
  bot— lo pasa por acá antes de la consulta. Estaba copiado en tres módulos;
  una cuarta copia era cuestión de tiempo.
*/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const esUuid = (x: string): boolean => UUID.test(x);

/** Los que tienen forma de uuid, sin repetidos. Para listas que llegan de afuera. */
export const soloUuids = (ids: readonly string[]): string[] =>
  Array.from(new Set(ids.filter(esUuid)));
