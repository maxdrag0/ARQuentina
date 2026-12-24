/*
  Primera corrida de verdad de las invitaciones y los miembros.

  Las nueve funciones de miembros.ts compilan y nunca se ejecutaron. Mientras
  no corran contra un Postgres, "anda" es una suposición: el SQL vive en
  plantillas que TypeScript no mira, y los permisos viven en un `where` que
  solo la base sabe evaluar. La vez pasada eso escondió tres bugs, uno de
  ellos una filtración entre obras.

  Lo que más importa acá es lo mismo: que un id de OTRA obra, pasado junto con
  el obraId propio, no toque nada. Una invitación es un acceso; dar de baja la
  de otra obra, o promover a un miembro ajeno, es peor que mostrar un rubro.

  Y lo segundo: que el token se queme. Un link que sirve dos veces es un link
  que sirve siempre.

  Se lee la base con `pg` directo y no con la misma capa que se está probando.
  Todo lo que se crea se borra al final, pase lo que pase, por id y nunca por
  patrón: la base tiene datos reales del dueño.
*/

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const aca = dirname(fileURLToPath(import.meta.url));

/* La cadena se carga, nunca se imprime. */
function cadenaDeConexion() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const candidatos = [join(aca, '..', '..', 'apps', 'web', '.env.local'), join(aca, '.env.local')];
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

process.env.DATABASE_URL = cadenaDeConexion();

const M = await import('./src/miembros.ts');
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

const igual = (dio, esperado) => {
  const a = JSON.stringify(dio);
  const b = JSON.stringify(esperado);
  return a === b ? true : `esperaba ${b}\n       dio      ${a}`;
};

async function esperaNoEsAdmin(fn) {
  try {
    const dio = await fn();
    return `no levantó nada: devolvió ${JSON.stringify(dio)}`;
  } catch (e) {
    if (e instanceof NoEsAdministrador) return true;
    return `levantó ${e.name} en vez de NoEsAdministrador: ${e.message}`;
  }
}

const filas = async (texto, params = []) => (await db.query(texto, params)).rows;
const unaFila = async (texto, params = []) => (await filas(texto, params))[0] ?? null;

// ───────────────────────────────────────────── los datos de prueba

const ANA = 'aaaa0000-0000-4000-8000-0000000000a1'; // admin de la obra A
const BETO = 'aaaa0000-0000-4000-8000-0000000000a2'; // admin de la obra B
const PLOMERO = 'aaaa0000-0000-4000-8000-0000000000a3'; // miembro de la A, no admin
const AJENO = 'aaaa0000-0000-4000-8000-0000000000a4'; // no es de ninguna obra
const NUEVO = 'aaaa0000-0000-4000-8000-0000000000a5'; // el que va a aceptar una invitación
const OBRA_A = 'bbbb0000-0000-4000-8000-0000000000a1';
const OBRA_B = 'bbbb0000-0000-4000-8000-0000000000a2';
const INVENTADO = 'cccc0000-0000-4000-8000-0000000000de';

const LOS_MIOS = {
  usuarios: [ANA, BETO, PLOMERO, AJENO, NUEVO],
  obras: [OBRA_A, OBRA_B],
};

async function limpiar() {
  await db.query('delete from obras where id = any($1::uuid[])', [LOS_MIOS.obras]);
  await db.query('delete from usuarios where id = any($1::uuid[])', [LOS_MIOS.usuarios]);
}

