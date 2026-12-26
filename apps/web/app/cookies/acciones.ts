'use server';

import { cookies } from 'next/headers';
import {
  COOKIE_DECISION,
  COOKIE_PREFERENCIAS,
  DURACION,
  leerPreferencias,
  type Decision,
  type Preferencias,
} from '@arquentina/core';

/*
  `httpOnly: false` a propósito, y es la única cookie nuestra con esa marca.

  Estas las escribe y las lee también el navegador: el filtro de tareas lo
  cambia un botón, no una navegación. Y no hay nada adentro que importe si
  alguien lo lee —dice "pendientes" o "todas"—, así que esconderlas del
  JavaScript no protegería nada y obligaría a un viaje al servidor por cada
  toque de un filtro.

  `sameSite: 'lax'` y `secure` en producción, igual que cualquier otra.
*/
const RECETA = {
  httpOnly: false,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: DURACION,
} as const;

/** Lo que contestó la persona en el cartel. */
export async function decidir(eleccion: Decision): Promise<void> {
  const tarro = await cookies();
  tarro.set(COOKIE_DECISION, eleccion, RECETA);

  /*
    Decir que no borra lo que ya había. Si quedara ahí, "solo las necesarias"
    sería un botón que no hace nada, que es peor que no ofrecerlo.
  */
  if (eleccion === 'necesarias') tarro.delete(COOKIE_PREFERENCIAS);
}

/**
 * Guardar una preferencia.
 *
 * Si la persona no dijo que sí, no se guarda nada y no se avisa: la pantalla
 * sigue andando igual, que es justamente lo que hace que estas cookies sean
 * opcionales de verdad.
 */
export async function guardarPreferencia(cambio: Preferencias): Promise<void> {
  const tarro = await cookies();
  if (tarro.get(COOKIE_DECISION)?.value !== 'todas') return;

  const ahora = leerPreferencias(tarro.get(COOKIE_PREFERENCIAS)?.value);
  tarro.set(COOKIE_PREFERENCIAS, JSON.stringify({ ...ahora, ...cambio }), RECETA);
}

/** Para la pantalla de la cuenta: volver a preguntar. */
export async function olvidar(): Promise<void> {
  const tarro = await cookies();
  tarro.delete(COOKIE_DECISION);
  tarro.delete(COOKIE_PREFERENCIAS);
}
