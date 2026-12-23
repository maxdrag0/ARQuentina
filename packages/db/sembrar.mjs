/*
  Llena la base con una obra de verdad para mostrarle a un cliente.

  Una app vacía se demuestra mal: quien la abre por primera vez no entiende qué
  está mirando. Con plata cargada, tareas por gremio y materiales pendientes se
  entiende en diez segundos, porque se parece a lo que esa persona hace todos
  los días.

  Se puede correr las veces que haga falta: borra la obra de demostración
  anterior —la reconoce por el nombre— y la vuelve a crear de cero.

  La obra queda a nombre del usuario MÁS VIEJO de la base, como administrador.
  Es el que entra con Clerk: si quedara colgada de cualquier otro, la demo se
  abriría vacía y no habría servido de nada. Por eso tampoco crea usuarios.
*/

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const aca = dirname(fileURLToPath(import.meta.url));

/*
  La misma forma de conectarse que `verificar.mjs`, pero mirando primero el
  .env.local de la web, que es el que usa la app que se va a mostrar: sembrar
  en otra base que la que lee la pantalla es el error que deja la demo vacía.
*/
function cadenaDeConexion() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  for (const ruta of [
    join(aca, '..', '..', 'apps', 'web', '.env.local'),
    join(aca, '.env.local'),
  ]) {
    try {
      const env = readFileSync(ruta, 'utf8');
      const linea = env.split('\n').find((l) => l.trim().startsWith('DATABASE_URL='));
      if (linea) return linea.slice(linea.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '');
    } catch {
      /* probamos la que sigue */
    }
  }
  console.error('Falta la cadena de conexión. Va en apps/web/.env.local, en DATABASE_URL.');
  process.exit(1);
}

// ─────────────────────────────────────────────────────── la obra

/*
  El nombre es la manija para volver a sembrar: lo que se borra antes de
  empezar es la obra que se llama así. Si se le cambia, la anterior queda.
*/
const OBRA = {
  nombre: 'Casa Aguirre',
  direccion: 'Thames 1985, Palermo',
  ciudad: 'Buenos Aires',
  pais: 'AR',
  /*
    El pin del mapa, aproximado a la cuadra. No es un número que alguien lea,
    así que seis decimales no son precisión de más: con dos, el pin cae a un
    kilómetro de la obra.
  */
  lat: '-34.588512',
  lng: '-58.429037',
  monedaPrincipal: 'ARS',
  monedaSecundaria: 'USD',
  /* Hace cuántos días se creó, para que la obra no parezca nacida hoy. */
  creadaHace: 57,
};

