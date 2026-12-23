import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';
import { obraPara, rubrosPara } from '@arquentina/db';
import { Volver } from '@/components/ui';
import { usuarioActual } from '@/lib/sesion';
import { Comprobante } from './comprobante';

export default function Pagina({ params }: PageProps<'/obras/[id]/comprobante'>) {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6 sm:py-10">
      <Suspense fallback={<p className="text-sm text-neutral-500">Cargando…</p>}>
        <Contenido params={params} />
      </Suspense>
    </main>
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
      <Volver href={`/obras/${id}`}>{obra.nombre}</Volver>

      <h1 className="mt-4 text-2xl font-semibold tracking-tight">Foto de un comprobante</h1>
      <p className="mt-1 text-neutral-600 dark:text-neutral-400">
        Sacale una foto a la factura y la leemos. Después la revisás antes de guardarla.
      </p>

      <Comprobante
        obraId={id}
        principal={obra.monedaPrincipal}
        secundaria={obra.monedaSecundaria}
        pais={obra.pais}
        rubros={rubros}
      />
    </>
  );
}
