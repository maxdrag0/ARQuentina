import { Suspense } from 'react';
import { SignInButton, SignUpButton } from '@clerk/nextjs';
import { verInvitacion } from '@arquentina/db';
import { BOTON, Pantalla, ROTULO, Tarjeta } from '@/components/ui';
import { usuarioActual } from '@/lib/sesion';
import { Aceptar } from './aceptar';

export default function Invitacion({ params }: PageProps<'/invitacion/[token]'>) {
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

async function Contenido({ params }: { params: PageProps<'/invitacion/[token]'>['params'] }) {
  const { token } = await params;

  /*
    Se mira la invitación ANTES de pedir cuenta. Si está vencida o dada de baja,
    mandar a alguien a registrarse para después decirle que no sirve es hacerle
    perder el tiempo dos veces.
  */
  const invitacion = await verInvitacion(token);

  if (!invitacion) {
    return (
      <Pantalla>
        <div className="py-14">
          <h1 className="ancho-titulo text-[26px] font-semibold leading-tight">
            Esta invitación ya no sirve
          </h1>
          <p className="mt-2 max-w-xs text-sm leading-relaxed text-apagado">
            Puede estar vencida, dada de baja, o ya usada. Pedile a quien administra la obra que te
            mande una nueva.
          </p>
        </div>
      </Pantalla>
    );
  }

  const usuario = await usuarioActual();

  return (
    <Pantalla>
      <div className="py-10">
        <p className={ROTULO}>Te invitaron a una obra</p>

        <Tarjeta className="mt-3 px-4 py-3.5">
          <h1 className="ancho-titulo text-[22px] font-semibold leading-tight">
            {invitacion.obra}
          </h1>
          <p className="mt-0.5 text-xs text-apagado">
            {invitacion.direccion} · {invitacion.ciudad}
          </p>
          <p className="mt-3 border-t border-linea-suave pt-2 text-xs text-apagado">
            Te invitó {invitacion.invitadaPor}
          </p>
        </Tarjeta>

        {usuario ? (
          <>
            <Aceptar token={token} />
            <p className="mt-3 text-xs leading-relaxed text-apagado">
              Vas a ver el dinero, las tareas y los materiales de la obra. Cargar y modificar lo
              hacen los administradores.
            </p>
          </>
        ) : (
          <>
            <p className="mt-5 text-sm leading-relaxed text-apagado">
              Entrá con tu cuenta, o creá una, y te sumamos a la obra.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {/*
                El `forceRedirectUrl` trae de vuelta a esta misma pantalla
                después de entrar. Sin eso, quien se registra cae en "Mis obras"
                sin la obra a la que lo invitaron, y el link ya se perdió.
              */}
              <SignUpButton forceRedirectUrl={`/invitacion/${token}`}>
                <button className={BOTON.principal}>Crear una cuenta</button>
              </SignUpButton>
              <SignInButton forceRedirectUrl={`/invitacion/${token}`}>
                <button className={BOTON.secundario}>Ya tengo cuenta</button>
              </SignInButton>
            </div>
          </>
        )}
      </div>
    </Pantalla>
  );
}
