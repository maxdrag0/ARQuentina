'use client';

import { useActionState, useEffect, useState, useTransition } from 'react';
import type { InvitacionPendiente, MiembroDeObra } from '@arquentina/db';
import { BOTON, CAMPO, ETIQUETA, Error_, ROTULO, Seccion } from '@/components/ui';
import { crearInvitacion, darDeBaja, promover, sacar, type Resultado } from './acciones';

export function Panel({
  obraId,
  miembros,
  invitaciones,
  esAdmin,
  yo,
}: {
  obraId: string;
  miembros: MiembroDeObra[];
  invitaciones: InvitacionPendiente[];
  esAdmin: boolean;
  yo: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [, empezar] = useTransition();

  const correr = (accion: () => Promise<Resultado>) => {
    setError(null);
    empezar(async () => {
      const r = await accion();
      if (r.error) setError(r.error);
    });
  };

  return (
    <>
      {esAdmin && <Invitar obraId={obraId} />}

      {error && (
        <div className="mt-3">
          <Error_>{error}</Error_>
        </div>
      )}

      <Seccion
        titulo="En la obra"
        accion={
          <span className="shrink-0 text-[11px] tabular-nums text-apagado">
            {miembros.length} {miembros.length === 1 ? 'persona' : 'personas'}
          </span>
        }
      >
        <ul className="space-y-1.5">
          {miembros.map((m) => (
            <li key={m.usuarioId} className="rounded-md border border-linea bg-papel px-3 py-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">
                    {m.nombre}
                    {m.usuarioId === yo && <span className="font-normal text-apagado"> · vos</span>}
                  </p>
                  <p className="truncate text-[11px] text-apagado">{m.email}</p>
                </div>
                <span
                  className={
                    'shrink-0 rounded-xs border px-1.5 py-0.5 text-[10px] font-semibold ' +
                    (m.esAdmin
                      ? 'border-oro bg-oro-suave text-oro'
                      : 'border-linea text-apagado')
                  }
                >
                  {m.esAdmin ? 'Administra' : 'Mira'}
                  {/*
                    Un admin suspendido por baja de plan sigue con el rol pero
                    no puede tocar nada. Decirlo evita la conversación de "a mí
                    me figura administrador y no me deja".
                  */}
                  {m.rol === 'admin' && !m.esAdmin && ' (suspendido)'}
                </span>
              </div>

              {esAdmin && m.usuarioId !== yo && (
                <div className="mt-2 flex flex-wrap gap-2 border-t border-linea-suave pt-2">
                  {!m.esAdmin && m.rol !== 'admin' && (
                    <button
                      type="button"
                      onClick={() => correr(() => promover(obraId, m.usuarioId))}
                      className={BOTON.secundario}
                    >
                      Hacer administrador
                    </button>
                  )}
                  <Sacar nombre={m.nombre} onSacar={() => correr(() => sacar(obraId, m.usuarioId))} />
                </div>
              )}
            </li>
          ))}
        </ul>
      </Seccion>

      {esAdmin && invitaciones.length > 0 && (
        <Seccion
          titulo="Invitaciones abiertas"
          accion={
            <span className="shrink-0 text-[11px] tabular-nums text-apagado">
              {invitaciones.length}
            </span>
          }
        >
          <ul className="space-y-1.5">
            {invitaciones.map((i) => (
              <li key={i.id} className="rounded-md border border-linea bg-papel px-3 py-2.5">
                <p className="truncate text-sm">{i.email ?? 'Sin mail anotado'}</p>
                <p className="mt-0.5 text-[11px] text-apagado">
                  Vence el {i.venceEn.toLocaleDateString('es-AR')}
                </p>
                <div className="mt-2 flex flex-wrap gap-2 border-t border-linea-suave pt-2">
                  <Copiar link={`/invitacion/${i.token}`} />
                  <button
                    type="button"
                    onClick={() => correr(() => darDeBaja(obraId, i.id))}
                    className={BOTON.peligro}
                  >
                    Dar de baja
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </Seccion>
      )}

      {!esAdmin && (
        <p className="mt-4 text-xs leading-relaxed text-apagado">
          A la obra invita quien la administra.
        </p>
      )}
    </>
  );
}

function Invitar({ obraId }: { obraId: string }) {
  const [estado, enviar, enviando] = useActionState<Resultado, FormData>(crearInvitacion, {});
  const [abierto, setAbierto] = useState(false);

  if (!abierto && !estado.link) {
    return (
      <div className="mt-4">
        <button type="button" onClick={() => setAbierto(true)} className={BOTON.secundario}>
          <span aria-hidden className="text-sm leading-none text-oro">+</span>
          Invitar a alguien
        </button>
      </div>
    );
  }

  return (
    <form action={enviar} className="mt-4 space-y-3 rounded-md border border-linea bg-papel p-3">
      <input type="hidden" name="obraId" value={obraId} />

      {estado.error && <Error_>{estado.error}</Error_>}

      <div>
        <label htmlFor="email" className={ETIQUETA}>
          Mail <span className="font-normal text-apagado">(opcional, para acordarte)</span>
        </label>
        <input
          id="email"
          name="email"
          maxLength={254}
          type="email"
          autoFocus
          className={CAMPO}
          placeholder="plomero@ejemplo.com"
        />
        {/*
          Lo importante de esta pantalla, dicho antes de apretar: el link es la
          llave. Quien lo tenga entra, haya puesto el mail que haya puesto.
        */}
        <p className="mt-1.5 text-xs leading-relaxed text-apagado">
          Se arma un link y lo mandás vos por donde quieras. El que tiene el link entra a la obra,
          así que mandáselo solo a quien querés adentro. Vence en una semana.
        </p>
      </div>

      {estado.link && <ListoElLink link={estado.link} />}

      <div className="flex items-center gap-2">
        <button type="submit" disabled={enviando} className={BOTON.principal}>
          {enviando ? 'Armando…' : estado.link ? 'Armar otro' : 'Armar el link'}
        </button>
        <button type="button" onClick={() => setAbierto(false)} className={BOTON.secundario}>
          Listo
        </button>
      </div>
    </form>
  );
}

function ListoElLink({ link }: { link: string }) {
  const entero = useLinkEntero(link);
  return (
    <div className="rounded-md border border-oro-suave bg-papel-oro p-2.5">
      <p className={ROTULO}>Link listo</p>
      <p className="mt-1 break-all text-xs text-tinta">{entero}</p>
      <div className="mt-2">
        <Copiar link={link} />
      </div>
    </div>
  );
}

/*
  Copiar al portapapeles con respaldo.

  `navigator.clipboard` no existe fuera de https, y en el celular esta pantalla
  se puede abrir desde una IP de la red local. Cuando no está, se muestra el
  link entero para seleccionarlo a mano en vez de un botón que no hace nada.
*/
function Copiar({ link }: { link: string }) {
  const [copiado, setCopiado] = useState(false);
  const entero = useLinkEntero(link);

  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(entero);
          setCopiado(true);
          setTimeout(() => setCopiado(false), 2000);
        } catch {
          window.prompt('Copiá el link y mandáselo:', entero);
        }
      }}
      className={BOTON.secundario}
    >
      {copiado ? '✓ Copiado' : 'Copiar el link'}
    </button>
  );
}

/*
  El link con el dominio puesto: lo que se pega en WhatsApp tiene que ser
  entero. Se arma despues de montar porque en el servidor no hay `window`, y
  pintar una cosa en el servidor y otra en el navegador rompe la hidratacion.
*/
function useLinkEntero(link: string): string {
  const [entero, setEntero] = useState(link);
  useEffect(() => setEntero(`${window.location.origin}${link}`), [link]);
  return entero;
}

function Sacar({ nombre, onSacar }: { nombre: string; onSacar: () => void }) {
  const [confirmando, setConfirmando] = useState(false);

  if (!confirmando) {
    return (
      <button type="button" onClick={() => setConfirmando(true)} className={BOTON.peligro}>
        Sacar de la obra
      </button>
    );
  }

  return (
    <div className="flex w-full flex-wrap items-center gap-2">
      <p className="flex-1 text-xs text-apagado">¿Sacás a {nombre}?</p>
      <button
        type="button"
        onClick={() => {
          setConfirmando(false);
          onSacar();
        }}
        className={BOTON.peligro}
      >
        Sacar
      </button>
      <button type="button" onClick={() => setConfirmando(false)} className={BOTON.secundario}>
        No
      </button>
    </div>
  );
}

