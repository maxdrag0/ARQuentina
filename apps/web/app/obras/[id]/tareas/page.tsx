import { Suspense } from 'react';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { rubrosPara, obraPara, tareasDe } from '@arquentina/db';
import { Barra, Pantalla, Pestanias } from '@/components/ui';
import { COOKIE_PREFERENCIAS, leerPreferencias } from '@arquentina/core';
import { usuarioActual } from '@/lib/sesion';
import { Formulario } from './formulario';
import { Lista } from './lista';

export default function Tareas({ params }: PageProps<'/obras/[id]/tareas'>) {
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
  const prefs = leerPreferencias((await cookies()).get(COOKIE_PREFERENCIAS)?.value);

  const [tareas, rubros] = await Promise.all([
    tareasDe(obra.id),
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
        <Pestanias obraId={obra.id} activa="tareas" comoSoporte={obra.comoSoporte} />

        {/* La pantalla esconde lo que no se puede hacer; la acción lo rechaza igual. */}
        {obra.esAdmin && (
          <Formulario
            obraId={obra.id}
            rubros={rubros}
            importarHref={`/obras/${obra.id}/tareas/importar`}
          />
        )}

        <Lista
          obraId={obra.id}
          tareas={tareas}
          esAdmin={obra.esAdmin}
          miNombre={usuario.nombre}
          filtroInicial={prefs.tareas ?? 'pendientes'}
          pais={obra.pais}
        />
      </Pantalla>
    </>
  );
}
