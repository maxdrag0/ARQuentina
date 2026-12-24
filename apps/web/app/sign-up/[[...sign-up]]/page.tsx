import { SignUp } from '@clerk/nextjs';
import { Suspense } from 'react';

export default function Pagina() {
  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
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
    </div>
  );
}
