/*
  Las piezas que comparten todas las pantallas.

  Existe por una razón práctica: cuando varias personas —o varios agentes—
  escriben pantallas distintas al mismo tiempo, cada uno inventa su propio
  botón y la app termina con cuatro grises que casi coinciden. Acá están los
  estilos una vez.

  Las medidas salen de los mockups originales, no de lo que viene por defecto:
  rótulos de 10 y 11 px, textos de 13 y 14, esquinas de 3 px, botones de 36 px
  de alto. La app es una planilla de obra y tiene que leerse como tal: densa,
  chica, sin aire de sobra. Los colores viven en `globals.css`.

  Todo es mobile first: los estilos base son los del celular y `sm:` agrega
  cuando hay lugar.
*/

import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';

/*
  36 px de alto.

  La recomendación de Apple son 44 y la primera versión los usaba, pero en la
  pantalla llena se veían enormes: tres filtros de 44 px arriba de una lista de
  filas de 48 ocupaban media pantalla para no decir nada. Los 44 se conservan
  donde el dedo de verdad importa —la fila entera de una tarea, el botón
  grande, los campos del formulario—; lo secundario baja a 36, que sigue siendo
  cómodo porque alrededor hay separación.
*/
const BOTON_BASE =
  'inline-flex items-center justify-center gap-2 rounded-md px-3.5 min-h-9 ' +
  'text-[13px] font-semibold transition-colors disabled:opacity-50 ' +
  'disabled:cursor-not-allowed';

export const BOTON = {
  principal: `${BOTON_BASE} bg-tinta text-claro hover:bg-tinta/90`,
  secundario: `${BOTON_BASE} bg-papel border border-linea text-apagado hover:border-apagado/40 hover:text-tinta`,
  /* Para eliminar. Rojo solo en el texto: un botón rojo entero se toca sin querer. */
  peligro: `${BOTON_BASE} bg-papel border border-linea text-ladrillo hover:bg-ladrillo/5`,
  /*
    El botón de abajo de todo, el que se toca parado en la obra: ancho entero y
    44 px. Es la única acción de la pantalla que vale el tamaño.
  */
  grande:
    'flex w-full items-center justify-center gap-2 rounded-md bg-tinta px-4 min-h-11 ' +
    'text-[15px] font-semibold text-claro transition-colors hover:bg-tinta/90 ' +
    'disabled:opacity-50 disabled:cursor-not-allowed',
  /* Un cuadradito para un ícono solo: la ✕ de eliminar, por ejemplo. */
  icono:
    'inline-flex size-8 shrink-0 items-center justify-center rounded-md ' +
    'text-apagado transition-colors hover:bg-tinta/5 hover:text-ladrillo',
};

/*
  Los filtros de una lista. Pastillas chicas, no botones: son para mirar, no
  la acción de la pantalla, y en los mockups pesan la mitad que todo lo demás.
  El elegido se pinta de oro suave, que se ve de reojo sin gritar.
*/
export function FILTRO(activo: boolean) {
  return (
    'rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ' +
    (activo
      ? 'border-oro bg-oro-suave text-tinta'
      : 'border-linea bg-transparent text-apagado hover:border-apagado/40')
  );
}

/*
  16 px en el celular, y no es gusto: con menos de 16, iOS hace zoom solo al
  tocar el campo y la pantalla queda corrida. `sm:text-[13px]` lo achica recién
  en la compu, donde no pasa.
*/
export const CAMPO =
  'mt-1 w-full rounded-md border border-linea bg-papel px-3 py-2.5 text-base ' +
  'text-tinta outline-none transition-colors placeholder:text-apagado-claro ' +
  'focus:border-oro sm:py-2 sm:text-[13px]';

export const ETIQUETA = 'block text-xs font-semibold text-apagado';

export const APAGADO = 'text-apagado';

/* Un rótulo: "ARS", "Pendientes", lo que nombra un número sin ser el número. */
export const ROTULO = 'ancho-rotulo text-[10px] font-semibold uppercase tracking-wide text-apagado';

/*
  La barra de arriba. Tinta llena, como en los mockups: le da piso a la app y
  separa lo que es navegación de lo que es la obra.
*/
export function Barra({
  titulo,
  bajada,
  volverA,
  volverTexto,
  accion,
}: {
  titulo: string;
  bajada?: string;
  volverA?: ComponentProps<typeof Link>['href'];
  volverTexto?: string;
  accion?: ReactNode;
}) {
  return (
    <header className="sticky top-0 z-10 bg-tinta text-claro">
      <div className="mx-auto flex w-full max-w-3xl items-center gap-3 px-4 py-3 sm:px-6">
        {volverA && (
          <Link
            href={volverA}
            aria-label={volverTexto ?? 'Volver'}
            className="-ml-1 flex size-8 shrink-0 items-center justify-center rounded-md text-claro transition-colors hover:bg-claro/10"
          >
            <span aria-hidden className="text-lg leading-none">‹</span>
          </Link>
        )}
        <div className="min-w-0 flex-1">
          <p className="ancho-titulo truncate text-[15px] font-semibold">{titulo}</p>
          {bajada && <p className="truncate text-[11px] text-apagado-claro">{bajada}</p>}
        </div>
        {accion && <div className="flex shrink-0 items-center gap-2">{accion}</div>}
      </div>
    </header>
  );
}

