import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';
import { materialesDe, obraPara, rubrosPara } from '@arquentina/db';
import { APAGADO, Pestanias, Seccion, Volver } from '@/components/ui';
import { usuarioActual } from '@/lib/sesion';
import { Formulario } from './formulario';
import { Lista } from './lista';

export default function Materiales({ params }: PageProps<'/obras/[id]/materiales'>) {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <Suspense fallback={<p className="text-sm text-neutral-500">Cargando…</p>}>
        <Contenido params={params} />
      </Suspense>
    </main>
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

  // Un solo viaje a la base para pintar la pantalla entera.
  const [materiales, rubros] = await Promise.all([materialesDe(obra.id), rubrosPara(obra.id)]);

  return (
    <>
      <Volver href="/">Mis obras</Volver>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight">{obra.nombre}</h1>
      <Pestanias obraId={obra.id} activa="materiales" />

      <Lista obraId={obra.id} materiales={materiales} esAdmin={obra.esAdmin} />

      {/* La pantalla esconde lo que no se puede hacer; la acción lo rechaza igual. */}
      {obra.esAdmin ? (
        <Seccion titulo="Agregar un material">
          <Formulario obraId={obra.id} rubros={rubros} />
        </Seccion>
      ) : (
        <p className={`mt-10 text-sm ${APAGADO}`}>
          La lista la arma quien administra la obra. Vos la ves entera.
        </p>
      )}
    </>
  );
}
