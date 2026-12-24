import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';
import { diaEn } from '@arquentina/core';
import { obraPara, rubrosPara } from '@arquentina/db';
import { Aviso, Barra, Pantalla } from '@/components/ui';
import { usuarioActual } from '@/lib/sesion';
import { Formulario } from './formulario';

export default function NuevoMovimiento({ params }: PageProps<'/obras/[id]/movimiento'>) {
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
  params: PageProps<'/obras/[id]/movimiento'>['params'];
}) {
  const { id } = await params;
  const usuario = await usuarioActual();
  if (!usuario) redirect('/sign-in');

  const obra = await obraPara(id, usuario.id);
  if (!obra) notFound();

  const barra = (
    <Barra
      titulo="Cargar un movimiento"
      bajada={obra.nombre}
      volverA={`/obras/${id}`}
      volverTexto={obra.nombre}
    />
  );

  /*
    La pantalla esconde lo que no se puede hacer; la acción lo rechaza igual.
    Un miembro que arme el POST a mano choca con el mismo chequeo del otro lado.
  */
  if (!obra.esAdmin) {
    return (
      <>
        {barra}
        <Pantalla>
          <Aviso>Solo los administradores de la obra pueden cargar movimientos.</Aviso>
        </Pantalla>
      </>
    );
  }

  const rubros = await rubrosPara(id);
  /*
    Hoy, para quien está en la obra, no para UTC.

    Antes decía que el huso "importaba poco acá". Importa: a las 21:30 en
    Argentina, toISOString() ya devuelve mañana, así que el formulario venía con
    la fecha del día siguiente puesta. Un gasto cargado de noche entraba al
    libro con fecha equivocada, y nadie iba a notarlo hasta no poder cerrar el
    mes contra el banco.
  */
  const hoy = diaEn(new Date(), obra.pais);

  return (
    <>
      {barra}
      <Pantalla>
        <Formulario
          obraId={obra.id}
          principal={obra.monedaPrincipal}
          secundaria={obra.monedaSecundaria}
          rubros={rubros}
          hoy={hoy}
        />
      </Pantalla>
    </>
  );
}