async function sembrar() {
  await db.query(
    `insert into usuarios (id, clerk_id, nombre, email, telefono, plan, plan_hasta) values
       ($1, 'ck_prueba_miem_ana',     'Ana Admin (prueba)',    'ana.miem@arquentina.test',     '+5493410000011', 'pago', now() + interval '30 days'),
       ($2, 'ck_prueba_miem_beto',    'Beto Admin (prueba)',   'beto.miem@arquentina.test',    '+5493410000012', 'pago', now() + interval '30 days'),
       ($3, 'ck_prueba_miem_plomero', 'Pepe Plomero (prueba)', 'pepe.miem@arquentina.test',    '+5493410000013', 'pago', now() + interval '30 days'),
       ($4, 'ck_prueba_miem_ajeno',   'Juan Ajeno (prueba)',   'juan.miem@arquentina.test',    '+5493410000014', 'pago', now() + interval '30 days'),
       ($5, 'ck_prueba_miem_nuevo',   'Nilda Nueva (prueba)',  'nilda.miem@arquentina.test',   '+5493410000015', 'pago', now() + interval '30 days')`,
    [ANA, BETO, PLOMERO, AJENO, NUEVO],
  );
  await db.query(
    `insert into obras (id, nombre, tipo, direccion, ciudad, pais,
                        moneda_principal, moneda_secundaria, creada_por) values
       ($1, 'PRUEBA MIEMBROS A (borrar)', 'refaccion',  'Prueba 1', 'Rosario', 'AR', 'ARS', 'USD', $3),
       ($2, 'PRUEBA MIEMBROS B (borrar)', 'obra_nueva', 'Prueba 2', 'Rosario', 'AR', 'ARS', 'USD', $4)`,
    [OBRA_A, OBRA_B, ANA, BETO],
  );
  await db.query(
    `insert into obra_miembros (obra_id, usuario_id, rol) values
       ($1, $3, 'admin'), ($1, $5, 'miembro'), ($2, $4, 'admin')`,
    [OBRA_A, OBRA_B, ANA, BETO, PLOMERO],
  );
}

// ───────────────────────────────────────────────────────── a correr

