import { Suspense } from 'react';
import Link from 'next/link';
import { SignInButton, SignUpButton, UserButton } from '@clerk/nextjs';
import { obrasDe, type ObraEnLista } from '@arquentina/db';
import { formatear } from '@arquentina/core';
import { usuarioActual } from '@/lib/sesion';

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <Suspense fallback={<Cargando />}>
        <Contenido />
      </Suspense>
    </main>
  );
}

function Cargando() {
  return <p className="text-sm text-neutral-500">Cargando…</p>;
}

async function Contenido() {
  const usuario = await usuarioActual();

  if (!usuario) {
    return (
      <div className="py-16">
        <h1 className="text-3xl font-semibold tracking-tight">ARQuentina</h1>
        <p className="mt-3 max-w-md text-neutral-600 dark:text-neutral-400">
          Seguimiento de obra, claro para todos los que trabajan en ella.
        </p>
        <div className="mt-8 flex gap-3">
          <SignUpButton>
            <button className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white dark:bg-white dark:text-neutral-900">
              Crear una cuenta
            </button>
          </SignUpButton>
          <SignInButton>
            <button className="rounded-md border border-neutral-300 px-4 py-2 text-sm font-medium dark:border-neutral-700">
              Entrar
            </button>
          </SignInButton>
        </div>
      </div>
    );
  }

  const obras = await obrasDe(usuario.id);

  return (
    <>
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Mis obras</h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Hola, {usuario.nombre}
          </p>
        </div>
        <UserButton />
      </header>

      {!usuario.telefonoOk && <FaltaElTelefono />}

      <section className="mt-8">
        {obras.length === 0 ? <SinObras /> : (
          <ul className="space-y-3">
            {obras.map((o) => <Tarjeta key={o.id} obra={o} />)}
          </ul>
        )}
      </section>
    </>
  );
}

/*
  El teléfono se carga después del registro y lo verifica el bot de WhatsApp.
  Hasta que no esté, esa persona no puede usar el bot: el aviso explica por qué
  conviene cargarlo, en vez de dejar un hueco sin explicación.
*/
function FaltaElTelefono() {
  return (
    <div className="mt-6 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm dark:border-amber-900 dark:bg-amber-950">
      <p className="font-medium">Te falta cargar tu teléfono</p>
      <p className="mt-1 text-neutral-700 dark:text-neutral-300">
        Sin un número verificado por WhatsApp no vas a poder cargar gastos ni
        pedir tareas por mensaje.
      </p>
    </div>
  );
}

function SinObras() {
  return (
    <div className="rounded-lg border border-dashed border-neutral-300 px-6 py-12 text-center dark:border-neutral-700">
      <p className="font-medium">Todavía no tenés ninguna obra</p>
      <p className="mx-auto mt-2 max-w-sm text-sm text-neutral-600 dark:text-neutral-400">
        Creá la primera con su dirección y su presupuesto, e invitá a quienes
        trabajen en ella.
      </p>
      <Link
        href="/obras/nueva"
        className="mt-6 inline-block rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white dark:bg-white dark:text-neutral-900"
      >
        Crear una obra
      </Link>
    </div>
  );
}

function Tarjeta({ obra }: { obra: ObraEnLista }) {
  return (
    <li className="rounded-lg border border-neutral-200 dark:border-neutral-800">
      <Link href={`/obras/${obra.id}`} className="block px-4 py-4 sm:px-5">
        {/*
          El cartel va debajo en el celular. Al lado, y con shrink-0, le come
          el ancho justo a lo que importa, que es el nombre de la obra.
        */}
        <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
          <h2 className="font-medium">{obra.nombre}</h2>
          {obra.esAdmin && (
            <span className="text-xs text-neutral-500 sm:shrink-0">
              Administrás esta obra
            </span>
          )}
        </div>
        <p className="mt-0.5 text-sm text-neutral-600 dark:text-neutral-400">
          {obra.direccion}, {obra.ciudad}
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
        <dl className="mt-4 space-y-1">
          {obra.saldos.map((s) => (
            <div key={s.moneda} className="flex items-baseline gap-2">
              <dt className="text-xs uppercase tracking-wide text-neutral-500">
                {s.moneda}
              </dt>
              <dd className="font-mono text-lg tabular-nums">
                {formatear(Number(s.saldo), s.moneda, { pais: obra.pais })}
              </dd>
            </div>
          ))}
        </dl>

        <p className="mt-3 text-sm text-neutral-600 dark:text-neutral-400">
          {obra.tareasPendientes === 0 && obra.tareasHechas === 0
            ? 'Sin tareas todavía'
            : `${obra.tareasPendientes} pendientes · ${obra.tareasHechas} hechas`}
        </p>
      </Link>
    </li>
  );
}