/*
  El libro.

  Los montos van como decimales, que es lo que guarda `numeric(16,2)`. Nunca
  como enteros de centavos: eso es la forma del código, no la de la base.

  El signo lo lleva la pata, no el tipo: un egreso sale en negativo y un
  ingreso en positivo, y así es como lo chequean los triggers.

  `clave` existe para que un material pueda decir con qué compra se pagó.
*/
const MOVIMIENTOS = [
  {
    clave: 'presupuesto-ars',
    hace: 57,
    tipo: 'presupuesto',
    concepto: 'Presupuesto inicial en pesos',
    patas: [['ARS', '28000000.00']],
  },
  {
    clave: 'presupuesto-usd',
    hace: 57,
    tipo: 'presupuesto',
    concepto: 'Presupuesto inicial en dólares',
    patas: [['USD', '28000.00']],
  },
  {
    clave: 'albanileria',
    hace: 54,
    tipo: 'egreso',
    concepto: 'Anticipo de albañilería — Constructora Belgrano',
    rubro: 'Albañilería',
    patas: [['ARS', '-6800000.00']],
  },
  {
    clave: 'corralon-1',
    hace: 47,
    tipo: 'egreso',
    concepto: 'Pago a Corralón del Oeste — cemento, cal, arena y hierro',
    rubro: 'Albañilería',
    patas: [['ARS', '-3420500.00']],
  },
  {
    clave: 'honorarios-noviembre',
    hace: 39,
    tipo: 'egreso',
    concepto: 'Honorarios de dirección — noviembre',
    rubro: 'Honorarios',
    patas: [['ARS', '-2800000.00']],
  },
  {
    clave: 'sanitarios',
    hace: 35,
    tipo: 'egreso',
    concepto: 'Caños y accesorios de agua — Sanitarios Núñez',
    rubro: 'Plomería',
    /* Entró por el bot, que es como se carga un gasto saliendo de la casa de materiales. */
    origen: 'whatsapp',
    patas: [['ARS', '-1486300.00']],
  },
  /*
    El mismo pago cargado dos veces, anulado al día siguiente. Se muestra
    tachado y con el motivo, y es parte de lo que hay que ver: el libro es un
    registro, no se borra nada. Los saldos sí lo dejan afuera.
  */
  {
    clave: 'sanitarios-repetido',
    hace: 34,
    tipo: 'egreso',
    concepto: 'Caños y accesorios de agua — Sanitarios Núñez',
    rubro: 'Plomería',
    patas: [['ARS', '-1486300.00']],
    anulado: { hace: 33, motivo: 'Cargado dos veces: vale el pago del día anterior' },
  },
  /*
    El cambio es el único con dos patas: salen dólares, entran pesos. La
    cotización va en el movimiento y se queda pegada a él para siempre; dentro
    de tres meses el dólar va a estar en otro precio y este movimiento tiene
    que seguir diciendo 1.515.
  */
  {
    clave: 'cambio',
    hace: 25,
    tipo: 'cambio',
    concepto: 'Venta de US$4.500 para la semana de hormigón',
    cotizacion: '1515.00',
    patas: [
      ['USD', '-4500.00'],
      ['ARS', '6817500.00'],
    ],
  },
  {
    clave: 'corralon-2',
    hace: 20,
    tipo: 'egreso',
    concepto: 'Pago a Corralón del Oeste — cerámico 60×60 y pegamento',
    rubro: 'Pisos y revestimientos',
    patas: [['ARS', '-4260000.00']],
  },
  {
    clave: 'aberturas',
    hace: 18,
    tipo: 'egreso',
    concepto: 'Seña de aberturas de aluminio — Aberturas del Plata',
    rubro: 'Aberturas',
    patas: [['USD', '-1800.00']],
  },
  {
    clave: 'aporte',
    hace: 12,
    tipo: 'ingreso',
    concepto: 'Aporte de la propietaria — segunda cuota',
    patas: [['ARS', '9000000.00']],
  },
  {
    clave: 'electricidad',
    hace: 5,
    tipo: 'egreso',
    concepto: 'Instalación eléctrica, primera etapa — Electricidad Núñez',
    rubro: 'Electricidad',
    patas: [['ARS', '-3915800.00']],
  },
];

/* `hecha` es hace cuántos días se cerró. Sin eso, está pendiente. */
const TAREAS = [
  { rubro: 'Albañilería', que: 'Demoler el tabique entre la cocina y el comedor', hecha: 50 },
  { rubro: 'Albañilería', que: 'Picar revoque del baño de arriba', hecha: 45 },
  { rubro: 'Albañilería', que: 'Cerrar las canaletas de la pared del lavadero' },
  { rubro: 'Albañilería', que: 'Revoque grueso y fino en la cocina' },
  { rubro: 'Plomería', que: 'Cambiar la bajada de agua fría del baño de arriba', hecha: 33 },
  { rubro: 'Plomería', que: 'Hacer el desagüe del lavarropas en el lavadero' },
  { rubro: 'Plomería', que: 'Colocar el termotanque y probar presión' },
  { rubro: 'Electricidad', que: 'Tirar el cable del tablero nuevo hasta la cocina', hecha: 21 },
  { rubro: 'Electricidad', que: 'Reemplazar el tablero y colocar el disyuntor' },
  { rubro: 'Electricidad', que: 'Cablear el circuito del aire del dormitorio' },
  { rubro: 'Pisos y revestimientos', que: 'Colocar el cerámico 60×60 de la cocina' },
  { rubro: 'Pisos y revestimientos', que: 'Tomar las juntas del baño de arriba' },
  { rubro: 'Pintura', que: 'Enduir y lijar las paredes del living' },
  { rubro: 'Pintura', que: 'Dar dos manos de látex en el dormitorio' },
  { rubro: 'Aberturas', que: 'Tomar las medidas definitivas de las aberturas del frente', hecha: 17 },
  { rubro: 'Carpintería', que: 'Colocar la mesada y los bajomesada de la cocina' },
  { rubro: 'Impermeabilización', que: 'Impermeabilizar la losa de la terraza' },
  { rubro: 'Limpieza', que: 'Limpieza fina antes de la entrega' },
];

