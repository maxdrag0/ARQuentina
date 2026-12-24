'use client';

import { useState, useTransition } from 'react';
import { BOTON, Error_ } from '@/components/ui';
import { sumarme } from './acciones';

export function Aceptar({ token }: { token: string }) {
  const [error, setError] = useState<string | null>(null);
  const [yendo, empezar] = useTransition();

  return (
    <>
      {error && (
        <div className="mt-4">
          <Error_>{error}</Error_>
        </div>
      )}
      <button
        type="button"
        disabled={yendo}
        onClick={() =>
          empezar(async () => {
            setError(null);
            const r = await sumarme(token);
            /*
              Si salió bien no vuelve nada: la acción redirige a la obra desde
              el servidor. Acá solo se muestra lo que falló.
            */
            if (r?.error) setError(r.error);
          })
        }
        className={`${BOTON.grande} mt-5`}
      >
        {yendo ? 'Sumándote…' : 'Sumarme a la obra'}
      </button>
    </>
  );
}
