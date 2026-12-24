import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { escribirTelefono } from '@arquentina/core';
import { Barra, Pantalla, ROTULO, Tarjeta } from '@/components/ui';
import { usuarioActual } from '@/lib/sesion';
import { Telefono } from './telefono';

export default function Cuenta() {
  return (
    <>
      <Barra titulo="Mi cuenta" volverA="/" volverTexto="Mis obras" />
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

  return (
    <Pantalla>
      <Tarjeta className="px-4 py-3.5">
        <p className={ROTULO}>Quién sos</p>
        <p className="mt-1 text-sm font-semibold">{usuario.nombre}</p>
        <p className="text-xs text-apagado">{usuario.email}</p>
        {/*
          El nombre y el mail los maneja Clerk, en su propio menú. Repetirlos
          acá con un campo editable haría que alguien los cambie en un lugar y
          se pregunte por qué no cambiaron en el otro.
        */}
        <p className="mt-2 border-t border-linea-suave pt-2 text-[11px] leading-relaxed text-apagado">
          El nombre y el mail se cambian desde tu foto, arriba a la derecha de Mis obras.
        </p>
      </Tarjeta>

      <Telefono
        guardado={usuario.telefono}
        guardadoEscrito={usuario.telefono ? escribirTelefono(usuario.telefono) : null}
        verificado={usuario.telefonoOk}
      />
    </Pantalla>
  );
}
