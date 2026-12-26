'use client';

import Link from 'next/link';

import { useActionState, useState } from 'react';
import { UNIDADES, revisarCantidadEscrita, paraElegir } from '@arquentina/core';
import type { Rubro } from '@arquentina/db';
import { BOTON, CAMPO, ETIQUETA, Error_ } from '@/components/ui';
import { agregar, type EstadoDelFormulario } from './acciones';

export function Formulario({
  obraId,
  rubros,
  importarHref,
}: {
  obraId: string;
  rubros: Rubro[];
  /** A dónde lleva "Pegar una lista". Sin esto, ese botón no existe. */
  importarHref?: string;
}) {
  const [estado, enviar, enviando] = useActionState<EstadoDelFormulario, FormData>(agregar, {});

  /*
    Arranca cerrado, igual que en tareas. La lista es a lo que se vino: un
    formulario de cuatro campos siempre abierto empuja los materiales abajo del
    pliegue justo cuando alguien está parado en el corralón buscando qué falta.
  */
  const [abierto, setAbierto] = useState(false);

  if (!abierto) {
    /*
      Las dos formas de cargar, una al lado de la otra y del mismo tamaño:
      de a una, o pegando la lista entera. Apiladas, la segunda parecía la
      opción rara; en fila se leen como lo que son, dos caminos al mismo
      lugar. Y se gana la altura de una fila, que en el celular es una
      material más a la vista.
    */
    return (
      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={() => setAbierto(true)}
          className={`${BOTON.secundario} flex-1`}
        >
          <span aria-hidden className="text-sm leading-none text-oro">+</span>
          Agregar un material
        </button>
        {importarHref && (
          <Link href={importarHref} className={`${BOTON.secundario} flex-1`}>
            <span aria-hidden className="text-sm leading-none text-oro">↧</span>
            Pegar una lista
          </Link>
        )}
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-md border border-linea bg-papel p-3">
      {estado.error && (
        <div className="mb-3">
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
        cerrar={() => setAbierto(false)}
        /*
          El cursor vuelve al primer campo recién a partir del segundo montaje:
          en el primero ya lo pidió el botón que abrió el formulario.
        */
        foco={(estado.intento ?? 0) > 0}
      />
    </div>
  );
}

function Campos({
  obraId,
  rubros,
  previos,
  enviar,
  enviando,
  cerrar,
  foco,
}: {
  obraId: string;
  rubros: Rubro[];
  previos: EstadoDelFormulario['valores'];
  enviar: (datos: FormData) => void;
  enviando: boolean;
  cerrar: () => void;
  foco: boolean;
  /** A dónde lleva "Pegar una lista". Sin esto, el botón no existe. */
  importarHref?: string;
}) {
  const [cantidad, setCantidad] = useState(previos?.cantidad ?? '');
  const [unidad, setUnidad] = useState(previos?.unidad ?? '');

  /*
    La misma lectura que hace el servidor, traída de core: una sola copia para
    la pantalla, la acción y el bot. El punto separa los miles acá, así que
    quien escribe "2.75" tiene que ver "275" ahora y no descubrirlo cuando
    llegue el camión.
  */
  const aviso = revisarCantidadEscrita(cantidad, unidad || null);

  return (
    <form action={enviar} className="space-y-3">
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
      <div className="grid grid-cols-[minmax(0,5.5rem)_1fr] gap-2 sm:grid-cols-2 sm:gap-3">
        <div>
          <label htmlFor="cantidad" className={ETIQUETA}>
            Cuánto <span className="font-normal text-apagado">(opcional)</span>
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
            En qué <span className="font-normal text-apagado">(opcional)</span>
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

      {/* Lo que se entendió, antes de guardar. El servidor valida lo mismo de nuevo. */}
      {aviso && (
        <p
          id="aviso-cantidad"
          aria-live="polite"
          className={`text-xs ${aviso.ok ? 'text-apagado' : 'text-ladrillo'}`}
        >
          {aviso.texto}
        </p>
      )}

      <div>
        <label htmlFor="rubroId" className={ETIQUETA}>
          Rubro <span className="font-normal text-apagado">(opcional)</span>
        </label>
        <select id="rubroId" name="rubroId" defaultValue={previos?.rubroId ?? ''} className={CAMPO}>
          <option value="">Sin rubro</option>
          {paraElegir(rubros).map((r) => (
            <option key={r.id} value={r.id}>
              {r.nombre}
            </option>
          ))}
        </select>
      </div>

      <div className="flex items-center gap-2 pt-0.5">
        <button type="submit" disabled={enviando} className={BOTON.principal}>
          {enviando ? 'Agregando…' : 'Agregar a la lista'}
        </button>
        <button type="button" onClick={cerrar} className={BOTON.secundario}>
          Listo
        </button>
      </div>
    </form>
  );
}