/*
  Las cantidades llevan los decimales que admite su unidad, y no uno más: una
  bolsa se pide entera, el hormigón se pide de a 2,75 m³. El trigger
  `cantidad_segun_la_unidad` rechaza 1,5 bolsas, que es justo lo que no tiene
  que llegarle al corralón por WhatsApp.

  `compra` es la clave del egreso con el que se pagó. Así la lista de
  materiales y el libro de plata no cuentan dos historias distintas.
*/
const MATERIALES = [
  { rubro: 'Albañilería', que: 'Cemento de albañilería — bolsa de 50 kg', cantidad: '40', unidad: 'bolsa', compra: 'corralon-1' },
  { rubro: 'Albañilería', que: 'Cal hidratada — bolsa de 25 kg', cantidad: '25', unidad: 'bolsa', compra: 'corralon-1' },
  { rubro: 'Albañilería', que: 'Arena gruesa', cantidad: '5.5', unidad: 'm3', compra: 'corralon-1' },
  { rubro: 'Estructura y hormigón', que: 'Hierro del 8 en barras de 12 m', cantidad: '0.75', unidad: 'tn', compra: 'corralon-1' },
  { rubro: 'Estructura y hormigón', que: 'Hormigón elaborado H-21 para la carpeta', cantidad: '2.75', unidad: 'm3' },
  { rubro: 'Pisos y revestimientos', que: 'Cerámico esmaltado 60×60 símil cemento', cantidad: '48.75', unidad: 'm2', compra: 'corralon-2' },
  { rubro: 'Pisos y revestimientos', que: 'Pegamento para cerámico — bolsa de 30 kg', cantidad: '14', unidad: 'bolsa', compra: 'corralon-2' },
  { rubro: 'Plomería', que: 'Caño de termofusión de 20 mm', cantidad: '12', unidad: 'cano', compra: 'sanitarios' },
  { rubro: 'Plomería', que: 'Codos y uniones de termofusión de 20 mm', cantidad: '35', unidad: 'unidad', compra: 'sanitarios' },
  { rubro: 'Plomería', que: 'Termotanque de 80 litros', cantidad: '1', unidad: 'unidad' },
  { rubro: 'Electricidad', que: 'Cable unipolar de 2,5 mm² — rollo de 100 m', cantidad: '2', unidad: 'rollo', compra: 'electricidad' },
  { rubro: 'Electricidad', que: 'Disyuntor diferencial de 2×40 A', cantidad: '1', unidad: 'unidad' },
  { rubro: 'Pintura', que: 'Látex interior blanco — balde de 20 l', cantidad: '4', unidad: 'balde' },
  { rubro: 'Pintura', que: 'Enduido plástico — balde de 20 kg', cantidad: '2', unidad: 'balde' },
  { rubro: 'Impermeabilización', que: 'Membrana líquida para la losa — bidón de 20 l', cantidad: '3', unidad: 'bidon' },
];

// ───────────────────────────────────────────────────── a sembrar

const cliente = new pg.Client({ connectionString: cadenaDeConexion() });
await cliente.connect();

/*
  El dueño del proyecto, el que entra con Clerk. Si hay más de uno, el más
  viejo: es el que se registró primero. Si no hay ninguno, no se inventa nada.
*/
const { rows: usuarios } = await cliente.query(`
  select id, nombre from usuarios
   where borrado_en is null
   order by creado_en
   limit 1;
`);
const duenio = usuarios[0];
if (!duenio) {
  console.error(
    'No hay ningún usuario en la base.\n\n' +
      'Entrá una vez a la app con Clerk para que se cree tu fila de usuario,\n' +
      'y después volvé a correr esto. No creo un usuario yo: la obra tiene que\n' +
      'quedar a nombre del que entra, o la demo se abre vacía.',
  );
  await cliente.end();
  process.exit(1);
}

/* Por nombre, y reventando si falta alguno: un rubro mal escrito entraría como null. */
const { rows: filasDeRubros } = await cliente.query(
  'select id, nombre from rubros where obra_id is null',
);
const rubros = new Map(filasDeRubros.map((r) => [r.nombre, r.id]));
const rubroDe = (nombre) => {
  if (nombre === undefined) return null;
  const id = rubros.get(nombre);
  if (!id) throw new Error(`El rubro "${nombre}" no existe en la base.`);
  return id;
};

const obraId = crypto.randomUUID();
const idDeMovimiento = new Map(MOVIMIENTOS.map((m) => [m.clave, crypto.randomUUID()]));

