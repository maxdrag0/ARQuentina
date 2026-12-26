'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { BOTON } from '@/components/ui';

/*
  El botón de obra nueva, uno solo.

  Arriba, al lado del título, mientras se lo ve. Cuando la lista es larga y el
  encabezado se fue para arriba, aparece el mismo botón flotando abajo a la
  derecha, con el signo solo: a esa altura ya se sabe qué hace, y una pastilla
  con texto taparía una obra entera.

  Se mira el botón de arriba con un IntersectionObserver y no la posición del
  scroll. Un número de píxeles fijo se equivoca en cuanto cambia el alto del
  encabezado —un aviso de teléfono faltante, un nombre largo que corta en dos
  renglones—, y acá la pregunta es exactamente "¿se ve el de arriba?".
*/
export function BotonNuevaObra() {
  const arriba = useRef<HTMLAnchorElement>(null);
  const [flotando, setFlotando] = useState(false);

  useEffect(() => {
    const nodo = arriba.current;
    if (!nodo || typeof IntersectionObserver === 'undefined') return;

    const observador = new IntersectionObserver(
      ([entrada]) => setFlotando(!entrada?.isIntersecting),
      /* Un poco de margen arriba: si no, el flotante parpadea justo cuando el
         de arriba se está yendo. */
      { rootMargin: '-8px 0px 0px 0px' },
    );
    observador.observe(nodo);
    return () => observador.disconnect();
  }, []);

  return (
    <>
      <Link ref={arriba} href="/obras/nueva" className={`${BOTON.principal} shrink-0`}>
        Nueva obra <span aria-hidden className="ml-0.5 font-normal">+</span>
      </Link>

      {flotando && (
        <Link
          href="/obras/nueva"
          aria-label="Nueva obra"
          className="fixed bottom-5 right-5 z-40 flex size-13 items-center justify-center rounded-full bg-tinta text-[26px] font-normal leading-none text-papel shadow-[0_2px_10px_rgba(23,37,44,0.25)] transition-transform hover:scale-105"
        >
          <span aria-hidden className="-mt-0.5">+</span>
        </Link>
      )}
    </>
  );
}
