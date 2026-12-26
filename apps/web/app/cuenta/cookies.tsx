'use client';

import { useState, useTransition } from 'react';
import { decidir, olvidar } from '@/app/cookies/acciones';
import { BOTON, ROTULO, Tarjeta } from '@/components/ui';
import type { Decision } from '@arquentina/core';

/*
  Cambiar de idea sobre las cookies.

  Un cartel que se contesta una vez y no se puede volver a tocar deja a la
  persona atada a un toque que dio apurada. Acá se ve qué eligió y se cambia
  sin tener que borrar nada del navegador.
*/
export function Cookies({ decision }: { decision: Decision | null }) {
  const [actual, setActual] = useState(decision);
  const [, arrancar] = useTransition();

  const cambiar = (nueva: Decision) => {
    setActual(nueva);
    arrancar(() => {
      void decidir(nueva);
    });
  };

  return (
    <Tarjeta className="mt-3 px-4 py-3.5">
      <p className={ROTULO}>Cookies</p>

      <p className="mt-1.5 text-[13px] leading-relaxed text-apagado">
        {actual === 'todas'
          ? 'Guardamos cómo dejaste cada pantalla: el filtro de tareas, el de materiales y si estabas viendo los movimientos anulados.'
          : 'Solo usamos las cookies de la sesión. Cada pantalla arranca como la primera vez.'}
      </p>

      <div className="mt-3 flex gap-2">
        {actual === 'todas' ? (
          <button
            type="button"
            onClick={() => cambiar('necesarias')}
            className={`${BOTON.secundario} min-h-10`}
          >
            Dejar solo las necesarias
          </button>
        ) : (
          <button
            type="button"
            onClick={() => cambiar('todas')}
            className={`${BOTON.secundario} min-h-10`}
          >
            Recordar cómo dejo cada pantalla
          </button>
        )}

        {actual && (
          <button
            type="button"
            onClick={() => {
              setActual(null);
              arrancar(() => {
                void olvidar();
              });
            }}
            className="text-[12px] text-apagado hover:underline"
          >
            Volver a preguntarme
          </button>
        )}
      </div>
    </Tarjeta>
  );
}