try {
  await cliente.query('begin');

  /*
    Lo que haya quedado de una corrida anterior. Los materiales van primero y
    a mano: su `movimiento_id` no tiene `on delete cascade`, así que apuntan a
    movimientos que el cascade de la obra está por borrar.
  */
  const { rows: previas } = await cliente.query(
    'select id from obras where nombre = $1',
    [OBRA.nombre],
  );
  if (previas.length > 0) {
    const ids = previas.map((o) => o.id);
    await cliente.query('delete from materiales where obra_id = any($1::uuid[])', [ids]);
    await cliente.query('delete from obras where id = any($1::uuid[])', [ids]);
  }

  await cliente.query(
    `insert into obras (id, nombre, tipo, direccion, ciudad, pais, lat, lng,
                        moneda_principal, moneda_secundaria, creada_por, creada_en)
       values ($1, $2, 'refaccion', $3, $4, $5, $6::numeric, $7::numeric,
               $8, $9, $10, now() - make_interval(days => $11::int));`,
    [obraId, OBRA.nombre, OBRA.direccion, OBRA.ciudad, OBRA.pais, OBRA.lat, OBRA.lng,
     OBRA.monedaPrincipal, OBRA.monedaSecundaria, duenio.id, OBRA.creadaHace],
  );

  /*
    Administrador, no miembro: un miembro ve todo pero no escribe nada, y la
    demo tiene que poder cargar un movimiento delante del cliente.
  */
  await cliente.query(
    `insert into obra_miembros (obra_id, usuario_id, rol, slot_tomado_en, invitado_por)
       values ($1, $2, 'admin', now() - make_interval(days => $3::int), $2);`,
    [obraId, duenio.id, OBRA.creadaHace],
  );

  /*
    El movimiento y sus patas van juntos. Los triggers de forma están
    diferidos al commit justo para esto: el movimiento se inserta antes que la
    plata que lo compone.

    `creado_en` sale de la fecha del movimiento y no de ahora, porque la lista
    desempata por él: con todos cargados en el mismo instante, los dos
    presupuestos del primer día saldrían en cualquier orden.
  */
  let minuto = 0;
  for (const m of MOVIMIENTOS) {
    await cliente.query(
      `insert into movimientos (id, obra_id, tipo, fecha, concepto, rubro_id, cotizacion,
                                origen, creado_por, creado_en,
                                anulado_en, anulado_por, motivo_anulado)
         values ($1, $2, $3::tipo_mov,
                 (current_date - make_interval(days => $4::int))::date,
                 $5, $6::uuid, $7::numeric, $8::origen_dato, $9,
                 current_date - make_interval(days => $4::int)
                   + interval '9 hours' + make_interval(mins => $10::int),
                 case when $11::int is null then null
                      else now() - make_interval(days => $11::int) end,
                 case when $11::int is null then null else $9::uuid end,
                 $12);`,
      [
        idDeMovimiento.get(m.clave), obraId, m.tipo, m.hace, m.concepto,
        rubroDe(m.rubro), m.cotizacion ?? null, m.origen ?? 'manual', duenio.id,
        minuto++, m.anulado?.hace ?? null, m.anulado?.motivo ?? null,
      ],
    );
    for (const [moneda, monto] of m.patas) {
      await cliente.query(
        `insert into movimiento_patas (movimiento_id, moneda, monto)
           values ($1, $2, $3::numeric);`,
        [idDeMovimiento.get(m.clave), moneda, monto],
      );
    }
  }

  /* El orden es el que se ve en pantalla: dentro del rubro, el que se les dio. */
  let orden = 1;
  for (const t of TAREAS) {
    await cliente.query(
      `insert into tareas (obra_id, rubro_id, descripcion, orden, creada_por, creada_en,
                           hecha_en, hecha_por)
         values ($1, $2::uuid, $3, $4, $5, now() - make_interval(days => $6::int),
                 case when $7::int is null then null
                      else now() - make_interval(days => $7::int) end,
                 case when $7::int is null then null else $5::uuid end);`,
      [obraId, rubroDe(t.rubro), t.que, orden++, duenio.id, OBRA.creadaHace - 2, t.hecha ?? null],
    );
  }

  orden = 1;
  for (const m of MATERIALES) {
    const compra = m.compra ? MOVIMIENTOS.find((x) => x.clave === m.compra) : null;
    if (m.compra && !compra) throw new Error(`No existe el movimiento "${m.compra}".`);
    await cliente.query(
      `insert into materiales (obra_id, rubro_id, descripcion, cantidad, unidad, orden,
                               movimiento_id, creado_por, creado_en, comprado_en)
         values ($1, $2::uuid, $3, $4::numeric, $5, $6, $7::uuid, $8,
                 now() - make_interval(days => $9::int),
                 case when $10::int is null then null
                      else now() - make_interval(days => $10::int) end);`,
      [
        obraId, rubroDe(m.rubro), m.que, m.cantidad, m.unidad, orden++,
        compra ? idDeMovimiento.get(compra.clave) : null, duenio.id,
        OBRA.creadaHace - 2, compra ? compra.hace : null,
      ],
    );
  }

  /*
    Fuerza los triggers diferidos antes del commit: si algo de la plata está
    mal armado, que reviente acá y no al cerrar, donde el error no dice cuál.
  */
  await cliente.query('set constraints all immediate');
  await cliente.query('commit');
} catch (e) {
  await cliente.query('rollback');
  console.error(`\nNo se sembró nada. La base rechazó algo:\n\n  ${e.message}\n`);
  await cliente.end();
  process.exit(1);
}

