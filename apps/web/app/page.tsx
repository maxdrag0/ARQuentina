import { Suspense } from 'react';
import Link from 'next/link';
import { SignInButton, SignUpButton, UserButton } from '@clerk/nextjs';
import { obrasDe, type ObraEnLista } from '@arquentina/db';
import { formatear, nombreDelTipo } from '@arquentina/core';
import { BOTON, Pantalla, ROTULO, Vacio } from '@/components/ui';
import { usuarioActual } from '@/lib/sesion';

export default function Home() {
  return (
    <Suspense
      fallback={
        <Pantalla>
          <p className="text-[13px] text-apagado">Cargando…</p>
        </Pantalla>
      }
    >
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const usuario = await usuarioActual();

  if (!usuario) return <Entrada />;

  const obras = await obrasDe(usuario.id);

  return (
    <>
      <header className="sticky top-0 z-10 bg-tinta text-claro">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <span className="ancho-titulo text-[15px] font-bold">ARQuentina</span>
          {/*
            "Mi cuenta" va adentro del menú de la foto, que es donde se lo
            busca. Clerk maneja el nombre y el mail; el teléfono es nuestro.
          */}
          <UserButton>
            <UserButton.MenuItems>
              <UserButton.Link label="Mi teléfono" labelIcon={<span aria-hidden>☎</span>} href="/cuenta" />
            </UserButton.MenuItems>
          </UserButton>
        </div>
      </header>

      <Pantalla>
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="ancho-titulo text-[26px] font-semibold leading-none">Mis obras</h1>
            <p className="mt-1 text-xs text-apagado">Hola, {usuario.nombre}</p>
          </div>
          <Link href="/obras/nueva" className={`${BOTON.principal} shrink-0`}>
            Crear obra
          </Link>
        </div>

        {!usuario.telefonoOk && <FaltaElTelefono />}

        {obras.length === 0 ? (
          <Vacio
            accion={
              <Link href="/obras/nueva" className={BOTON.principal}>
                Crear una obra
              </Link>
            }
          >
            Todavía no tenés ninguna obra. Creá la primera con su dirección y su presupuesto, e
            invitá a quienes trabajen en ella.
          </Vacio>
        ) : (
          <ul className="mt-5 space-y-2.5">
            {obras.map((o) => (
              <Tarjeta key={o.id} obra={o} />
            ))}
          </ul>
        )}
      </Pantalla>
    </>
  );
}

/* Lo primero que ve alguien que no entró todavía. */
function Entrada() {
  return (
    <Pantalla>
      <div className="py-14">
        <p className={ROTULO}>Seguimiento de obra</p>
        <h1 className="ancho-titulo mt-2 text-[34px] font-semibold leading-[1.05]">ARQuentina</h1>
        <p className="mt-3 max-w-xs text-sm leading-relaxed text-apagado">
          El dinero, las tareas y los materiales de una obra, claros para todos los que trabajan en
          ella.
        </p>
        <div className="mt-7 flex flex-wrap gap-2">
          <SignUpButton>
            <button className={BOTON.principal}>Crear una cuenta</button>
          </SignUpButton>
          <SignInButton>
            <button className={BOTON.secundario}>Entrar</button>
          </SignInButton>
        </div>
      </div>
    </Pantalla>
  );
}

/*
  El teléfono se carga después del registro y lo verifica el bot de WhatsApp.
  Hasta que no esté, esa persona no puede usar el bot: el aviso explica por qué
  conviene cargarlo, en vez de dejar un hueco sin explicación.
*/
function FaltaElTelefono() {
  /*
    Es un link y no un cartel. Avisar que falta algo sin dar el lugar donde
    cargarlo es mandar a la persona a buscarlo: eso era exactamente lo que
    pasaba, porque la pantalla de la cuenta no existía.
  */
  return (
    <Link
      href="/cuenta"
      className="mt-5 block rounded-md border border-oro-suave bg-papel-oro px-3 py-2.5 transition-colors hover:border-oro"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-[13px] font-semibold text-oro">Te falta cargar tu teléfono</p>
        <span aria-hidden className="shrink-0 text-sm leading-none text-oro">›</span>
      </div>
      <p className="mt-0.5 text-xs leading-relaxed text-apagado">
        Sin un número verificado por WhatsApp no vas a poder cargar gastos ni pedir tareas por
        mensaje. Cargalo acá.
      </p>
    </Link>
  );
}

function Tarjeta({ obra }: { obra: ObraEnLista }) {
  const faltan = obra.tareasPendientes + obra.materialesPendientes;

  return (
    <li>
      {/*
        La raya de oro a la izquierda es de los mockups: a lo largo de una lista
        da un borde que se sigue con el ojo sin pesar como un título.
      */}
      <Link
        href={`/obras/${obra.id}`}
        className="block rounded-md border border-linea border-l-[3px] border-l-oro bg-papel px-4 py-3.5 transition-colors hover:border-l-oro-vivo"
      >
        <div className="flex items-start justify-between gap-2">
          <h2 className="ancho-titulo min-w-0 text-[17px] font-semibold">{obra.nombre}</h2>
          <span className="shrink-0 rounded-xs border border-linea px-1.5 py-0.5 text-[10px] font-semibold text-apagado">
            {nombreDelTipo(obra.tipo)}
          </span>
        </div>
        <p className="mt-0.5 text-xs text-apagado">
          {obra.direccion} · {obra.ciudad}
        </p>

        {/*
          Los saldos van uno debajo del otro, cada moneda por su lado y sin
          total combinado. Apilados porque al ponerlos al lado se salían de la
          tarjeta, y del mismo tamaño porque los dólares valen tanto como los
          pesos: las dos cosas las pidió Max mirando las vistas.

          `saldo` viene como texto de un numeric(16,2): la suma ya la hizo
          Postgres, que es exacta. Acá solo se formatea. Nunca se hace
          aritmética de plata en JavaScript.
        */}
        {obra.saldos.length > 0 && (
          <dl className="mt-3">
            {obra.saldos.map((s, i) => (
              <div
                key={s.moneda}
                className={i > 0 ? 'mt-1.5 border-t border-linea-suave pt-1.5' : ''}
              >
                <dt className={ROTULO}>{s.moneda} disponibles</dt>
                <dd className={`ancho-cifra text-[21px] font-semibold tabular-nums ${colorDeSaldo(s.saldo, i)}`}>
                  {formatear(Number(s.saldo), s.moneda, { pais: obra.pais })}
                </dd>
              </div>
            ))}
          </dl>
        )}

        <div className="mt-3 flex items-center justify-between gap-3 border-t border-linea-suave pt-2 text-xs">
          <span className="text-apagado">
            {faltan === 0 ? 'No falta nada anotado' : `${faltan} pendientes`}
          </span>
          {obra.esAdmin && <span className="shrink-0 font-semibold text-oro">Administrás</span>}
        </div>
      </Link>
    </li>
  );
}

/*
  En rojo cuando está en negativo. En una obra se paga igual y después entra la
  plata, así que el negativo es normal — pero tiene que verse de un vistazo, no
  leyendo el signo. En positivo, la moneda principal va en oro y la segunda en
  verde, como en los mockups: dos monedas del mismo color se confunden de reojo.
*/
function colorDeSaldo(saldo: string, posicion: number): string {
  if (Number(saldo) < 0) return 'text-ladrillo';
  return posicion === 0 ? 'text-oro' : 'text-verde';
}
