/*
  Las piezas que comparten todas las pantallas.

  Existe por una razón práctica: cuando varias personas —o varios agentes—
  escriben pantallas distintas al mismo tiempo, cada uno inventa su propio
  botón y la app termina con cuatro grises que casi coinciden. Acá están los
  estilos una vez.

  No es un sistema de diseño. Es el mínimo para que las pantallas se parezcan
  entre sí, y chico a propósito para que se lea de una sentada.

  Todo es mobile first: los estilos base son los del celular y `sm:` agrega
  cuando hay lugar.
*/

import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';

/*
  44 px de alto mínimo en el celular. Es la medida que recomienda Apple para
  algo que se toca con el dedo, y acá importa de verdad: esto se usa parado en
  una obra, con guantes, con el sol de frente.
*/
const BOTON_BASE =
  'inline-flex items-center justify-center gap-2 rounded-md px-4 min-h-11 ' +
  'text-base font-medium transition-colors disabled:opacity-50 ' +
  'disabled:cursor-not-allowed sm:min-h-9 sm:text-sm';

export const BOTON = {
  principal:
    `${BOTON_BASE} bg-neutral-900 text-white hover:bg-neutral-800 ` +
    'dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200',
  secundario:
    `${BOTON_BASE} border border-neutral-300 hover:bg-neutral-100 ` +
    'dark:border-neutral-700 dark:hover:bg-neutral-800',
  /* Para eliminar. Rojo solo en el texto: un botón rojo entero se toca sin querer. */
  peligro:
    `${BOTON_BASE} border border-neutral-300 text-red-700 hover:bg-red-50 ` +
    'dark:border-neutral-700 dark:text-red-400 dark:hover:bg-red-950/40',
};

/*
  16 px en el celular, y no es gusto: con menos de 16, iOS hace zoom solo al
  tocar el campo y la pantalla queda corrida. `sm:text-sm` lo achica recién en
  la compu, donde no pasa.
*/
export const CAMPO =
  'mt-1.5 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2.5 ' +
  'text-base outline-none focus:border-neutral-900 sm:py-2 sm:text-sm ' +
  'dark:border-neutral-700 dark:focus:border-neutral-300';

export const ETIQUETA = 'block text-sm font-medium';

export const APAGADO = 'text-neutral-500 dark:text-neutral-400';

export function Seccion({
  titulo,
  children,
  accion,
}: {
  titulo: string;
  children: ReactNode;
  accion?: ReactNode;
}) {
  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="font-medium">{titulo}</h2>
        {accion}
      </div>
      {children}
    </section>
  );
}

/*
  Lo que se ve cuando no hay nada todavía.

  Una lista vacía no es un error ni un estado neutro: es el momento donde la
  persona decide si la app sirve. Dice qué poner y da el botón para ponerlo.
*/
export function Vacio({ children, accion }: { children: ReactNode; accion?: ReactNode }) {
  return (
    <div className="mt-4 rounded-lg border border-dashed border-neutral-300 px-4 py-8 text-center dark:border-neutral-700">
      <p className={`text-sm ${APAGADO}`}>{children}</p>
      {accion && <div className="mt-4">{accion}</div>}
    </div>
  );
}

/* Un aviso, no un error: algo que mirar antes de confirmar. */
export function Aviso({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
      {children}
    </p>
  );
}

export function Error_({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-300">
      {children}
    </p>
  );
}

export function Volver({ href, children }: { href: ComponentProps<typeof Link>['href']; children: ReactNode }) {
  return (
    <Link href={href} className={`text-sm hover:underline ${APAGADO}`}>
      ← {children}
    </Link>
  );
}

/*
  Las pestañas de una obra. Van en todas sus pantallas para que se pueda saltar
  entre plata, tareas y materiales sin volver atrás: en el celular, "volver" es
  un paso que se siente.
*/
export function Pestanias({ obraId, activa }: { obraId: string; activa: 'obra' | 'tareas' | 'materiales' }) {
  const solapas = [
    { id: 'obra', nombre: 'Plata', href: `/obras/${obraId}` },
    { id: 'tareas', nombre: 'Tareas', href: `/obras/${obraId}/tareas` },
    { id: 'materiales', nombre: 'Materiales', href: `/obras/${obraId}/materiales` },
  ] as const;

  return (
    <nav className="mt-4 flex gap-1 border-b border-neutral-200 dark:border-neutral-800">
      {solapas.map((s) => (
        <Link
          key={s.id}
          href={s.href}
          aria-current={s.id === activa ? 'page' : undefined}
          className={
            'min-h-11 px-3 pt-2 text-sm font-medium sm:min-h-0 sm:pb-2 ' +
            (s.id === activa
              ? 'border-b-2 border-neutral-900 dark:border-neutral-100'
              : `border-b-2 border-transparent ${APAGADO} hover:text-neutral-900 dark:hover:text-neutral-100`)
          }
        >
          {s.nombre}
        </Link>
      ))}
    </nav>
  );
}