// ─────────────────────────────────────────── lo que quedó cargado

/*
  Los saldos se le preguntan a la base, no se confían: la vista `saldos_obra`
  es la que ve la pantalla. Y se comparan contra la suma de lo que este mismo
  script cargó, en centavos enteros, porque sumar '2.75' en JavaScript es cómo
  un libro de plata empieza a derivar.
*/
const esperados = new Map();
for (const m of MOVIMIENTOS) {
  if (m.anulado) continue;
  for (const [moneda, monto] of m.patas) {
    const centavos = BigInt(monto.replace('.', ''));
    esperados.set(moneda, (esperados.get(moneda) ?? 0n) + centavos);
  }
}

const deCentavos = (centavos) => {
  const signo = centavos < 0n ? '-' : '';
  const abs = (centavos < 0n ? -centavos : centavos).toString().padStart(3, '0');
  return `${signo}${abs.slice(0, -2)}.${abs.slice(-2)}`;
};

/** Un decimal de la base, agrupado como se lee acá: 21.134.900,00 */
const comoSeLee = (decimal) => {
  const [entera, dec = '00'] = decimal.replace('-', '').split('.');
  const miles = entera.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${decimal.startsWith('-') ? '-' : ''}${miles},${dec}`;
};

const { rows: saldos } = await cliente.query(
  'select moneda, saldo::text from saldos_obra where obra_id = $1 order by moneda',
  [obraId],
);
const { rows: cuentas } = await cliente.query(
  `select (select count(*) from movimientos where obra_id = $1)::int as movimientos,
          (select count(*) from movimientos where obra_id = $1
            and anulado_en is not null)::int as anulados,
          (select count(*) from tareas where obra_id = $1)::int as tareas,
          (select count(*) from tareas where obra_id = $1
            and hecha_en is not null)::int as hechas,
          (select count(*) from materiales where obra_id = $1)::int as materiales,
          (select count(*) from materiales where obra_id = $1
            and comprado_en is not null)::int as comprados;`,
  [obraId],
);
const c = cuentas[0];

console.log(`\n  ${OBRA.nombre} · ${OBRA.direccion}, ${OBRA.ciudad}`);
console.log(`  Refacción, la administra ${duenio.nombre}\n`);
console.log(`  ${c.movimientos} movimientos  (${c.anulados} anulado${c.anulados === 1 ? '' : 's'})`);
console.log(`  ${c.tareas} tareas        (${c.hechas} terminadas, ${c.tareas - c.hechas} pendientes)`);
console.log(`  ${c.materiales} materiales    (${c.comprados} comprados, ${c.materiales - c.comprados} por comprar)\n`);

const mal = [];
console.log('  Saldos, según la base:');
for (const s of saldos) {
  const esperado = deCentavos(esperados.get(s.moneda) ?? 0n);
  const ok = esperado === s.saldo;
  if (!ok) mal.push(`${s.moneda}: la base dice ${s.saldo} y la cuenta da ${esperado}`);
  console.log(`    ${s.moneda}  ${comoSeLee(s.saldo).padStart(16)}${ok ? '' : '  ←  NO COINCIDE'}`);
}
for (const [moneda] of esperados) {
  if (!saldos.some((s) => s.moneda === moneda)) mal.push(`${moneda}: la base no devolvió saldo`);
}

if (mal.length > 0) {
  console.log('\n  Los saldos no dan. Algo está mal cargado:\n');
  for (const m of mal) console.log(`    ${m}`);
  console.log();
  await cliente.end();
  process.exit(1);
}

console.log('\n  Los saldos que calcula la base son los esperados.\n');
await cliente.end();
