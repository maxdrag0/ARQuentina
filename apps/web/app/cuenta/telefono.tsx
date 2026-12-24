'use client';

import { useActionState, useState } from 'react';
import { PAISES, leerTelefono } from '@arquentina/core';
import { Aviso, BOTON, CAMPO, ETIQUETA, Error_, ROTULO, Tarjeta } from '@/components/ui';
import { cargarTelefono, type Resultado } from './acciones';

export function Telefono({
  guardado,
  guardadoEscrito,
  verificado,
}: {
  guardado: string | null;
  guardadoEscrito: string | null;
  verificado: boolean;
}) {
  const [estado, enviar, enviando] = useActionState<Resultado, FormData>(cargarTelefono, {});
  const [pais, setPais] = useState('AR');
  const [crudo, setCrudo] = useState('');

  /*
    Lo que se entendió, mientras se escribe. Es la misma función que corre en
    el servidor: ver el número ya convertido —con el 0 sacado y el 9 puesto—
    antes de guardar es lo que evita la sorpresa de que el bot no conteste.
  */
  const leido = crudo.trim() ? leerTelefono(crudo, pais) : null;

  return (
    <section className="mt-4">
      <Tarjeta className="px-4 py-3.5">
        <p className={ROTULO}>Tu teléfono</p>

        {guardado ? (
          <>
            <p className="ancho-cifra mt-1 text-[19px] font-semibold tabular-nums">
              {guardadoEscrito}
            </p>
            <p className={`mt-0.5 text-xs ${verificado ? 'text-verde' : 'text-apagado'}`}>
              {verificado ? '✓ Verificado por WhatsApp' : 'Todavía sin verificar'}
            </p>
          </>
        ) : (
          <p className="mt-1 text-[13px] leading-relaxed text-apagado">
            Todavía no cargaste ninguno.
          </p>
        )}

        {/*
          Por qué lo pedimos, dicho antes del campo. Un formulario que pide un
          teléfono sin explicar para qué es un formulario que la gente saltea.
        */}
        <p className="mt-2 border-t border-linea-suave pt-2 text-[11px] leading-relaxed text-apagado">
          Es con lo que el bot de WhatsApp sabe que sos vos. Sin él vas a poder usar la web igual,
          pero no cargar gastos ni pedir la lista de tareas por mensaje. Nunca te vamos a mandar un
          SMS.
        </p>

        <form action={enviar} className="mt-3 space-y-3 border-t border-linea-suave pt-3">
          {estado.error && <Error_>{estado.error}</Error_>}
          {estado.listo && <Aviso>Guardado. {estado.listo}</Aviso>}

          <div className="grid grid-cols-[minmax(0,7rem)_1fr] gap-2">
            <div>
              <label htmlFor="pais" className={ETIQUETA}>
                País
              </label>
              <select
                id="pais"
                name="pais"
                value={pais}
                onChange={(e) => setPais(e.target.value)}
                className={CAMPO}
              >
                {PAISES.map((p) => (
                  <option key={p.codigo} value={p.codigo}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="telefono" className={ETIQUETA}>
                {guardado ? 'Cambiarlo por' : 'Tu número'}
              </label>
              <input
                id="telefono"
                name="telefono"
                type="tel"
                inputMode="tel"
                required
                value={crudo}
                onChange={(e) => setCrudo(e.target.value)}
                aria-describedby={leido ? 'aviso-telefono' : undefined}
                className={`${CAMPO} tabular-nums`}
                placeholder="11 4567-8901"
              />
            </div>
          </div>

          {/* Cómo lo entendimos. El 0 y el 15 se sacan acá, a la vista. */}
          {leido && (
            <p
              id="aviso-telefono"
              aria-live="polite"
              className={`text-xs ${leido.ok ? 'text-apagado' : 'text-ladrillo'}`}
            >
              {leido.texto}
            </p>
          )}

          <div className="flex items-center gap-2">
            <button type="submit" disabled={enviando} className={BOTON.principal}>
              {enviando ? 'Guardando…' : guardado ? 'Cambiar el número' : 'Guardar'}
            </button>
          </div>

          {/*
            Qué pasa después. Cargar un número y que no pase nada visible se
            lee como que falló; decir que el bot todavía no está es la verdad.
          */}
          <p className="text-[11px] leading-relaxed text-apagado">
            El bot de WhatsApp todavía no está funcionando. Cuando esté, le escribís una vez desde
            este número y queda verificado.
          </p>
        </form>
      </Tarjeta>
    </section>
  );
}
