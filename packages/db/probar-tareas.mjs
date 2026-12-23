/*
  Primera corrida de verdad de la capa de datos de tareas y materiales.

  Las once funciones que escriben acá compilan desde hace rato y nunca se
  ejecutaron. Mientras no corran contra un Postgres, "anda" es una suposición:
  el SQL vive en plantillas que TypeScript no mira, y los permisos viven en un
  `where` que solo la base sabe evaluar.

  Lo que más importa es el cruce entre obras: que un id de otra obra pasado con
  el obraId propio no toque nada. Por eso se arman dos obras con dueños
  distintos y se cruzan los ids en las dos direcciones, no en una.

  Se lee la base con `pg` directo y no con la misma capa que se está probando:
  si `tareasDe` estuviera rota, una prueba que la use para verificar sus
  propias escrituras no se daría cuenta.

  Todo lo que se crea se borra al final, pase lo que pase. La base tiene datos
  reales del dueño: se borra por id, nunca por patrón ni por fecha.
*/

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const aca = dirname(fileURLToPath(import.meta.url));

/* Igual que verificar.mjs: la cadena se carga, nunca se imprime. */
function cadenaDeConexion() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const candidatos = [
    join(aca, '..', '..', 'apps', 'web', '.env.local'),
    join(aca, '.env.local'),
  ];
  for (const ruta of candidatos) {
    try {
      const env = readFileSync(ruta, 'utf8');
      const linea = env.split('\n').find((l) => l.trim().startsWith('DATABASE_URL='));
      if (linea) return linea.slice(linea.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '');
    } catch {
      /* se prueba el siguiente */
    }
  }
  console.error('Falta la cadena de conexión. Ver apps/web/.env.local');
  process.exit(1);
}

/*
  El driver de Neon la lee del entorno la primera vez que se lo usa, así que
  tiene que estar puesta antes de que se cargue la capa de datos.
*/
process.env.DATABASE_URL = cadenaDeConexion();

const T = await import('./src/tareas.ts');
const { NoEsAdministrador } = await import('./src/errores.ts');

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();

// ───────────────────────────────────────────────────── el tablero

let pasaron = 0;
const fallaron = [];

async function prueba(nombre, fn) {
  let r;
  try {
    r = await fn();
  } catch (e) {
    r = `reventó: ${e.name}: ${e.message}`;
  }
  if (r === true || r === undefined) {
    pasaron++;
    console.log(`  ✓  ${nombre}`);
  } else {
    fallaron.push(`${nombre}\n       ${r}`);
    console.log(`  ✗  ${nombre}`);
  }
}

function igual(dio, esperado) {
  const a = JSON.stringify(dio);
  const b = JSON.stringify(esperado);
  return a === b ? true : `esperaba ${b}\n       dio      ${a}`;
}

/* Sin permiso para escribir: la capa levanta NoEsAdministrador. */
async function esperaNoEsAdmin(fn) {
  try {
    const dio = await fn();
    return `no levantó nada: devolvió ${JSON.stringify(dio)}`;
  } catch (e) {
    if (e instanceof NoEsAdministrador) return true;
    return `levantó ${e.name} en vez de NoEsAdministrador: ${e.message}`;
  }
}

/* Sin permiso para tocar una fila: false limpio, sin excepción. */
async function esperaFalse(fn) {
  try {
    const dio = await fn();
    return dio === false ? true : `devolvió ${JSON.stringify(dio)} en vez de false`;
  } catch (e) {
    return `levantó ${e.name} en vez de devolver false: ${e.message}`;
  }
}

const filas = async (texto, params = []) => (await db.query(texto, params)).rows;
const unaFila = async (texto, params = []) => (await filas(texto, params))[0] ?? null;

// ───────────────────────────────────────────── los datos de prueba

const ANA = 'aaaa0000-0000-4000-8000-000000000001'; // admin de la obra A
const BETO = 'aaaa0000-0000-4000-8000-000000000002'; // admin de la obra B
const PLOMERO = 'aaaa0000-0000-4000-8000-000000000003'; // miembro de la A, no admin
const AJENO = 'aaaa0000-0000-4000-8000-000000000004'; // no es de ninguna obra
const OBRA_A = 'bbbb0000-0000-4000-8000-000000000001';
const OBRA_B = 'bbbb0000-0000-4000-8000-000000000002';
const INVENTADO = 'cccc0000-0000-4000-8000-00000000dead';

