import { cookies } from 'next/headers';
import { COOKIE_DECISION } from '@arquentina/core';
import { Cookies } from '@/components/cookies';

/*
  Lee la cookie en el servidor y decide si el cartel va o no.

  Se hace acá y no en el navegador para que quien ya contestó no vea aparecer
  el cartel medio segundo y desaparecer. Leer una cookie vuelve dinámico al
  componente, así que va adentro de su propio `Suspense` en el layout: si
  estuviera suelto, volvería dinámica la página entera y se perdería el
  prerenderizado de la home, que es la que tiene que abrir rápido.
*/
export async function CartelDeCookies() {
  const tarro = await cookies();
  return <Cookies yaContesto={Boolean(tarro.get(COOKIE_DECISION)?.value)} />;
}
