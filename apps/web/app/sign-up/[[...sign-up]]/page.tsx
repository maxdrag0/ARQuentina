import { SignUp } from '@clerk/nextjs';
import { Suspense } from 'react';
import Link from 'next/link';

export default function Pagina() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-5 px-4 py-10">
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
        {/* Los colores de Clerk se atan a la paleta para que la pantalla de
            Crear una cuenta no se sienta de otra aplicación. */}
        <SignUp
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

      <Link href="/" className="text-xs text-apagado underline underline-offset-2 hover:text-tinta">
        Volver a ARQuentina
      </Link>
    </div>
  );
}
