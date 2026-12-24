import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';
import { obraPara, rubrosPara } from '@arquentina/db';
import { Barra, Pantalla } from '@/components/ui';
import { usuarioActual } from '@/lib/sesion';
import { Importar } from '@/app/importar/importar';

export default function Pagina({ params }: PageProps<'/obras/[id]/tareas/importar'>) {
  return (
    <>
      <Suspense
        fallback={
          <Pantalla>
            <p className="text-[13px] text-apagado">Cargando…</p>
          </Pantalla>
        }
      >
        <Contenido params={params} />
      </Suspense>
    </>
  );
}

async function Contenido({ params }: { params: PageProps<'/obras/[id]/tareas/importar'>['params'] }) {
  const { id } = await params;
  const usuario = await usuarioActual();
  if (!usuario) redirect('/sign-in');

  const obra = await obraPara(id, usuario.id);
  if (!obra) notFound();

  /*
    La pantalla no existe para quien no puede escribir. La acción lo rechaza
    igual, pero mostrarle un formulario que no va a poder usar es una
    promesa que no se cumple.
  */
  if (!obra.esAdmin) redirect(`/obras/${obra.id}/tareas`);

  const rubros = await rubrosPara(obra.id);

  return (
    <>
      <Barra
        titulo="Importar tareas"
        bajada="Pegá la lista o subí una planilla"
        volverA={`/obras/${obra.id}/tareas`}
        volverTexto="Tareas"
      />
      <Pantalla>
        <Importar obraId={obra.id} clase="tareas" rubros={rubros} />
      </Pantalla>
    </>
  );
}
