/*
  El contador del cupo de la IA, contra la base de verdad.

  Lo que importa acá no es el número del plan —eso se prueba sin base en
  core— sino que la cuenta se haga sobre las filas correctas: las de esta
  persona, las de este mes, y no las de la obra ni las del mes pasado.

  Crea lo suyo, prueba, y borra todo al terminar.
*/
import { interpretacionesDelMes, registrarInterpretacion, sql } from './src/index.ts';
import { readFileSync } from 'node:fs';

const texto = readFileSync('../../apps/web/.env.local', 'utf8');
process.env.DATABASE_URL = /^DATABASE_URL=(.*)$/m.exec(texto)[1].trim().replace(/^["']|["']$/g, '');

let ok = 0, total = 0;
const probar = (nombre, condicion) => {
  total++;
  if (condicion) { ok++; console.log(` ok   ${nombre}`); }
  else console.log(` MAL  ${nombre}`);
};

const marca = Date.now();
const creados = { usuarios: [], obras: [] };

async function usuario(nombre) {
  const f = await sql()`
    insert into usuarios (clerk_id, nombre, email, plan)
    values (${'prueba_' + nombre + '_' + marca}, ${nombre}, ${`${nombre}.${marca}@prueba.local`}, 'gratis')
    returning id;`;
  creados.usuarios.push(f[0].id);
  return f[0].id;
}

async function obra(dueno) {
  const f = await sql()`
    insert into obras (nombre, tipo, direccion, ciudad, pais, moneda_principal, creada_por)
    values (${'Obra ' + marca}, 'refaccion', 'Calle 1', 'Rosario', 'AR', 'ARS', ${dueno})
    returning id;`;
  creados.obras.push(f[0].id);
  await sql()`insert into obra_miembros (obra_id, usuario_id, rol) values (${f[0].id}, ${dueno}, 'admin');`;
  return f[0].id;
}

try {
  const ana = await usuario('ana');
  const beto = await usuario('beto');
  const laObra = await obra(ana);
  const otraObra = await obra(ana);

  probar('arranca en cero', (await interpretacionesDelMes(ana)) === 0);

  await registrarInterpretacion({
    obraId: laObra, clase: 'tareas', origen: 'texto',
    textoCrudo: 'pintar el living', creadaPor: ana, modelo: 'gemini',
  });
  probar('una llamada cuenta una', (await interpretacionesDelMes(ana)) === 1);

  /* La de otra obra de la misma persona SÍ cuenta: el cupo es de la cuenta. */
  await registrarInterpretacion({
    obraId: otraObra, clase: 'materiales', origen: 'foto',
    textoCrudo: null, creadaPor: ana, modelo: 'gemini',
  });
  probar('otra obra de la misma cuenta también cuenta', (await interpretacionesDelMes(ana)) === 2);
  probar('una foto se puede anotar sin texto ni audio', true);

  /* La de otra persona no. */
  await registrarInterpretacion({
    obraId: laObra, clase: 'tareas', origen: 'texto',
    textoCrudo: 'otra cosa', creadaPor: beto, modelo: 'gemini',
  });
  probar('la llamada de otra persona no se le cuenta a ana', (await interpretacionesDelMes(ana)) === 2);
  probar('y sí se le cuenta a beto', (await interpretacionesDelMes(beto)) === 1);

  /* El mes pasado no cuenta. */
  await sql()`
    update importaciones set creada_en = now() - interval '45 days'
     where creada_por = ${ana}::uuid and origen = 'foto';`;
  probar('lo del mes pasado no cuenta', (await interpretacionesDelMes(ana)) === 1);

  /* Un id que no es un uuid no revienta. */
  probar('un id inválido devuelve cero y no revienta', (await interpretacionesDelMes('2')) === 0);

  console.log(`\n${ok} de ${total}`);
} finally {
  for (const o of creados.obras) await sql()`delete from obras where id = ${o};`;
  for (const u of creados.usuarios) await sql()`delete from usuarios where id = ${u};`;
  console.log('(limpio)');
}
process.exitCode = ok === total ? 0 : 1;