/* El cuerpo de una pantalla: el ancho y los márgenes, una sola vez. */
export function Pantalla({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-16 pt-5 sm:px-6 sm:pt-6">
      {children}
    </main>
  );
}

/* Una tarjeta de papel sobre el fondo. */
export function Tarjeta({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-md border border-linea bg-papel ${className}`}>{children}</div>
  );
}

/*
  El encabezado de un rubro dentro de una lista. Oro, chico y ancho angosto,
  como en los diseños: nombra el gremio sin competir con las tareas.
*/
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
    <section className="mt-5 first:mt-4">
      <div className="flex items-baseline justify-between gap-3 px-0.5 pb-1.5">
        <h2 className="ancho-rotulo text-xs font-bold text-oro">{titulo}</h2>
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
    <div className="mt-4 rounded-md border border-dashed border-linea px-4 py-8 text-center">
      <p className="text-[13px] text-apagado">{children}</p>
      {accion && <div className="mt-4 flex justify-center">{accion}</div>}
    </div>
  );
}

/* Un aviso, no un error: algo que mirar antes de confirmar. */
export function Aviso({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-md border border-oro-suave bg-papel-oro px-3 py-2 text-[13px] leading-snug text-oro">
      {children}
    </p>
  );
}

export function Error_({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="rounded-md border border-ladrillo/25 bg-ladrillo/5 px-3 py-2 text-[13px] leading-snug text-ladrillo"
    >
      {children}
    </p>
  );
}

export function Volver({ href, children }: { href: ComponentProps<typeof Link>['href']; children: ReactNode }) {
  return (
    <Link href={href} className="text-xs font-semibold text-apagado hover:text-tinta">
      ← {children}
    </Link>
  );
}

/*
  Las pestañas de una obra. Van en todas sus pantallas para que se pueda saltar
  entre la caja, las tareas y los materiales sin volver atrás: en el celular,
  "volver" es
  un paso que se siente.

  Control segmentado y no subrayados, como en los mockups: las tres opciones se
  ven juntas y se entiende que son el mismo grupo.
*/
export function Pestanias({
  obraId,
  activa,
  comoSoporte = false,
}: {
  obraId: string;
  activa: 'obra' | 'tareas' | 'materiales' | 'gente';
  /** Lo mira soporte y no alguien de la obra. Arriba de las solapas va el aviso. */
  comoSoporte?: boolean;
}) {
  const solapas = [
    { id: 'obra', nombre: 'Caja', href: `/obras/${obraId}` },
    { id: 'tareas', nombre: 'Tareas', href: `/obras/${obraId}/tareas` },
    { id: 'materiales', nombre: 'Materiales', href: `/obras/${obraId}/materiales` },
    { id: 'gente', nombre: 'Gente', href: `/obras/${obraId}/gente` },
  ] as const;

  /*
    Cuatro solapas entran a 375 px con el texto en 12 px: "Materiales" es la
    larga y mide unos 66 px sobre los 79 que le tocan. En 13 no entraba y caia
    en dos renglones.
  */
  /*
    El aviso va acá y no en cada pantalla porque las cuatro ya ponen las
    solapas. Pegado a ellas, además, se ve en el único lugar donde siempre se
    mira: justo antes de tocar algo.
  */
  return (
    <>
      {comoSoporte && <AvisoDeSoporte />}
      <nav className="flex gap-1">
      {solapas.map((s) => (
        <Link
          key={s.id}
          href={s.href}
          aria-current={s.id === activa ? 'page' : undefined}
          className={
            'flex-1 rounded-md border py-2 text-center text-xs font-semibold transition-colors sm:text-[13px] ' +
            (s.id === activa
              ? 'border-tinta bg-tinta text-claro'
              : 'border-linea bg-papel text-apagado hover:text-tinta')
          }
        >
          {s.nombre}
        </Link>
      ))}
      </nav>
    </>
  );
}

/*
  Que estás en la obra de otro.

  Soporte entra con todos los permisos de un administrador, así que esto no es
  decoración: una obra ajena se parece bastante a la propia, y lo que se cargue
  acá por distracción le aparece al cliente en su libro, firmado con tu nombre.
*/
function AvisoDeSoporte() {
  return (
    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-md border border-ladrillo/40 bg-ladrillo/5 px-3 py-2">
      <p className="text-[11px] font-semibold leading-relaxed text-ladrillo">
        Obra de otra persona. Entraste como soporte y escribís como administrador.
      </p>
      <Link
        href="/soporte/obras"
        className="text-[11px] font-semibold text-apagado underline underline-offset-2 hover:text-tinta"
      >
        Volver al panel
      </Link>
    </div>
  );
}
