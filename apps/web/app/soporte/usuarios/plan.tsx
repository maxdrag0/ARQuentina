'use client';

import { useActionState, useState } from 'react';
import { cambiarPlanDeUsuario } from './acciones';

/*
  Cambiar el plan de una cuenta.

  Arranca cerrado y hay que abrirlo. Es la única acción del panel que toca la
  cuenta de otro, así que no puede estar a un clic de distancia en una lista
  de cincuenta: un botón visible en cada fila se aprieta por error tarde o
  temprano.

  El `key` no es decorativo. `useActionState` se queda con el último resultado
  para siempre, así que después de guardar la fila quedaba clavada en "listo"
  y el único modo de volver a tocar esa cuenta era recargar la página. Cambiar
  la llave monta el formulario de cero, que es lo que de verdad limpia el
  estado: React no da forma de reiniciarlo a mano.
*/
export function Plan({ usuarioId, nombre }: { usuarioId: string; nombre: string }) {
  const [vuelta, setVuelta] = useState(0);

  return (
    <Cambio
      key={vuelta}
      usuarioId={usuarioId}
      nombre={nombre}
      deNuevo={() => setVuelta((v) => v + 1)}
    />
  );
}

function Cambio({
  usuarioId,
  nombre,
  deNuevo,
}: {
  usuarioId: string;
  nombre: string;
  deNuevo: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [estado, enviar, enviando] = useActionState(cambiarPlanDeUsuario, null);

  if (!abierto) {
    return (
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="mt-2 text-[11px] font-semibold text-apagado underline underline-offset-2 hover:text-tinta"
      >
        Cambiar el plan
      </button>
    );
  }

  if (estado?.listo) {
    return (
      <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="text-[11px] font-semibold text-verde">Listo, quedó registrado.</p>
        <button
          type="button"
          onClick={deNuevo}
          className="text-[11px] font-semibold text-apagado underline underline-offset-2 hover:text-tinta"
        >
          Cambiar otra vez
        </button>
      </div>
    );
  }

  return (
    <form action={enviar} className="mt-2 space-y-2 border-t border-linea-suave pt-2">
      <input type="hidden" name="usuarioId" value={usuarioId} />

      <div>
        <label htmlFor={`que-${usuarioId}`} className="text-[11px] font-semibold text-apagado">
          Qué hacés con la cuenta de {nombre}
        </label>
        <select
          id={`que-${usuarioId}`}
          name="que"
          required
          defaultValue=""
          className="mt-1 h-9 w-full rounded-md border border-linea bg-papel px-2 text-[13px]"
        >
          <option value="" disabled>
            Elegí
          </option>
          <option value="regalar30">Darle 30 días de plan pago</option>
          <option value="cortesia">Pasarla a cortesía (siempre todo, no vence)</option>
          <option value="normal">Sacarle la cortesía</option>
          <option value="gratis">Pasarla a gratis ahora</option>
        </select>
      </div>

      <div>
        <label htmlFor={`motivo-${usuarioId}`} className="text-[11px] font-semibold text-apagado">
          Por qué
        </label>
        {/*
          El motivo es obligatorio también en la base. Un registro que se
          puede dejar vacío deja de ser un registro al primer apuro.
        */}
        <input
          id={`motivo-${usuarioId}`}
          name="motivo"
          maxLength={500}
          required
          minLength={5}
          placeholder="Ticket 23: se le cayó el pago y ya lo regularizó"
          className="mt-1 h-9 w-full rounded-md border border-linea bg-papel px-2 text-[13px]"
        />
      </div>

      {estado?.error && <p className="text-[11px] font-semibold text-ladrillo">{estado.error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={enviando}
          className="h-9 rounded-md bg-tinta px-3 text-[13px] font-semibold text-claro disabled:opacity-50"
        >
          {enviando ? 'Guardando…' : 'Guardar y registrar'}
        </button>
        <button
          type="button"
          onClick={() => setAbierto(false)}
          className="h-9 rounded-md border border-linea px-3 text-[13px] font-semibold text-apagado"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