const LOS_MIOS = { usuarios: [ANA, BETO, PLOMERO, AJENO], obras: [OBRA_A, OBRA_B] };

/* Primero las obras: usuarios cuelga de ellas por creada_por, sin cascade. */
async function limpiar() {
  await db.query('delete from obras where id = any($1::uuid[])', [LOS_MIOS.obras]);
  await db.query('delete from usuarios where id = any($1::uuid[])', [LOS_MIOS.usuarios]);
}

async function sembrar() {
  await db.query(
    `insert into usuarios (id, clerk_id, nombre, email, telefono, plan, plan_hasta) values
       ($1, 'ck_prueba_tareas_ana',     'Ana Admin (prueba)',   'ana.prueba@arquentina.test',     '+5493410000001', 'pago', now() + interval '30 days'),
       ($2, 'ck_prueba_tareas_beto',    'Beto Admin (prueba)',  'beto.prueba@arquentina.test',    '+5493410000002', 'pago', now() + interval '30 days'),
       ($3, 'ck_prueba_tareas_plomero', 'Pepe Plomero (prueba)','pepe.prueba@arquentina.test',    '+5493410000003', 'pago', now() + interval '30 days'),
       ($4, 'ck_prueba_tareas_ajeno',   'Juan Ajeno (prueba)',  'juan.prueba@arquentina.test',    '+5493410000004', 'pago', now() + interval '30 days')`,
    [ANA, BETO, PLOMERO, AJENO],
  );
  await db.query(
    `insert into obras (id, nombre, tipo, direccion, ciudad, pais,
                        moneda_principal, moneda_secundaria, creada_por) values
       ($1, 'PRUEBA A (borrar)', 'refaccion', 'Prueba 1', 'Rosario', 'AR', 'ARS', 'USD', $3),
       ($2, 'PRUEBA B (borrar)', 'obra_nueva','Prueba 2', 'Rosario', 'AR', 'ARS', 'USD', $4)`,
    [OBRA_A, OBRA_B, ANA, BETO],
  );
  await db.query(
    `insert into obra_miembros (obra_id, usuario_id, rol) values
       ($1, $3, 'admin'), ($1, $5, 'miembro'), ($2, $4, 'admin')`,
    [OBRA_A, OBRA_B, ANA, BETO, PLOMERO],
  );
}

/* Los diecisiete base los ve cualquier obra; se buscan por nombre. */
async function rubrosBase() {
  const r = await filas(
    `select nombre, id, orden from rubros
      where obra_id is null and nombre = any($1::text[])`,
    [['Albañilería', 'Plomería', 'Electricidad']],
  );
  const por = Object.fromEntries(r.map((f) => [f.nombre, f.id]));
  return {
    albanileria: por['Albañilería'] ?? null,
    plomeria: por['Plomería'] ?? null,
    electricidad: por['Electricidad'] ?? null,
  };
}

// ───────────────────────────────────────────────────────── a correr

