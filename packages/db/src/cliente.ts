/*
  La conexión a Postgres desde la web.

  Usa el driver serverless de Neon, que habla por HTTP en vez de abrir una
  conexión TCP. Eso importa: en Vercel cada request puede caer en una función
  nueva, y abrir y cerrar conexiones TCP ahí agota el pool de la base enseguida.

  Las migraciones siguen usando `pg` sobre TCP, que es lo correcto para correr
  varias sentencias en una transacción desde una máquina de verdad.
*/

import { neon, type NeonQueryFunction } from '@neondatabase/serverless';

/*
  Los dos `false` son <arrayMode, fullResults>: cada fila llega como objeto, y
  la consulta devuelve las filas directamente en vez de un sobre con metadatos.
  Sin fijarlos, el tipo es una unión de las tres formas posibles y no se le
  puede hacer `.map()` sin castear en cada consulta.
*/
let cache: NeonQueryFunction<false, false> | null = null;

export function sql(): NeonQueryFunction<false, false> {
  if (cache) return cache;
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      'Falta DATABASE_URL. Va en apps/web/.env.local, que no se sube al repo.',
    );
  }
  cache = neon(url);
  return cache;
}

/** Una fila cualquiera. Cada consulta la traduce a su tipo propio al devolverla. */
export type Fila = Record<string, any>;
