/*
  Los errores que la capa de datos levanta y la pantalla sabe leer.

  Vive acá y no en cada archivo porque es uno solo: quien lo atrapa quiere
  saber "no tenías permiso", no en qué tabla pasó. Dos clases con el mismo
  nombre en dos archivos se ven iguales hasta que `instanceof` dice que no.
*/

export class NoEsAdministrador extends Error {
  constructor(readonly que = 'hacer esto') {
    super(`Solo los administradores de la obra pueden ${que}.`);
    this.name = 'NoEsAdministrador';
  }
}
