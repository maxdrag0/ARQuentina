import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { limitesDe, puedeCrearObra } from '@arquentina/core';
import { cuantasAdministra } from '@arquentina/db';
import { Aviso, Barra, Pantalla } from '@/components/ui';
import { usuarioActual } from '@/lib/sesion';
import { Formulario } from './formulario';

export default function NuevaObra() {
  return (
    <>
      <Barra titulo="Una obra nueva" volverA="/" volverTexto="Mis obras" />
      <Suspense
        fallback={
          <Pantalla>
            <p className="text-[13px] text-apagado">Cargando…</p>
          </Pantalla>
        }
      >
        <Contenido />
      </Suspense>
    </>
  );
}

async function Contenido() {
  const usuario = await usuarioActual();
  if (!usuario) redirect('/sign-in');

  /*
    El mismo chequeo que hace la acción al guardar. Acá es para no mostrar un
    formulario que va a fallar; el que de verdad protege es el del servidor.
  */
  const puede = puedeCrearObra(limitesDe(usuario, new Date()), await cuantasAdministra(usuario.id));

  return (
    <Pantalla>
      <p className="text-[13px] leading-relaxed text-apagado">
        Vos la administrás. Después invitás a quienes trabajen en ella.
      </p>

      {puede.ok ? (
        <Formulario paisInicial="AR" />
      ) : (
        <div className="mt-5">
          <Aviso>{puede.mensaje}</Aviso>
        </div>
      )}
    </Pantalla>
  );
}