try {
  await limpiar(); // por si quedó algo de una corrida que se cortó
  await sembrar();
  const rub = await rubrosBase();

  /*
    Las descripciones se cargan en un orden distinto al de los rubros a
    propósito: si coincidieran, una consulta que ordena mal pasaría igual.
  */
  const CARGA = [
    { descripcion: 'Cablear el tablero', rubroId: rub.electricidad },
    { descripcion: 'Sacar los escombros', rubroId: null },
    { descripcion: 'Revocar el frente', rubroId: rub.albanileria },
    { descripcion: 'Conectar la cocina', rubroId: rub.plomeria },
    { descripcion: 'Colocar el portero', rubroId: rub.electricidad },
  ];

  console.log('\n── Lo normal: tareas ──\n');

  await prueba('agregarTareas devuelve cuántas guardó', async () => {
    const n = await T.agregarTareas(OBRA_A, ANA, CARGA);
    return igual(n, 5);
  });

  await prueba('quedaron las cinco, en orden y cada una con su rubro', async () => {
    const r = await filas(
      `select descripcion, rubro_id, orden, origen, creada_por
         from tareas where obra_id = $1 order by orden`,
      [OBRA_A],
    );
    return igual(
      r.map((f) => [f.descripcion, f.rubro_id, f.orden, f.origen, f.creada_por]),
      CARGA.map((t, i) => [t.descripcion, t.rubroId, i + 1, 'manual', ANA]),
    );
  });

  await prueba('tareasDe ordena por rubro y después por orden', async () => {
    const t = await T.tareasDe(OBRA_A);
    return igual(
      t.map((x) => [x.descripcion, x.rubro]),
      [
        ['Revocar el frente', 'Albañilería'],
        ['Conectar la cocina', 'Plomería'],
        ['Cablear el tablero', 'Electricidad'],
        ['Colocar el portero', 'Electricidad'],
        ['Sacar los escombros', null],
      ],
    );
  });

  const tareaA = (await T.tareasDe(OBRA_A)).find((t) => t.descripcion === 'Revocar el frente');

  await prueba('marcarTarea true devuelve true', async () =>
    igual(await T.marcarTarea(tareaA.id, OBRA_A, ANA, true), true),
  );

  await prueba('la tarea quedó hecha, con quién y cuándo', async () => {
    const f = await unaFila(
      `select hecha_en is not null as tiene_fecha, hecha_por,
              abs(extract(epoch from (now() - hecha_en))) < 120 as fecha_fresca
         from tareas where id = $1`,
      [tareaA.id],
    );
    return igual([f.tiene_fecha, f.hecha_por, f.fecha_fresca], [true, ANA, true]);
  });

  await prueba('tareasDe muestra hecha, hechaPor y hechaEn', async () => {
    const t = (await T.tareasDe(OBRA_A)).find((x) => x.id === tareaA.id);
    return igual(
      [t.hecha, t.hechaPor, t.hechaEn instanceof Date, Number.isNaN(t.hechaEn?.getTime())],
      [true, 'Ana Admin (prueba)', true, false],
    );
  });

  await prueba('marcarTarea false la devuelve a pendiente y limpia quién', async () => {
    const dio = await T.marcarTarea(tareaA.id, OBRA_A, ANA, false);
    const f = await unaFila('select hecha_en, hecha_por from tareas where id = $1', [tareaA.id]);
    const t = (await T.tareasDe(OBRA_A)).find((x) => x.id === tareaA.id);
    return igual(
      [dio, f.hecha_en, f.hecha_por, t.hecha, t.hechaPor, t.hechaEn],
      [true, null, null, false, null, null],
    );
  });

  await prueba('eliminarTarea la saca de tareasDe pero deja la fila con fecha', async () => {
    const dio = await T.eliminarTarea(tareaA.id, OBRA_A, ANA);
    const visible = (await T.tareasDe(OBRA_A)).some((x) => x.id === tareaA.id);
    const f = await unaFila(
      `select descripcion, eliminada_en is not null as marcada
         from tareas where id = $1`,
      [tareaA.id],
    );
    return igual(
      [dio, visible, f?.descripcion ?? '(la fila se fue)', f?.marcada],
      [true, false, 'Revocar el frente', true],
    );
  });

  await prueba('una tarea ya eliminada no se vuelve a marcar', async () =>
    igual(await T.marcarTarea(tareaA.id, OBRA_A, ANA, true), false),
  );

  console.log('\n── Lo normal: materiales ──\n');

  const MATS = [
    { descripcion: 'Cemento', rubroId: rub.albanileria, cantidad: '12', unidad: 'bolsa' },
    { descripcion: 'Caño de 110', rubroId: rub.plomeria, cantidad: '6', unidad: 'cano' },
    { descripcion: 'Arena', rubroId: null, cantidad: null, unidad: null },
  ];

  await prueba('agregarMateriales devuelve cuántos guardó', async () =>
    igual(await T.agregarMateriales(OBRA_A, ANA, MATS), 3),
  );

  await prueba('quedaron los tres, en orden y con su rubro', async () => {
    const r = await filas(
      `select descripcion, rubro_id, cantidad::text, unidad, orden
         from materiales where obra_id = $1 order by orden`,
      [OBRA_A],
    );
    return igual(
      r.map((f) => [f.descripcion, f.rubro_id, f.cantidad, f.unidad, f.orden]),
      [
        ['Cemento', rub.albanileria, '12.000', 'bolsa', 1],
        ['Caño de 110', rub.plomeria, '6.000', 'cano', 2],
        ['Arena', null, null, null, 3],
      ],
    );
  });

  await prueba('materialesDe ordena por rubro y devuelve la cantidad', async () => {
    const m = await T.materialesDe(OBRA_A);
    return igual(
      m.map((x) => [x.descripcion, x.rubro, x.cantidad, x.unidad, x.comprado]),
      [
        ['Cemento', 'Albañilería', '12.000', 'bolsa', false],
        ['Caño de 110', 'Plomería', '6.000', 'cano', false],
        ['Arena', null, null, null, false],
      ],
    );
  });

  const matA = (await T.materialesDe(OBRA_A)).find((m) => m.descripcion === 'Cemento');

  await prueba('marcarMaterial true lo deja comprado', async () => {
    const dio = await T.marcarMaterial(matA.id, OBRA_A, ANA, true);
    const f = await unaFila(
      `select comprado_en is not null as tiene_fecha,
              abs(extract(epoch from (now() - comprado_en))) < 120 as fresca
         from materiales where id = $1`,
      [matA.id],
    );
    const m = (await T.materialesDe(OBRA_A)).find((x) => x.id === matA.id);
    return igual([dio, f.tiene_fecha, f.fresca, m.comprado], [true, true, true, true]);
  });

  await prueba('marcarMaterial false lo devuelve a pendiente', async () => {
    const dio = await T.marcarMaterial(matA.id, OBRA_A, ANA, false);
    const f = await unaFila('select comprado_en from materiales where id = $1', [matA.id]);
    const m = (await T.materialesDe(OBRA_A)).find((x) => x.id === matA.id);
    return igual([dio, f.comprado_en, m.comprado], [true, null, false]);
  });

  await prueba('eliminarMaterial lo saca de la lista y deja la fila', async () => {
    const dio = await T.eliminarMaterial(matA.id, OBRA_A, ANA);
    const visible = (await T.materialesDe(OBRA_A)).some((x) => x.id === matA.id);
    const f = await unaFila(
      `select descripcion, eliminado_en is not null as marcada
         from materiales where id = $1`,
      [matA.id],
    );
    return igual(
      [dio, visible, f?.descripcion ?? '(la fila se fue)', f?.marcada],
      [true, false, 'Cemento', true],
    );
  });

  console.log('\n── Las cantidades ──\n');

  /*
    La cantidad entra y sale como texto a propósito: pasarla por un number de
    JavaScript es justamente lo que hace que 2,750 vuelva como otra cosa.
  */
  const cantidad = async (valor, unidad) => {
    await T.agregarMateriales(OBRA_A, ANA, [
      { descripcion: `Medida ${valor} ${unidad}`, rubroId: null, cantidad: valor, unidad },
    ]);
    const m = (await T.materialesDe(OBRA_A)).find(
      (x) => x.descripcion === `Medida ${valor} ${unidad}`,
    );
    return m?.cantidad ?? '(no apareció)';
  };

  await prueba('2,750 tn vuelve exacto', async () => igual(await cantidad('2.750', 'tn'), '2.750'));
  await prueba('0,001 tn vuelve exacto', async () => igual(await cantidad('0.001', 'tn'), '0.001'));
  await prueba('999999999,999 tn (el tope de numeric(12,3)) vuelve exacto', async () =>
    igual(await cantidad('999999999.999', 'tn'), '999999999.999'),
  );

  await prueba('una cantidad que no entra en la columna se rechaza', async () => {
    try {
      await T.agregarMateriales(OBRA_A, ANA, [
        { descripcion: 'No entra', rubroId: null, cantidad: '1000000000', unidad: 'tn' },
      ]);
      return 'la base lo aceptó, y no debería';
    } catch {
      return true;
    }
  });

  await prueba('1,5 bolsas se rechaza (la unidad manda)', async () => {
    try {
      await T.agregarMateriales(OBRA_A, ANA, [
        { descripcion: 'Media bolsa', rubroId: null, cantidad: '1.5', unidad: 'bolsa' },
      ]);
      return 'la base lo aceptó, y no debería';
    } catch {
      return true;
    }
  });

  console.log('\n── Los permisos: un miembro que no es admin ──\n');

  const tareaViva = (await T.tareasDe(OBRA_A)).find((t) => t.descripcion === 'Cablear el tablero');
  const matVivo = (await T.materialesDe(OBRA_A)).find((m) => m.descripcion === 'Caño de 110');

  await prueba('miembro: agregarTareas levanta NoEsAdministrador', () =>
    esperaNoEsAdmin(() =>
      T.agregarTareas(OBRA_A, PLOMERO, [{ descripcion: 'La mía', rubroId: null }]),
    ),
  );
  await prueba('miembro: agregarMateriales levanta NoEsAdministrador', () =>
    esperaNoEsAdmin(() =>
      T.agregarMateriales(OBRA_A, PLOMERO, [
        { descripcion: 'Lo mío', rubroId: null, cantidad: null, unidad: null },
      ]),
    ),
  );
  await prueba('miembro: marcarTarea devuelve false', () =>
    esperaFalse(() => T.marcarTarea(tareaViva.id, OBRA_A, PLOMERO, true)),
  );
  await prueba('miembro: eliminarTarea devuelve false', () =>
    esperaFalse(() => T.eliminarTarea(tareaViva.id, OBRA_A, PLOMERO)),
  );
  await prueba('miembro: marcarMaterial devuelve false', () =>
    esperaFalse(() => T.marcarMaterial(matVivo.id, OBRA_A, PLOMERO, true)),
  );
  await prueba('miembro: eliminarMaterial devuelve false', () =>
    esperaFalse(() => T.eliminarMaterial(matVivo.id, OBRA_A, PLOMERO)),
  );
  await prueba('miembro: no escribió nada', async () => {
    const t = await unaFila(
      'select hecha_en, eliminada_en from tareas where id = $1', [tareaViva.id],
    );
    const m = await unaFila(
      'select comprado_en, eliminado_en from materiales where id = $1', [matVivo.id],
    );
    const nuevas = await unaFila(
      `select count(*)::int as n from tareas
        where obra_id = $1 and creada_por = $2`, [OBRA_A, PLOMERO],
    );
    return igual(
      [t.hecha_en, t.eliminada_en, m.comprado_en, m.eliminado_en, nuevas.n],
      [null, null, null, null, 0],
    );
  });

  console.log('\n── Los permisos: alguien que no es de la obra ──\n');

  await prueba('ajeno: agregarTareas levanta NoEsAdministrador', () =>
    esperaNoEsAdmin(() => T.agregarTareas(OBRA_A, AJENO, [{ descripcion: 'Hola', rubroId: null }])),
  );
  await prueba('ajeno: agregarMateriales levanta NoEsAdministrador', () =>
    esperaNoEsAdmin(() =>
      T.agregarMateriales(OBRA_A, AJENO, [
        { descripcion: 'Hola', rubroId: null, cantidad: null, unidad: null },
      ]),
    ),
  );
  await prueba('ajeno: marcarTarea devuelve false', () =>
    esperaFalse(() => T.marcarTarea(tareaViva.id, OBRA_A, AJENO, true)),
  );
  await prueba('ajeno: eliminarTarea devuelve false', () =>
    esperaFalse(() => T.eliminarTarea(tareaViva.id, OBRA_A, AJENO)),
  );
  await prueba('ajeno: marcarMaterial devuelve false', () =>
    esperaFalse(() => T.marcarMaterial(matVivo.id, OBRA_A, AJENO, true)),
  );
  await prueba('ajeno: eliminarMaterial devuelve false', () =>
    esperaFalse(() => T.eliminarMaterial(matVivo.id, OBRA_A, AJENO)),
  );
  await prueba('ajeno: tareasDe de una obra que no es suya igual se la muestra entera', async () => {
    /*
      No es un error de esta capa: leer no mira permisos acá a propósito, los
      mira la API. Queda escrito para que se note si algún día deja de mirarlos.
    */
    const t = await T.tareasDe(OBRA_A);
    return t.length > 0 ? true : 'no devolvió nada, y debería devolver la lista';
  });
  await prueba('ajeno: no escribió nada', async () => {
    const t = await unaFila(
      'select hecha_en, eliminada_en from tareas where id = $1', [tareaViva.id],
    );
    const n = await unaFila(
      `select count(*)::int as n from tareas where creada_por = $1`, [AJENO],
    );
    return igual([t.hecha_en, t.eliminada_en, n.n], [null, null, 0]);
  });

  console.log('\n── Los permisos: cruzar ids entre dos obras ──\n');

  await T.agregarTareas(OBRA_B, BETO, [{ descripcion: 'Tarea de Beto', rubroId: null }]);
  await T.agregarMateriales(OBRA_B, BETO, [
    { descripcion: 'Material de Beto', rubroId: null, cantidad: '3', unidad: 'bolsa' },
  ]);
  const tareaB = (await T.tareasDe(OBRA_B))[0];
  const matB = (await T.materialesDe(OBRA_B))[0];

  await prueba('tarea ajena con el obraId propio: marcar devuelve false', () =>
    esperaFalse(() => T.marcarTarea(tareaB.id, OBRA_A, ANA, true)),
  );
  await prueba('tarea ajena con el obraId propio: eliminar devuelve false', () =>
    esperaFalse(() => T.eliminarTarea(tareaB.id, OBRA_A, ANA)),
  );
  await prueba('tarea ajena con el obraId ajeno: marcar devuelve false', () =>
    esperaFalse(() => T.marcarTarea(tareaB.id, OBRA_B, ANA, true)),
  );
  await prueba('tarea ajena con el obraId ajeno: eliminar devuelve false', () =>
    esperaFalse(() => T.eliminarTarea(tareaB.id, OBRA_B, ANA)),
  );
  await prueba('y al revés: Beto no toca una tarea de la obra A', () =>
    esperaFalse(() => T.marcarTarea(tareaViva.id, OBRA_A, BETO, true)),
  );
  await prueba('y al revés: Beto tampoco pasándola como suya', () =>
    esperaFalse(() => T.marcarTarea(tareaViva.id, OBRA_B, BETO, true)),
  );
  await prueba('material ajeno con el obraId propio: marcar devuelve false', () =>
    esperaFalse(() => T.marcarMaterial(matB.id, OBRA_A, ANA, true)),
  );
  await prueba('material ajeno con el obraId propio: eliminar devuelve false', () =>
    esperaFalse(() => T.eliminarMaterial(matB.id, OBRA_A, ANA)),
  );
  await prueba('material ajeno con el obraId ajeno: marcar devuelve false', () =>
    esperaFalse(() => T.marcarMaterial(matB.id, OBRA_B, ANA, true)),
  );
  await prueba('agregarTareas en una obra ajena levanta NoEsAdministrador', () =>
    esperaNoEsAdmin(() => T.agregarTareas(OBRA_B, ANA, [{ descripcion: 'Me cuelo', rubroId: null }])),
  );
  await prueba('la obra B quedó intacta', async () => {
    const t = await unaFila(
      'select hecha_en, hecha_por, eliminada_en from tareas where id = $1', [tareaB.id],
    );
    const m = await unaFila(
      'select comprado_en, eliminado_en from materiales where id = $1', [matB.id],
    );
    const cuantas = await unaFila(
      'select count(*)::int as n from tareas where obra_id = $1', [OBRA_B],
    );
    return igual(
      [t.hecha_en, t.hecha_por, t.eliminada_en, m.comprado_en, m.eliminado_en, cuantas.n],
      [null, null, null, null, null, 1],
    );
  });

  /*
    Los rubros propios de una obra cuelgan de ella, pero tareas.rubro_id no
    pide que el rubro sea de la misma obra. Si entra, la obra A muestra el
    nombre de un rubro que escribió alguien de la obra B.
  */
  await prueba('un rubro de otra obra no se puede usar en la propia', async () => {
    const r = await unaFila(
      `insert into rubros (obra_id, nombre, orden) values ($1, 'Rubro secreto de Beto', 5)
       returning id`,
      [OBRA_B],
    );
    try {
      await T.agregarTareas(OBRA_A, ANA, [
        { descripcion: 'Con rubro prestado', rubroId: r.id },
      ]);
    } catch {
      return true;
    }
    const t = (await T.tareasDe(OBRA_A)).find((x) => x.descripcion === 'Con rubro prestado');
    return t && t.rubro === 'Rubro secreto de Beto'
      ? `entró: la obra A muestra el rubro "${t.rubro}", que es de la obra B`
      : true;
  });

  console.log('\n── Los bordes ──\n');

  await prueba('un id de tarea que no existe devuelve false', () =>
    esperaFalse(() => T.marcarTarea(INVENTADO, OBRA_A, ANA, true)),
  );
  await prueba('un id de tarea que no existe se elimina con false', () =>
    esperaFalse(() => T.eliminarTarea(INVENTADO, OBRA_A, ANA)),
  );
  await prueba('un id de material que no existe devuelve false', () =>
    esperaFalse(() => T.marcarMaterial(INVENTADO, OBRA_A, ANA, true)),
  );
  await prueba('un id de material que no existe se elimina con false', () =>
    esperaFalse(() => T.eliminarMaterial(INVENTADO, OBRA_A, ANA)),
  );

  /* Lo que llega de un request no es un uuid solo porque el tipo lo diga. */
  await prueba('un id que ni siquiera es un uuid devuelve false', () =>
    esperaFalse(() => T.marcarTarea('no-soy-un-uuid', OBRA_A, ANA, true)),
  );

  await prueba('agregarTareas con lista vacía devuelve 0 y no toca la base', async () => {
    const antes = await unaFila('select count(*)::int as n from tareas where obra_id = $1', [OBRA_A]);
    const dio = await T.agregarTareas(OBRA_A, ANA, []);
    const despues = await unaFila('select count(*)::int as n from tareas where obra_id = $1', [OBRA_A]);
    return igual([dio, despues.n], [0, antes.n]);
  });

  await prueba('agregarMateriales con lista vacía devuelve 0 y no toca la base', async () => {
    const antes = await unaFila('select count(*)::int as n from materiales where obra_id = $1', [OBRA_A]);
    const dio = await T.agregarMateriales(OBRA_A, ANA, []);
    const despues = await unaFila('select count(*)::int as n from materiales where obra_id = $1', [OBRA_A]);
    return igual([dio, despues.n], [0, antes.n]);
  });

  const RARO = 'Pintura "satinada" — 3 manos, ñandú & 50% O\'Higgins \\ ✅🏗️';

  await prueba('una descripción con comillas, acentos y emoji vuelve igual', async () => {
    await T.agregarTareas(OBRA_A, ANA, [{ descripcion: RARO, rubroId: null }]);
    const t = (await T.tareasDe(OBRA_A)).find((x) => x.descripcion === RARO);
    const f = await unaFila(
      'select descripcion from tareas where obra_id = $1 and descripcion = $2', [OBRA_A, RARO],
    );
    return igual([t?.descripcion ?? '(no apareció)', f?.descripcion ?? '(no está en la tabla)'],
      [RARO, RARO]);
  });

  await prueba('dos cargas seguidas: el orden sigue creciendo, no se pisan', async () => {
    const max = async () =>
      (await unaFila('select coalesce(max(orden), 0) as m from tareas where obra_id = $1', [OBRA_A])).m;
    const antes = Number(await max());
    await T.agregarTareas(OBRA_A, ANA, [
      { descripcion: 'Primera de la tanda', rubroId: null },
      { descripcion: 'Segunda de la tanda', rubroId: null },
    ]);
    await T.agregarTareas(OBRA_A, ANA, [
      { descripcion: 'Tercera de la tanda', rubroId: null },
      { descripcion: 'Cuarta de la tanda', rubroId: null },
    ]);
    const r = await filas(
      `select descripcion, orden from tareas
        where obra_id = $1 and descripcion like '% de la tanda' order by orden`,
      [OBRA_A],
    );
    return igual(
      r.map((f) => [f.descripcion, f.orden]),
      [
        ['Primera de la tanda', antes + 1],
        ['Segunda de la tanda', antes + 2],
        ['Tercera de la tanda', antes + 3],
        ['Cuarta de la tanda', antes + 4],
      ],
    );
  });

  /* Lo mismo para materiales: cada tabla lleva su propia numeración. */
  await prueba('dos cargas seguidas de materiales tampoco se pisan', async () => {
    const max = async () =>
      (await unaFila('select coalesce(max(orden), 0) as m from materiales where obra_id = $1', [OBRA_A])).m;
    const antes = Number(await max());
    await T.agregarMateriales(OBRA_A, ANA, [
      { descripcion: 'Cal de la tanda', rubroId: null, cantidad: '2', unidad: 'bolsa' },
    ]);
    await T.agregarMateriales(OBRA_A, ANA, [
      { descripcion: 'Ladrillo de la tanda', rubroId: null, cantidad: '500', unidad: 'unidad' },
    ]);
    const r = await filas(
      `select descripcion, orden from materiales
        where obra_id = $1 and descripcion like '% de la tanda' order by orden`,
      [OBRA_A],
    );
    return igual(
      r.map((f) => [f.descripcion, f.orden]),
      [['Cal de la tanda', antes + 1], ['Ladrillo de la tanda', antes + 2]],
    );
  });

  console.log('\n── El origen de la carga ──\n');

  /*
    Para esto existe la carga de varias de una: la importación por IA. Si el
    origen no entra, la pantalla de revisión no tiene cómo guardar lo que la IA
    propuso.
  */
  await prueba("agregarTareas con origen 'texto'", async () => {
    const n = await T.agregarTareas(
      OBRA_A, ANA, [{ descripcion: 'Vino de un texto', rubroId: null }], 'texto',
    );
    const f = await unaFila(
      'select origen from tareas where obra_id = $1 and descripcion = $2',
      [OBRA_A, 'Vino de un texto'],
    );
    return igual([n, f?.origen ?? '(no se guardó)'], [1, 'texto']);
  });

  await prueba("agregarTareas con origen 'audio'", async () => {
    const n = await T.agregarTareas(
      OBRA_A, ANA, [{ descripcion: 'Vino de un audio', rubroId: null }], 'audio',
    );
    return igual(n, 1);
  });

  await prueba("agregarMateriales con origen 'texto'", async () => {
    const n = await T.agregarMateriales(
      OBRA_A, ANA,
      [{ descripcion: 'Lista dictada', rubroId: null, cantidad: '10', unidad: 'bolsa' }],
      'texto',
    );
    return igual(n, 1);
  });

  await prueba('los valores que el enum origen_dato sí acepta', async () => {
    const r = await filas(
      `select e.enumlabel as v from pg_enum e
         join pg_type t on t.oid = e.enumtypid
        where t.typname = 'origen_dato' order by e.enumsortorder`,
    );
    console.log(`       (el enum tiene: ${r.map((f) => f.v).join(', ')})`);
    return true;
  });
} finally {
  /*
    Pase lo que pase. Si esto no corre, quedan dos obras de prueba adentro de
    la base del dueño.
  */
  try {
    await limpiar();
    const quedan = await unaFila(
      `select (select count(*) from obras where id = any($1::uuid[]))
            + (select count(*) from usuarios where id = any($2::uuid[])) as n`,
      [LOS_MIOS.obras, LOS_MIOS.usuarios],
    );
    console.log(`\nLimpieza: ${Number(quedan.n) === 0 ? 'no quedó nada' : `QUEDARON ${quedan.n} filas`}`);
  } catch (e) {
    console.log(`\nLIMPIEZA FALLIDA — hay que borrar a mano: ${e.message}`);
  }
  await db.end();
}

console.log(`\n${'─'.repeat(50)}`);
if (fallaron.length === 0) {
  console.log(`\n  ${pasaron} comprobaciones, todas bien.\n`);
} else {
  console.log(`\n  ${pasaron} bien, ${fallaron.length} mal:\n`);
  for (const f of fallaron) console.log(`     ${f}\n`);
}
process.exit(fallaron.length === 0 ? 0 : 1);
