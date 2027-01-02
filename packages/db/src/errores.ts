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

/*
  Un rubro que no es de esta obra.

  Pasa cuando el id del rubro viene cruzado desde otra obra. No es un error de
  la persona que está cargando: es un id que no tendría que haber llegado, así
  que el mensaje no la culpa ni le pide que arregle nada.
*/
export class RubroAjeno extends Error {
  constructor() {
    super('Ese rubro no es de esta obra. Elegí uno de la lista.');
    this.name = 'RubroAjeno';
  }
}

/*
  Los presupuestos son de quien creó la obra.

  No alcanza con administrar: un administrador invitado no los crea ni les
  carga adicionales. Por eso es un error aparte de NoEsAdministrador, que diría
  algo falso —la persona sí administra— y mandaría a pedir el permiso
  equivocado.
*/
export class NoAdministraPresupuestos extends Error {
  constructor(readonly que = 'hacer esto') {
    super(`Los presupuestos son de quien creó la obra. Solo esa persona puede ${que}.`);
    this.name = 'NoAdministraPresupuestos';
  }
}
