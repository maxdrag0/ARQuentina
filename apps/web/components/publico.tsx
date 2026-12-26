import { Suspense } from 'react';
import Link from 'next/link';
import { SignInButton } from '@clerk/nextjs';
import { usuarioActual } from '@/lib/sesion';

/*
  Lo que comparten las pantallas públicas: la home y los planes.

  Estaba todo adentro de la home hasta que hubo una segunda página. Dos copias
  del encabezado duran hasta el primer cambio: alguien toca una, nadie se
  acuerda de la otra, y el sitio queda con dos barras distintas según por dónde
  entrás.
*/

/** El ancho de todo: una columna, como la app. */
export const COLUMNA = 'mx-auto w-full max-w-3xl px-4 sm:px-6';

export function Encabezado() {
  return (
    <header className="sticky top-0 z-10 bg-tinta text-claro">
      <div className={`${COLUMNA} flex items-center justify-between gap-3 py-3`}>
        <Link href="/" className="ancho-titulo text-[15px] font-bold">
          ARQuentina
        </Link>
        {/*
          El botón depende de si hay sesión, que es dato del pedido. Va adentro
          de Suspense para que el resto de la página siga siendo estática y
          salga del borde sin esperar a nadie.
        */}
        <Suspense fallback={<span className="h-9 w-20" />}>
          <BotonDeEntrada />
        </Suspense>
      </div>
    </header>
  );
}

async function BotonDeEntrada() {
  const usuario = await usuarioActual();

  if (usuario) {
    return (
      <Link
        href="/obras"
        className="rounded-md bg-claro px-3 py-1.5 text-[13px] font-semibold text-tinta transition-colors hover:bg-white"
      >
        Mis obras
      </Link>
    );
  }

  return (
    <SignInButton forceRedirectUrl="/obras">
      <button className="rounded-md border border-apagado-claro px-3 py-1.5 text-[13px] font-semibold text-claro transition-colors hover:border-claro">
        Entrar
      </button>
    </SignInButton>
  );
}

export function Pie() {
  return (
    <footer className="border-t border-linea">
      <div
        className={`${COLUMNA} flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-6 text-xs text-apagado`}
      >
        <span>ARQuentina · Hecho por &lt; MAD &gt;</span>
        <span>Los montos se muestran con el país de cada obra.</span>
        {/*
          El único lugar desde donde se llega a los planes. En el cuerpo de la
          home no va: quien entra por primera vez quiere saber qué hace la app,
          no cuánto cuesta, y el límite se explica solo cuando alguien lo toca.
        */}
        <Link href="/planes" className="font-semibold underline underline-offset-2 hover:text-tinta">
          Planes
        </Link>
      </div>
    </footer>
  );
}
