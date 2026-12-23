import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';
import { rubrosPara, obraPara, tareasDe } from '@arquentina/db';
import { Pestanias, Volver, APAGADO } from '@/components/ui';
import { usuarioActual } from '@/lib/sesion';
import { Formulario } from './formulario';
import { Lista } from './lista';

export default function Tareas({ params }: PageProps<'/obras/[id]/tareas'>) {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <Suspense fallback={<p className={`text-sm ${APAGADO}`}>Cargando…</p>}>
        <Contenido params={params} />
      </Suspense>
    </main>
  );
}

async function Contenido({ params }: { params: PageProps<'/obras/[id]/tareas'>['params'] }) {
  const { id } = await params;
  const usuario = await usuarioActual();
  if (!usuario) redirect('/sign-in');

  /*
    `obraPara` devuelve null tanto si la obra no existe como si quien pregunta
    no es miembro, y las dos cosas terminan acá. A alguien que no tiene nada
    que ver no se le confirma ni que la obra existe.
  */
  const obra = await obraPara(id, usuario.id);
  if (!obra) notFound();

  /*
    Los rubros los pide solo un administrador: son para el selector del
    formulario de carga, y un miembro no ve ese formulario. Para quien solo
    mira, es un viaje a la base menos en una pantalla que se abre parado en
    la obra con una raya de señal.
  */
  const [tareas, rubros] = await Promise.all([
    tareasDe(obra.id),
    obra.esAdmin ? rubrosPara(obra.id) : Promise.resolve([]),
  ]);

  return (
    <>
      <Volver href="/">Mis obras</Volver>

      <header className="mt-4">
        <h1 className="text-2xl font-semibold tracking-tight">{obra.nombre}</h1>
        <p className={`mt-1 text-sm ${APAGADO}`}>
          {obra.direccion}, {obra.ciudad}
        </p>
      </header>

      <Pestanias obraId={obra.id} activa="tareas" />

      {/* La pantalla esconde lo que no se puede hacer; la acción lo rechaza igual. */}
      {obra.esAdmin && <Formulario obraId={obra.id} rubros={rubros} />}

      <Lista
        obraId={obra.id}
        tareas={tareas}
        esAdmin={obra.esAdmin}
        miNombre={usuario.nombre}
        pais={obra.pais}
      />
    </>
  );
}
