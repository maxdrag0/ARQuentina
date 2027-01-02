import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';
import { diaEn } from '@arquentina/core';
import { miembrosDe, obraPara, presupuestosDe } from '@arquentina/db';
import { Aviso, Barra, Pantalla } from '@/components/ui';
import { usuarioActual } from '@/lib/sesion';
import { Panel } from './panel';

export default function Presupuestos({ params }: PageProps<'/obras/[id]/presupuestos'>) {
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
  params: PageProps<'/obras/[id]/presupuestos'>['params'];
}) {
  const { id } = await params;
  const usuario = await usuarioActual();
  if (!usuario) redirect('/sign-in');

  const obra = await obraPara(id, usuario.id);
  if (!obra) notFound();

  /*
    `presupuestosDe` ya filtra por `ve_presupuesto` adentro del SQL: a quien no
    tiene acceso a ninguno le vuelve una lista vacía, igual que si la obra no
    tuviera ninguno cargado. Por eso acá no hay un segundo chequeo de lectura:
    no habría nada que chequear.
  */
  const presupuestos = await presupuestosDe(obra.id, usuario.id);

  const barra = (
    <Barra
      titulo="Presupuestos"
      bajada={obra.nombre}
      volverA={`/obras/${id}`}
      volverTexto={obra.nombre}
    />
  );

  /*
    Ni los ve ni los administra: no hay nada que mostrarle, y tampoco se le
    dice que existen. Llegar acá escribiendo la dirección a mano tiene que
    contar lo mismo que no tener el link.
  */
  if (!obra.esCreador && presupuestos.length === 0) {
    return (
      <>
        {barra}
        <Pantalla>
          <Aviso>
            Los presupuestos de esta obra son de quien la creó. Si necesitás verlos, pedíselos.
          </Aviso>
        </Pantalla>
      </>
    );
  }

  /*
    La lista de gente sirve para una sola cosa acá: elegir a quién mostrarle un
    presupuesto. Solo la pide quien los administra.
  */
  const miembros = obra.esCreador ? await miembrosDe(obra.id) : [];
  const hoy = diaEn(new Date(), obra.pais);

  return (
    <>
      {barra}
      <Pantalla>
        <Panel
          obraId={obra.id}
          pais={obra.pais}
          principal={obra.monedaPrincipal}
          secundaria={obra.monedaSecundaria}
          presupuestos={presupuestos}
          miembros={miembros
            .filter((m) => m.usuarioId !== usuario.id)
            .map((m) => ({ usuarioId: m.usuarioId, nombre: m.nombre }))}
          administra={obra.esCreador && obra.esAdmin}
          hoy={hoy}
        />
      </Pantalla>
    </>
  );
}
