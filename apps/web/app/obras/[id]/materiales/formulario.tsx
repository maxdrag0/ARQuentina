'use client';

import { useActionState, useState } from 'react';
import { UNIDADES, escribirCantidad, validarCantidad } from '@arquentina/core';
import type { Rubro } from '@arquentina/db';
import { APAGADO, BOTON, CAMPO, ETIQUETA, Error_ } from '@/components/ui';
import { agregar, type EstadoDelFormulario } from './acciones';

export function Formulario({ obraId, rubros }: { obraId: string; rubros: Rubro[] }) {
  const [estado, enviar, enviando] = useActionState<EstadoDelFormulario, FormData>(agregar, {});

  return (
    <>
      {estado.error && (
        <div className="mt-4">
          <Error_>{estado.error}</Error_>
        </div>
      )}

      {/*
        La `key` sube en cada envío y vuelve a montar los campos. React los
        resetea cuando la acción termina, así que lo que decide qué queda
        escrito es el `defaultValue` del montaje nuevo: vacío si el material
        entró, con lo de antes si algo falló.
      */}
      <Campos
        key={estado.intento ?? 0}
        obraId={obraId}
        rubros={rubros}
        previos={estado.valores}
        enviar={enviar}
        enviando={enviando}
        /*
          El cursor vuelve al primer campo recién a partir del segundo montaje.
          Una lista se carga de a diez seguidos, pero el formulario está al
          final de la pantalla: pedir el foco al abrirla saltearía la lista, que
          es a lo que la mayoría viene.
        */
        foco={(estado.intento ?? 0) > 0}
      />
    </>
  );
}

function Campos({
  obraId,
  rubros,
  previos,
  enviar,
  enviando,
  foco,
}: {
  obraId: string;
  rubros: Rubro[];
  previos: EstadoDelFormulario['valores'];
  enviar: (datos: FormData) => void;
  enviando: boolean;
  foco: boolean;
}) {
  const [cantidad, setCantidad] = useState(previos?.cantidad ?? '');
  const [unidad, setUnidad] = useState(previos?.unidad ?? '');

  const aviso = leerCantidad(cantidad, unidad);

  return (
    <form action={enviar} className="mt-4 space-y-4">
      <input type="hidden" name="obraId" value={obraId} />

      <div>
        <label htmlFor="descripcion" className={ETIQUETA}>
          Qué hay que comprar
        </label>
        <input
          id="descripcion"
          name="descripcion"
          required
          maxLength={500}
          autoFocus={foco}
          defaultValue={previos?.descripcion ?? ''}
          className={CAMPO}
          placeholder="Cemento Loma Negra"
        />
      </div>

      {/*
        La cantidad y la unidad van juntas en la misma fila también en el
        celular: son una sola cosa. La cantidad es angosta porque nunca pasa de
        unos pocos dígitos, y la unidad se queda con lo que sobra.
      */}
      <div className="grid grid-cols-[minmax(0,6.5rem)_1fr] gap-3 sm:grid-cols-2 sm:gap-4">
        <div>
          <label htmlFor="cantidad" className={ETIQUETA}>
            Cuánto <span className={`font-normal ${APAGADO}`}>(opcional)</span>
          </label>
          <input
            id="cantidad"
            name="cantidad"
            inputMode="decimal"
            value={cantidad}
            aria-describedby={aviso ? 'aviso-cantidad' : undefined}
            onChange={(e) => setCantidad(e.target.value)}
            className={CAMPO}
            placeholder="2,75"
          />
        </div>
        <div>
          <label htmlFor="unidad" className={ETIQUETA}>
            En qué <span className={`font-normal ${APAGADO}`}>(opcional)</span>
          </label>
          <select
            id="unidad"
            name="unidad"
            value={unidad}
            onChange={(e) => setUnidad(e.target.value)}
            className={CAMPO}
          >
            <option value="">Sin unidad</option>
            {/*
              Partidas en dos grupos para que la regla se vea antes de escribir:
              una bolsa se pide entera, el hormigón se mide.
            */}
            <optgroup label="Se piden enteras">
              {UNIDADES.filter((u) => u.decimales === 0).map((u) => (
                <option key={u.codigo} value={u.codigo}>
                  {u.plural}
                </option>
              ))}
            </optgroup>
            <optgroup label="Se miden">
              {UNIDADES.filter((u) => u.decimales > 0).map((u) => (
                <option key={u.codigo} value={u.codigo}>
                  {u.abreviatura} — {u.plural}
                </option>
              ))}
            </optgroup>
          </select>
        </div>
      </div>

      {/*
        Lo que se entendió, antes de guardar. El punto separa los miles acá, así
        que quien escribe "2.75" tiene que ver "275" ahora y no descubrirlo
        cuando llegue el camión. El servidor valida lo mismo de nuevo.
      */}
      {aviso && (
        <p
          id="aviso-cantidad"
          aria-live="polite"
          className={`text-sm ${aviso.ok ? APAGADO : 'text-red-700 dark:text-red-400'}`}
        >
          {aviso.texto}
        </p>
      )}

      <div>
        <label htmlFor="rubroId" className={ETIQUETA}>
          Rubro <span className={`font-normal ${APAGADO}`}>(opcional)</span>
        </label>
        <select
          id="rubroId"
          name="rubroId"
          defaultValue={previos?.rubroId ?? ''}
          className={CAMPO}
        >
          <option value="">Sin rubro</option>
          {rubros.map((r) => (
            <option key={r.id} value={r.id}>
              {r.nombre}
            </option>
          ))}
        </select>
      </div>

      <button type="submit" disabled={enviando} className={BOTON.principal}>
        {enviando ? 'Agregando…' : 'Agregar a la lista'}
      </button>
    </form>
  );
}

/*
  La misma lectura que hace el servidor, repetida acá porque un archivo
  'use server' solo puede exportar funciones async y esto tiene que correr
  mientras se escribe. Si alguna vez se tocan, se tocan las dos.
*/
function leerCantidad(crudo: string, unidad: string): { ok: boolean; texto: string } | null {
  const limpio = crudo.trim();
  if (!limpio) return null;

  if (!/^[\d.,]+$/.test(limpio)) return { ok: false, texto: `"${limpio}" no es una cantidad.` };

  const numero = Number(limpio.replace(/\./g, '').replace(',', '.'));
  if (!Number.isFinite(numero)) return { ok: false, texto: `"${limpio}" no es una cantidad.` };
  if (numero > 999_999_999) {
    return { ok: false, texto: 'Esa cantidad es demasiado grande. Revisala.' };
  }

  const vale = validarCantidad(numero, unidad || null);
  if (!vale.ok) return { ok: false, texto: vale.mensaje };

  return { ok: true, texto: `Queda ${escribirCantidad(numero, unidad || null)}.` };
}
