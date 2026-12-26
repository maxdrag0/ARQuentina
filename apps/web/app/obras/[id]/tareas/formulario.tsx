'use client';

import Link from 'next/link';

import { paraElegir } from '@arquentina/core';
import { useActionState, useState } from 'react';
import type { Rubro } from '@arquentina/db';
import { BOTON, CAMPO, ETIQUETA, Error_ } from '@/components/ui';
import { agregar, type Resultado } from './acciones';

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
  const [estado, enviar, enviando] = useActionState<Resultado, FormData>(agregar, {});

  /*
    Arranca cerrado. En el celular la lista es a lo que se vino: un formulario
    de tres campos siempre abierto empuja las tareas abajo del pliegue, y
    cargar es algo que se hace al principio de la obra, no todo el tiempo.
  */
  const [abierto, setAbierto] = useState(false);

  /*
    El rubro es el único campo controlado, y es a propósito.

    React 19 vacía solo los campos SIN controlar de un formulario con `action`
    cuando la acción termina. Para la descripción eso es justo lo que se quiere:
    se carga una tarea y el campo queda limpio para la siguiente. Para el rubro
    no: las tareas se cargan de a tandas del mismo gremio —cinco de albañilería
    seguidas— y volver a elegirlo cada vez es un toque al pedo. Controlado,
    React no lo puede pisar y el rubro queda puesto.
  */
  const [rubroId, setRubroId] = useState('');

  if (!abierto) {
    /*
      Las dos formas de cargar, una al lado de la otra y del mismo tamaño:
      de a una, o pegando la lista entera. Apiladas, la segunda parecía la
      opción rara; en fila se leen como lo que son, dos caminos al mismo
      lugar. Y se gana la altura de una fila, que en el celular es una
      tarea más a la vista.
    */
    return (
      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={() => setAbierto(true)}
          className={`${BOTON.secundario} flex-1`}
        >
          <span aria-hidden className="text-sm leading-none text-oro">+</span>
          Agregar una tarea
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
    <form action={enviar} className="mt-4 space-y-3 rounded-md border border-linea bg-papel p-3">
      <input type="hidden" name="obraId" value={obraId} />

      {estado.error && <Error_>{estado.error}</Error_>}

      <div>
        <label htmlFor="descripcion" className={ETIQUETA}>
          Qué hay que hacer
        </label>
        {/*
          `required` y `maxLength` acá y no solo en la acción: el navegador
          avisa sin viajar, y con una raya de señal un viaje de ida y vuelta
          para que te diga "escribí algo" son dos segundos regalados.
        */}
        <input
          id="descripcion"
          name="descripcion"
          required
          autoFocus
          maxLength={500}
          className={CAMPO}
          placeholder="Revocar el frente"
        />
      </div>

      <div>
        <label htmlFor="rubroId" className={ETIQUETA}>
          Rubro <span className="font-normal text-apagado">(opcional)</span>
        </label>
        <select
          id="rubroId"
          name="rubroId"
          value={rubroId}
          onChange={(e) => setRubroId(e.target.value)}
          className={CAMPO}
        >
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
          {enviando ? 'Agregando…' : 'Agregar'}
        </button>
        <button type="button" onClick={() => setAbierto(false)} className={BOTON.secundario}>
          Listo
        </button>
      </div>
    </form>
  );
}
