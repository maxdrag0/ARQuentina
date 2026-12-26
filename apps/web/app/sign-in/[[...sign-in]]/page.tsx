import { SignIn } from '@clerk/nextjs';
import { Suspense } from 'react';
import Link from 'next/link';

/*
  Entra sin scroll.

  La pantalla medía más que la ventana en una notebook: el título arriba, la
  tarjeta de Clerk, y abajo otro link de volver que decía lo mismo que el de
  arriba. Se fue el de abajo, el alto va en `dvh` —que en el celular descuenta
  la barra del navegador, cosa que `vh` no hace— y el relleno se achica en
  pantallas bajas.

  `forceRedirectUrl` manda a Mis obras y no al home: quien acaba de entrar
  quiere ver sus obras, no leer de nuevo qué es ARQuentina.
*/
export default function Pagina() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 px-4 py-4 sm:gap-4 sm:py-6">
      {/* Clerk no pone salida: quien llegó por curiosidad quedaba encerrado
          en el login, con el botón de atrás del navegador como única opción. */}
      <Link
        href="/"
        className="ancho-titulo self-start text-[15px] font-bold text-tinta sm:self-center"
      >
        <span aria-hidden className="mr-1.5 font-normal text-apagado">←</span>
        ARQuentina
      </Link>
      <Suspense>
        {/* Los colores de Clerk se atan a la paleta para que no se sienta de
            otra aplicación. */}
        <SignIn
          forceRedirectUrl="/obras"
          signUpForceRedirectUrl="/obras"
          appearance={{
            variables: {
              colorPrimary: '#17252C',
              colorForeground: '#17252C',
              colorMutedForeground: '#5C6B70',
              colorBackground: '#FFFFFF',
              colorInput: '#FFFFFF',
              colorDanger: '#8E2F1C',
              borderRadius: '3px',
              fontFamily: 'var(--font-archivo), system-ui, sans-serif',
            },
          }}
        />
      </Suspense>
    </div>
  );
}
