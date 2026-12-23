import { Suspense } from 'react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { diaEn } from '@arquentina/core';
import { obraPara, rubrosPara } from '@arquentina/db';
import { usuarioActual } from '@/lib/sesion';
import { Formulario } from './formulario';

export default function NuevoMovimiento({ params }: PageProps<'/obras/[id]/movimiento'>) {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6 sm:py-10">
      <Suspense fallback={<p className="text-sm text-neutral-500">Cargando…</p>}>
        <Contenido params={params} />
      </Suspense>
    </main>
  );
}

async function Contenido({
  params,
}: {
  params: PageProps<'/obras/[id]/movimiento'>['params'];
}) {
  const { id } = await params;
  const usuario = await usuarioActual();
  if (!usuario) redirect('/sign-in');

  const obra = await obraPara(id, usuario.id);
  if (!obra) notFound();

  /*
    La pantalla esconde lo que no se puede hacer; la acción lo rechaza igual.
    Un miembro que arme el POST a mano choca con el mismo chequeo del otro lado.
  */
  if (!obra.esAdmin) {
    return (
      <>
        <Link href={`/obras/${id}`} className="text-sm text-neutral-600 dark:text-neutral-400">
          ← {obra.nombre}
        </Link>
        <p className="mt-6 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm dark:border-amber-900 dark:bg-amber-950">
          Solo los administradores de la obra pueden cargar movimientos.
        </p>
      </>
    );
  }

  const rubros = await rubrosPara(id);
  /*
    Hoy, para quien está en la obra, no para UTC.

    Antes decía que el huso "importaba poco acá". Importa: a las 21:30 en
    Argentina, toISOString() ya devuelve mañana, así que el formulario venía con
    la fecha del día siguiente puesta. Un gasto cargado de noche entraba al
    libro con fecha equivocada, y nadie iba a notarlo hasta no poder cerrar el
    mes contra el banco.
  */
  const hoy = diaEn(new Date(), obra.pais);

  return (
    <>
      <Link href={`/obras/${id}`} className="text-sm text-neutral-600 dark:text-neutral-400">
        ← {obra.nombre}
      </Link>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight">Cargar un movimiento</h1>

      <Formulario
        obraId={obra.id}
        principal={obra.monedaPrincipal}
        secundaria={obra.monedaSecundaria}
        rubros={rubros}
        hoy={hoy}
      />
    </>
  );
}
