import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';
import { obraPara, rubrosPara } from '@arquentina/db';
import { Barra, Pantalla } from '@/components/ui';
import { usuarioActual } from '@/lib/sesion';
import { Grabador } from './grabador';

export default function Dictar({ params }: PageProps<'/obras/[id]/dictar'>) {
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

async function Contenido({ params }: { params: PageProps<'/obras/[id]/dictar'>['params'] }) {
  const { id } = await params;
  const usuario = await usuarioActual();
  if (!usuario) redirect('/sign-in');

  const obra = await obraPara(id, usuario.id);
  if (!obra) notFound();

  /*
    Un miembro no carga nada, así que esta pantalla no existe para él. Se lo
    manda a la obra en vez de mostrarle un botón que no va a poder usar.
  */
  if (!obra.esAdmin) redirect(`/obras/${id}`);

  const rubros = await rubrosPara(id);

  return (
    <>
      <Barra titulo="Contar algo" volverA={`/obras/${id}`} />
      <Pantalla>
        <Grabador
          obraId={id}
          rubros={rubros}
          monedaPrincipal={obra.monedaPrincipal}
          monedaSecundaria={obra.monedaSecundaria}
        />
      </Pantalla>
    </>
  );
}
