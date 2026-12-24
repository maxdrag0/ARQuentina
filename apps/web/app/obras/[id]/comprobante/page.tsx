import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';
import { obraPara, rubrosPara } from '@arquentina/db';
import { Barra, Pantalla } from '@/components/ui';
import { usuarioActual } from '@/lib/sesion';
import { Comprobante } from './comprobante';

export default function Pagina({ params }: PageProps<'/obras/[id]/comprobante'>) {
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

async function Contenido({ params }: { params: PageProps<'/obras/[id]/comprobante'>['params'] }) {
  const { id } = await params;
  const usuario = await usuarioActual();
  if (!usuario) redirect('/sign-in');

  const obra = await obraPara(id, usuario.id);
  if (!obra) notFound();
  /*
    Un miembro de lectura no carga egresos, y la pantalla no existe para él:
    se lo manda a la obra en vez de mostrarle un formulario que no va a poder
    enviar.
  */
  if (!obra.esAdmin) redirect(`/obras/${id}`);

  const rubros = await rubrosPara(id);

  return (
    <>
      <Barra
        titulo="Foto de un comprobante"
        bajada={obra.nombre}
        volverA={`/obras/${id}`}
        volverTexto={obra.nombre}
      />
      <Pantalla>
        <p className="text-[13px] leading-relaxed text-apagado">
          Sacale una foto a la factura y la leemos. Después la revisás antes de guardarla.
        </p>

        <Comprobante
          obraId={id}
          principal={obra.monedaPrincipal}
          secundaria={obra.monedaSecundaria}
          pais={obra.pais}
          rubros={rubros}
        />
      </Pantalla>
    </>
  );
}
