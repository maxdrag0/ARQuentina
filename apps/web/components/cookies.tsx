'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { decidir } from '@/app/cookies/acciones';
import { BOTON } from '@/components/ui';
import type { Decision } from '@arquentina/core';

/*
  El cartel de cookies.

  Dos renglones y dos botones del mismo tamaño. El detalle —qué guarda cada
  cookie, cuánto dura, cómo se cambia— está en /cookies, a un toque: quien
  quiere saber entra, y al resto no se le tapa media pantalla con un texto
  que no va a leer.

  Los botones son iguales a propósito. Uno donde decir que no cuesta tres
  toques más que decir que sí no está pidiendo permiso.
*/
export function Cookies({ yaContesto }: { yaContesto: boolean }) {
  const [cerrado, setCerrado] = useState(false);
  const [pendiente, arrancar] = useTransition();
  const cartel = useRef<HTMLDivElement>(null);

  const visible = !yaContesto && !cerrado;

  /*
    Mientras el cartel está, el contenido se corre para arriba lo que mide.
    Sin esto tapaba el formulario de entrar. Se mide en vez de usar una altura
    fija porque el texto ocupa distinto según el ancho.
  */
  useEffect(() => {
    if (!visible) return;

    const medir = () => {
      document.body.style.paddingBottom = `${cartel.current?.offsetHeight ?? 0}px`;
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
    /* Se cierra en el acto y se guarda de fondo: esperar al servidor para
       sacar un cartel ya contestado traba la pantalla por nada. */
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
      className="fixed inset-x-0 bottom-0 z-50 border-t border-linea bg-papel px-4 py-3 shadow-[0_-2px_12px_rgba(23,37,44,0.08)] sm:inset-x-auto sm:bottom-4 sm:left-4 sm:max-w-sm sm:rounded-md sm:border"
    >
      <p className="text-[13px] leading-relaxed">
        Usamos cookies para mantenerte con la sesión abierta y recordar cómo dejaste cada pantalla.{' '}
        <Link href="/cookies" className="text-oro underline underline-offset-2">
          Cuáles son
        </Link>
      </p>

      <div className="mt-2.5 flex gap-2">
        <button
          type="button"
          onClick={() => contestar('todas')}
          disabled={pendiente}
          className={`${BOTON.principal} min-h-10 flex-1`}
        >
          Aceptar
        </button>
        <button
          type="button"
          onClick={() => contestar('necesarias')}
          disabled={pendiente}
          className={`${BOTON.secundario} min-h-10 flex-1`}
        >
          Solo las necesarias
        </button>
      </div>
    </div>
  );
}