try {
  await limpiar();
  await sembrar();

  console.log('\nQuién está en la obra\n');

  await prueba('miembrosDe trae a los dos de la obra A', async () => {
    const gente = await M.miembrosDe(OBRA_A);
    return igual(
      gente.map((g) => [g.nombre, g.rol, g.esAdmin]),
      [
        ['Ana Admin (prueba)', 'admin', true],
        ['Pepe Plomero (prueba)', 'miembro', false],
      ],
    );
  });

  await prueba('y no mezcla con los de la B', async () => {
    const gente = await M.miembrosDe(OBRA_B);
    return igual(gente.map((g) => g.nombre), ['Beto Admin (prueba)']);
  });

  await prueba('un id mal formado devuelve lista vacía, no revienta', async () =>
    igual(await M.miembrosDe('no-es-un-uuid'), []));

  console.log('\nInvitar\n');

  let token = null;

  await prueba('un administrador arma la invitación', async () => {
    const i = await M.invitar(OBRA_A, ANA, 'Plomero@Ejemplo.COM ');
    token = i.token;
    if (i.email !== 'plomero@ejemplo.com') return `guardó el mail como "${i.email}"`;
    if (i.invitadaPor !== 'Ana Admin (prueba)') return `dice que invitó "${i.invitadaPor}"`;
    return true;
  });

  await prueba('el token es largo y no se repite', async () => {
    const otra = await M.invitar(OBRA_A, ANA, null);
    if (token.length < 30) return `el token mide ${token.length}`;
    if (otra.token === token) return 'dos invitaciones con el mismo token';
    await M.revocarInvitacion(OBRA_A, otra.id, ANA);
    return true;
  });

  await prueba('vence dentro de una semana', async () => {
    const f = await unaFila(
      `select (vence_en::date - now()::date) as dias from invitaciones where token = $1`,
      [token],
    );
    return Number(f.dias) === 7 ? true : `vence en ${f.dias} días`;
  });

  await prueba('un miembro que no administra NO puede invitar', async () =>
    esperaNoEsAdmin(() => M.invitar(OBRA_A, PLOMERO, null)));

  await prueba('alguien de afuera tampoco', async () =>
    esperaNoEsAdmin(() => M.invitar(OBRA_A, AJENO, null)));

  await prueba('el admin de OTRA obra tampoco', async () =>
    esperaNoEsAdmin(() => M.invitar(OBRA_A, BETO, null)));

  console.log('\nVer la invitación antes de aceptarla\n');

  await prueba('con el token bueno se ve la obra', async () => {
    const v = await M.verInvitacion(token);
    return igual([v?.obra, v?.invitadaPor], ['PRUEBA MIEMBROS A (borrar)', 'Ana Admin (prueba)']);
  });

  await prueba('con un token inventado, nada', async () =>
    igual(await M.verInvitacion('token-que-no-existe'), null));

  await prueba('con el token vacío, nada', async () => igual(await M.verInvitacion('  '), null));

  await prueba('una vencida no se ve', async () => {
    const vieja = await unaFila(
      `insert into invitaciones (obra_id, email, rol, token, invitado_por, vence_en)
       values ($1, null, 'miembro', 'token-vencido-de-prueba', $2, now() - interval '1 day')
       returning id`,
      [OBRA_A, ANA],
    );
    const v = await M.verInvitacion('token-vencido-de-prueba');
    const r = await M.tomarInvitacion('token-vencido-de-prueba', NUEVO);
    await db.query('delete from invitaciones where id = $1', [vieja.id]);
    if (v !== null) return 'verInvitacion la mostró';
    if (r.ok) return 'tomarInvitacion la aceptó';
    return true;
  });

  console.log('\nAceptar\n');

  await prueba('el invitado entra a la obra', async () => {
    const r = await M.tomarInvitacion(token, NUEVO);
    if (!r.ok) return `devolvió ${JSON.stringify(r)}`;
    if (r.yaEstaba) return 'dijo que ya estaba y era la primera vez';
    const f = await unaFila(
      'select rol::text from obra_miembros where obra_id = $1 and usuario_id = $2',
      [OBRA_A, NUEVO],
    );
    return f?.rol === 'miembro' ? true : `quedó con rol ${f?.rol}`;
  });

  await prueba('el token se quema: el mismo link no sirve dos veces', async () => {
    const r = await M.tomarInvitacion(token, AJENO);
    if (r.ok) return 'entró de nuevo con el token ya usado';
    const f = await unaFila(
      'select count(*)::int as n from obra_miembros where obra_id = $1 and usuario_id = $2',
      [OBRA_A, AJENO],
    );
    return f.n === 0 ? true : 'metió al ajeno en la obra';
  });

  await prueba('y después de usarla, verInvitacion ya no la muestra', async () =>
    igual(await M.verInvitacion(token), null));

  await prueba('aceptar siendo ya administrador no degrada el rol', async () => {
    const i = await M.invitar(OBRA_A, ANA, null);
    const r = await M.tomarInvitacion(i.token, ANA);
    if (!r.ok) return `devolvió ${JSON.stringify(r)}`;
    if (!r.yaEstaba) return 'no se dio cuenta de que ya estaba';
    const f = await unaFila(
      'select rol::text from obra_miembros where obra_id = $1 and usuario_id = $2',
      [OBRA_A, ANA],
    );
    return f?.rol === 'admin' ? true : `Ana quedó como ${f?.rol}`;
  });

  console.log('\nDar de baja una invitación\n');

  await prueba('el admin de otra obra NO da de baja la mía', async () => {
    const mia = await M.invitar(OBRA_A, ANA, null);
    const salio = await esperaNoEsAdmin(() => M.revocarInvitacion(OBRA_A, mia.id, BETO));
    const sigue = await M.verInvitacion(mia.token);
    await M.revocarInvitacion(OBRA_A, mia.id, ANA);
    if (salio !== true) return salio;
    return sigue ? true : 'la invitación desapareció igual';
  });

  await prueba('con el id de una invitación AJENA no se toca nada', async () => {
    /*
      El cruce que importa: Beto arma una invitación en su obra, y Ana —que es
      admin de la suya— manda el id de Beto con SU obraId. Sin el obra_id en el
      where, el id único alcanzaría para darla de baja.
    */
    const deBeto = await M.invitar(OBRA_B, BETO, null);
    const pudo = await M.revocarInvitacion(OBRA_A, deBeto.id, ANA);
    const sigueViva = await M.verInvitacion(deBeto.token);
    await M.revocarInvitacion(OBRA_B, deBeto.id, BETO);
    if (pudo) return 'dijo que la dio de baja';
    return sigueViva ? true : 'la invitación de Beto quedó dada de baja';
  });

  await prueba('dada de baja, el link deja de servir', async () => {
    const i = await M.invitar(OBRA_A, ANA, null);
    const pudo = await M.revocarInvitacion(OBRA_A, i.id, ANA);
    if (!pudo) return 'no la dio de baja';
    const v = await M.verInvitacion(i.token);
    const r = await M.tomarInvitacion(i.token, AJENO);
    if (v !== null) return 'se sigue viendo';
    return r.ok ? 'se pudo aceptar igual' : true;
  });

  await prueba('un id mal formado devuelve false, no revienta', async () =>
    igual(await M.revocarInvitacion(OBRA_A, 'no-es-uuid', ANA), false));

  console.log('\nNombrar administrador\n');

  await prueba('el admin nombra a un miembro', async () => {
    const pudo = await M.hacerAdministrador(OBRA_A, PLOMERO, ANA);
    if (!pudo) return 'devolvió false';
    const f = await unaFila(
      `select rol::text, es_admin_efectivo($1, $2) as efectivo
         from obra_miembros where obra_id = $1 and usuario_id = $2`,
      [OBRA_A, PLOMERO],
    );
    return f?.rol === 'admin' && f?.efectivo ? true : `quedó ${JSON.stringify(f)}`;
  });

  await prueba('dos veces al mismo devuelve false', async () =>
    igual(await M.hacerAdministrador(OBRA_A, PLOMERO, ANA), false));

  await prueba('no se puede nombrar a alguien de OTRA obra', async () => {
    const pudo = await M.hacerAdministrador(OBRA_A, BETO, ANA);
    const f = await unaFila(
      'select count(*)::int as n from obra_miembros where obra_id = $1 and usuario_id = $2',
      [OBRA_A, BETO],
    );
    if (pudo) return 'dijo que lo nombró';
    return f.n === 0 ? true : 'Beto apareció en la obra A';
  });

  await prueba('un miembro común no nombra administradores', async () =>
    esperaNoEsAdmin(() => M.hacerAdministrador(OBRA_A, NUEVO, AJENO)));

  console.log('\nSacar de la obra\n');

  await prueba('el admin saca a un miembro', async () => {
    const r = await M.quitarMiembro(OBRA_A, NUEVO, ANA);
    if (!r.ok) return `devolvió ${JSON.stringify(r)}`;
    const f = await unaFila(
      'select count(*)::int as n from obra_miembros where obra_id = $1 and usuario_id = $2',
      [OBRA_A, NUEVO],
    );
    return f.n === 0 ? true : 'siguió adentro';
  });

  await prueba('con el id de alguien de OTRA obra no saca a nadie', async () => {
    const r = await M.quitarMiembro(OBRA_A, BETO, ANA);
    const f = await unaFila(
      'select count(*)::int as n from obra_miembros where obra_id = $1 and usuario_id = $2',
      [OBRA_B, BETO],
    );
    if (r.ok) return 'dijo que lo sacó';
    return f.n === 1 ? true : 'Beto perdió su propia obra';
  });

  await prueba('al último administrador no se lo puede sacar', async () => {
    /*
      Ana y el plomero son los dos admin a esta altura. Se saca al plomero —que
      tiene que poder— y después se intenta con Ana, que queda sola: una obra
      sin administrador no se puede arreglar desde ninguna pantalla.
    */
    const alPlomero = await M.quitarMiembro(OBRA_A, PLOMERO, ANA);
    if (!alPlomero.ok) return `no pudo sacar al plomero: ${JSON.stringify(alPlomero)}`;

    const aAna = await M.quitarMiembro(OBRA_A, ANA, ANA);
    if (aAna.ok) return 'sacó al único administrador';
    if (aAna.motivo !== 'ultimo_admin') return `dijo "${aAna.motivo}"`;

    const f = await unaFila(
      'select count(*)::int as n from obra_miembros where obra_id = $1',
      [OBRA_A],
    );
    return f.n === 1 ? true : `quedaron ${f.n} miembros`;
  });

  await prueba('sacar a alguien que no está devuelve false sin motivo', async () =>
    igual(await M.quitarMiembro(OBRA_A, INVENTADO, ANA), { ok: false }));

  await prueba('un id mal formado no revienta', async () =>
    igual(await M.quitarMiembro(OBRA_A, 'no-es-uuid', ANA), { ok: false }));
} finally {
  /*
    Pase lo que pase. Si esto no corre, quedan dos obras de prueba adentro de
    la base del dueño.
  */
  try {
    await limpiar();
    const quedan = await unaFila(
      `select (select count(*) from obras where id = any($1::uuid[]))
            + (select count(*) from usuarios where id = any($2::uuid[]))
            + (select count(*) from invitaciones where obra_id = any($1::uuid[])) as n`,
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
