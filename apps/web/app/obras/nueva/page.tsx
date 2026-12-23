import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { limitesDe, puedeCrearObra } from '@arquentina/core';
import { cuantasAdministra } from '@arquentina/db';
import { usuarioActual } from '@/lib/sesion';
import { Formulario } from './formulario';

export default function NuevaObra() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6 sm:py-10">
      <Suspense fallback={<p className="text-sm text-neutral-500">Cargando…</p>}>
        <Contenido />
      </Suspense>
    </main>
  );
}

async function Contenido() {
  const usuario = await usuarioActual();
  if (!usuario) redirect('/sign-in');

  /*
    El mismo chequeo que hace la acción al guardar. Acá es para no mostrar un
    formulario que va a fallar; el que de verdad protege es el del servidor.
  */
  const puede = puedeCrearObra(
    limitesDe(usuario, new Date()),
    await cuantasAdministra(usuario.id),
  );

  return (
    <>
      <Link href="/" className="text-sm text-neutral-600 dark:text-neutral-400">
        ← Mis obras
      </Link>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight">Una obra nueva</h1>
      <p className="mt-2 text-neutral-600 dark:text-neutral-400">
        Vos la administrás. Después invitás a quienes trabajen en ella.
      </p>

      {puede.ok ? (
        <Formulario paisInicial="AR" />
      ) : (
        <p className="mt-8 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm dark:border-amber-900 dark:bg-amber-950">
          {puede.mensaje}
        </p>
      )}
    </>
  );
}
