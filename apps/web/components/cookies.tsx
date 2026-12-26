'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { decidir } from '@/app/cookies/acciones';
import { BOTON } from '@/components/ui';
import type { Decision } from '@arquentina/core';

/*
  El cartel de cookies.

  Dos cosas que casi ningún cartel hace y este sí:

  Los dos botones son iguales. El de aceptar no es más grande ni más lindo que
  el de rechazar. Un cartel donde decir que no cuesta tres toques más que decir
  que sí no está pidiendo permiso, está cansando a la gente hasta que ceda.

  Y dice qué guarda cada cosa, en castellano y en una línea. "Mejoramos tu
  experiencia" no es información: no se puede decidir sobre algo que no se
  entiende.

  Aparece solo si no hay respuesta todavía. Quien ya contestó no lo vuelve a
  ver, y puede cambiar de idea desde su cuenta.
*/
export function Cookies({ yaContesto }: { yaContesto: boolean }) {
  const [cerrado, setCerrado] = useState(false);
  const [pendiente, arrancar] = useTransition();
  const cartel = useRef<HTMLDivElement>(null);

  /*
    Mientras el cartel está, el contenido se corre para arriba lo que el
    cartel mide.

    Está fijo abajo, así que sin esto tapa el final de la pantalla: en el
    celular eso son más de 200 px, y en la pantalla de entrar justo tapaba el
    formulario de Clerk. No se usa una altura fija porque el texto ocupa
    distinto según el ancho; se mide el cartel y listo.
  */
  const visible = !yaContesto && !cerrado;
  useEffect(() => {
    if (!visible) return;

    const medir = () => {
      const alto = cartel.current?.offsetHeight ?? 0;
      document.body.style.paddingBottom = `${alto}px`;
    };
    medir();

    window.addEventListener('resize', medir);
    return () => {
      window.removeEventListener('resize', medir);
      document.body.style.paddingBottom = '';
    };
  }, [visible]);

  if (!visible) return null;

  const contestar = (eleccion: Decision) => {
    /*
      Se cierra en el acto y se guarda de fondo. Esperar al servidor para
      sacar un cartel que ya se respondió deja la pantalla trabada por algo
      que a la persona no le importa.
    */
    setCerrado(true);
    arrancar(() => {
      void decidir(eleccion);
    });
  };

  return (
    <div
      ref={cartel}
      role="dialog"
      aria-label="Cookies"
      /*
        Fijo abajo: es donde no tapa el contenido de la pantalla. En el celular
        va al ancho entero; en pantallas grandes se corre a la izquierda y no
        ocupa todo, que si no parece un error del sitio.
      */
      className="fixed inset-x-0 bottom-0 z-50 border-t border-linea bg-papel px-4 py-3.5 shadow-[0_-2px_12px_rgba(23,37,44,0.08)] sm:inset-x-auto sm:bottom-4 sm:left-4 sm:max-w-sm sm:rounded-md sm:border"
    >
      <p className="ancho-titulo text-[15px] font-bold">Cookies</p>

      <p className="mt-1.5 text-[13px] leading-relaxed text-apagado">
        Para mantenerte con la sesión abierta usamos cookies que no se pueden
        desactivar. Aparte podemos guardar cómo dejaste cada pantalla —el filtro de
        tareas, el de materiales, si estabas mirando los movimientos anulados— para
        que al volver esté como la dejaste.
      </p>

      <p className="mt-1.5 text-[13px] leading-relaxed text-apagado">
        No hay publicidad ni analítica. No le pasamos nada a nadie.
      </p>

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => contestar('todas')}
          disabled={pendiente}
          className={`${BOTON.principal} min-h-11 flex-1`}
        >
          Aceptar
        </button>
        <button
          type="button"
          onClick={() => contestar('necesarias')}
          disabled={pendiente}
          className={`${BOTON.secundario} min-h-11 flex-1`}
        >
          Solo las necesarias
        </button>
      </div>
    </div>
  );
}
