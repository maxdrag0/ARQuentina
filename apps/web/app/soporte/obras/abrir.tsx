'use client';

import { useActionState, useState } from 'react';
import { abrirObra } from './acciones';

/*
  El motivo, y recién después la obra.

  Arranca cerrado a propósito. Entrar a la obra de un cliente no puede ser un
  clic suelto en una lista de cincuenta: lo que frena es tener que escribir por
  qué, y eso solo frena si se escribe antes y no después.
*/
export function Abrir({
  obraId,
  nombre,
  adminEmail,
}: {
  obraId: string;
  nombre: string;
  adminEmail: string | null;
}) {
  const [abierto, setAbierto] = useState(false);
  const [estado, enviar, enviando] = useActionState(abrirObra, null);

  if (!abierto) {
    return (
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="mt-2 text-[11px] font-semibold text-apagado underline underline-offset-2 hover:text-tinta"
      >
        Entrar a esta obra
      </button>
    );
  }

  return (
    <form action={enviar} className="mt-2 space-y-2 border-t border-linea-suave pt-2">
      <input type="hidden" name="obraId" value={obraId} />

      <label htmlFor={`motivo-${obraId}`} className="block text-[11px] font-semibold text-apagado">
        Por qué necesitás entrar a {nombre}
      </label>
      <input
        id={`motivo-${obraId}`}
        name="motivo"
        maxLength={500}
        required
        minLength={10}
        placeholder="Ticket 41: dice que un egreso quedó duplicado"
        className="h-9 w-full rounded-md border border-linea bg-papel px-2 text-[13px]"
      />

      <p className="text-[11px] leading-relaxed text-apagado">
        Queda tu mail, la fecha y este texto.
        {adminEmail ? ` Se le avisa a ${adminEmail}.` : ''} Vale una hora; después hay que escribirlo
        de nuevo.
      </p>

      {estado?.error && <p className="text-[11px] font-semibold text-ladrillo">{estado.error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={enviando}
          className="h-9 rounded-md bg-tinta px-3 text-[13px] font-semibold text-claro disabled:opacity-50"
        >
          {enviando ? 'Entrando…' : 'Registrar y entrar'}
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
