import { Suspense } from 'react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { materialesDe, obraPara, rubrosPara } from '@arquentina/db';
import { Barra, Pantalla, Pestanias } from '@/components/ui';
import { usuarioActual } from '@/lib/sesion';
import { Formulario } from './formulario';
import { Lista } from './lista';

export default function Materiales({ params }: PageProps<'/obras/[id]/materiales'>) {
  return (
    <Suspense
      fallback={
        <Pantalla>
          <p className="text-[13px] text-apagado">Cargando…</p>
        </Pantalla>
      }
    >
      <Contenido params={params} />
    </Suspense>
  );
}

async function Contenido({
  params,
}: {
  params: PageProps<'/obras/[id]/materiales'>['params'];
}) {
  const { id } = await params;
  const usuario = await usuarioActual();
  if (!usuario) redirect('/sign-in');

  /*
    `obraPara` devuelve null tanto si la obra no existe como si quien pregunta
    no es miembro, y las dos cosas terminan en la misma pantalla. A alguien que
    no tiene nada que ver no se le confirma ni que la obra existe.
  */
  const obra = await obraPara(id, usuario.id);
  if (!obra) notFound();

  /*
    Los rubros los pide solo un administrador: son para el selector del
    formulario, y quien solo mira no lo ve. Un viaje a la base menos en una
    pantalla que se abre parado en el corralón.
  */
  const [materiales, rubros] = await Promise.all([
    materialesDe(obra.id),
    obra.esAdmin ? rubrosPara(obra.id) : Promise.resolve([]),
  ]);

  return (
    <>
      <Barra
        titulo={obra.nombre}
        bajada={`${obra.direccion}, ${obra.ciudad}`}
        volverA="/"
        volverTexto="Mis obras"
      />

      <Pantalla>
        <Pestanias obraId={obra.id} activa="materiales" comoSoporte={obra.comoSoporte} />

        {/* La pantalla esconde lo que no se puede hacer; la acción lo rechaza igual. */}
        {obra.esAdmin ? (
          <>
            <Formulario obraId={obra.id} rubros={rubros} />

            {/*
              El atajo a importar va al lado del formulario de a uno, no
              escondido en un menú: cargar veinte materiales de a uno es el
              trabajo que esta pantalla existe para evitar, y quien llega con
              la lista en la mano tiene que verlo sin buscarlo.
            */}
            <Link
              href={`/obras/${obra.id}/materiales/importar`}
              className="mt-2 flex items-center justify-between gap-2 rounded-md border border-dashed border-linea bg-papel px-3 py-2.5 transition-colors hover:border-oro hover:bg-papel-oro"
            >
              <span className="text-[13px] font-semibold">Pegar una lista o subir un Excel</span>
              <span aria-hidden className="shrink-0 text-sm leading-none text-oro">›</span>
            </Link>
          </>
        ) : (
          <p className="mt-4 text-xs text-apagado">
            La lista la arma quien administra la obra. Vos la ves entera.
          </p>
        )}

        <Lista obraId={obra.id} materiales={materiales} esAdmin={obra.esAdmin} />
      </Pantalla>
    </>
  );
}
