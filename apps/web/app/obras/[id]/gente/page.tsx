import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';
import { invitacionesDe, miembrosDe, obraPara } from '@arquentina/db';
import { Barra, Pantalla, Pestanias } from '@/components/ui';
import { usuarioActual } from '@/lib/sesion';
import { Panel } from './panel';

export default function Gente({ params }: PageProps<'/obras/[id]/gente'>) {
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

async function Contenido({ params }: { params: PageProps<'/obras/[id]/gente'>['params'] }) {
  const { id } = await params;
  const usuario = await usuarioActual();
  if (!usuario) redirect('/sign-in');

  const obra = await obraPara(id, usuario.id);
  if (!obra) notFound();

  /*
    Quién está adentro lo ve cualquier miembro: el brief dice que todos ven
    todo, y saber con quién compartís una obra es parte de eso. Las
    invitaciones abiertas no: el token que traen es la credencial para entrar,
    y un miembro de lectura no tiene por qué poder repartir accesos.
  */
  const [miembros, invitaciones] = await Promise.all([
    miembrosDe(obra.id),
    obra.esAdmin ? invitacionesDe(obra.id) : Promise.resolve([]),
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
        <Pestanias obraId={obra.id} activa="gente" comoSoporte={obra.comoSoporte} />
        <Panel
          obraId={obra.id}
          miembros={miembros}
          invitaciones={invitaciones}
          esAdmin={obra.esAdmin}
          yo={usuario.id}
        />
      </Pantalla>
    </>
  );
}
