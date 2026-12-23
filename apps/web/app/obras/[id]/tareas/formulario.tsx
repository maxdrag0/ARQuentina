'use client';

import { useActionState, useState } from 'react';
import type { Rubro } from '@arquentina/db';
import { BOTON, CAMPO, ETIQUETA, Error_, APAGADO } from '@/components/ui';
import { agregar, type Resultado } from './acciones';

export function Formulario({ obraId, rubros }: { obraId: string; rubros: Rubro[] }) {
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
    return (
      <div className="mt-6">
        <button type="button" onClick={() => setAbierto(true)} className={BOTON.secundario}>
          Agregar una tarea
        </button>
      </div>
    );
  }

  return (
    <form action={enviar} className="mt-6 space-y-4 rounded-lg border border-neutral-200 p-4 dark:border-neutral-800">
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
          Rubro <span className={`font-normal ${APAGADO}`}>(opcional)</span>
        </label>
        <select
          id="rubroId"
          name="rubroId"
          value={rubroId}
          onChange={(e) => setRubroId(e.target.value)}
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

      {/*
        Los botones se apilan en el celular y se ponen en fila recién cuando hay
        lugar: uno al lado del otro a 375 px deja dos blancos de 44 px pegados,
        que con guantes es un toque a la suerte.
      */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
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
