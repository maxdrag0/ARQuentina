'use client';

import { useOptimistic, useState, useTransition } from 'react';
import { diaEn, formatearFecha } from '@arquentina/core';
import type { Tarea } from '@arquentina/db';
import { BOTON, FILTRO, Seccion, Vacio, Error_ } from '@/components/ui';
import { guardarPreferencia } from '@/app/cookies/acciones';
import { borrar, marcar } from './acciones';

type Filtro = 'pendientes' | 'terminadas' | 'todas';

type Cambio =
  | { que: 'marcar'; id: string; hecha: boolean }
  | { que: 'borrar'; id: string };

/*
  Una tarea más el lado en el que la pone el SERVIDOR.

  Los dos datos hacen falta por separado: `tarea.hecha` puede estar adelantado
  —es el valor optimista, el que cambia en el toque— mientras que `enTerminadas`
  es lo que la base todavía dice. Uno decide cómo se ve la fila, el otro en qué
  lista vive. Ver `Lista` para por qué no son el mismo.
*/
interface Fila {
  tarea: Tarea;
  enTerminadas: boolean;
}

interface Grupo {
  /* El id del rubro y no su nombre: una obra puede crearse un rubro propio que
     se llame igual que uno de los de fábrica, y dos grupos con la misma clave
     hacen que React mezcle las filas de uno con las del otro. */
  id: string;
  nombre: string;
  filas: Fila[];
}

export function Lista({
  obraId,
  tareas,
  esAdmin,
  miNombre,
  pais,
  filtroInicial,
}: {
  obraId: string;
  tareas: Tarea[];
  esAdmin: boolean;
  miNombre: string;
  /* Para decir qué día se terminó una tarea en la hora de la obra, no en UTC. */
  pais: string;
  /* Cómo dejaste esta pantalla la última vez, si aceptaste esa cookie. */
  filtroInicial: Filtro;
}) {
  /*
    Por defecto se ven las pendientes: en la obra la pregunta es "qué falta",
    no "qué hicimos". Lo hecho se consulta cuando alguien discute.

    Si la persona aceptó las cookies de preferencias, arranca como la dejó. El
    valor viene del servidor y no se lee acá para que la pantalla no parpadee
    mostrando un filtro y cambiando al otro.
  */
  const [filtro, setFiltro] = useState<Filtro>(filtroInicial);
  const [error, setError] = useState<string | null>(null);
  const [, empezar] = useTransition();

  /*
    El tilde tiene que cambiar en el toque. En una obra la señal es de una
    raya: esperar la respuesta del servidor para pintar el tilde son dos
    segundos mirando un botón que no hizo nada, y a los dos segundos la persona
    toca de nuevo. React deja el cambio puesto mientras la acción viaja y lo
    deshace solo si vuelve con error.
  */
  const [vista, aplicar] = useOptimistic(tareas, (actuales: Tarea[], cambio: Cambio) => {
    if (cambio.que === 'borrar') return actuales.filter((t) => t.id !== cambio.id);
    return actuales.map((t) =>
      t.id === cambio.id
        ? {
            ...t,
            hecha: cambio.hecha,
            /*
              Quién y cuándo también se adelantan. Si se dejaran como estaban,
              la línea "la dio por hecha fulano" aparecería un segundo después
              que el tilde, y ese parpadeo se lee como que algo falló.
            */
            hechaPor: cambio.hecha ? miNombre : null,
            hechaEn: cambio.hecha ? new Date() : null,
          }
        : t,
    );
  });

  function cambiar(cambio: Cambio) {
    setError(null);
    empezar(async () => {
      aplicar(cambio);
      const resultado =
        cambio.que === 'marcar'
          ? await marcar(obraId, cambio.id, cambio.hecha)
          : await borrar(obraId, cambio.id);
      if (resultado.error) setError(resultado.error);
    });
  }

  /*
    En qué lista va cada tarea lo decide el servidor, no el tilde optimista.

    Si lo decidiera el tilde, dar algo por hecho en "Pendientes" haría
    desaparecer la fila en el mismo toque: no se vería el tilde que cambió —que
    es todo el punto— y un toque equivocado no se podría deshacer sin irse a
    otro filtro a buscarlo. Así, la fila se queda tildada un segundo y recién se
    va cuando la base lo confirmó. Lo mismo vale para el orden adentro del
    rubro: una fila que salta de lugar al tocarla se siente como un error.

    Eliminar sí sale al toque, porque ahí la fila se va igual y dejarla puesta
    invitaría a tocar de nuevo.
  */
  const enServidor = new Map(tareas.map((t) => [t.id, t.hecha]));
  const filas: Fila[] = vista.map((tarea) => ({
    tarea,
    enTerminadas: enServidor.get(tarea.id) ?? tarea.hecha,
  }));

  const cuantas = {
    pendientes: filas.filter((f) => !f.enTerminadas).length,
    terminadas: filas.filter((f) => f.enTerminadas).length,
    todas: filas.length,
  };

  const entra = (f: Fila) =>
    filtro === 'todas' ? true : filtro === 'pendientes' ? !f.enTerminadas : f.enTerminadas;

  const grupos = agrupar(filas);
  const hayAlgoQueMostrar = filas.some(entra);

  return (
    <>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {(
          [
            ['pendientes', 'Pendientes'],
            ['terminadas', 'Terminadas'],
            ['todas', 'Todas'],
          ] as Array<[Filtro, string]>
        ).map(([valor, texto]) => (
          <button
            key={valor}
            type="button"
            aria-pressed={filtro === valor}
            onClick={() => {
              setFiltro(valor);
              /* De fondo. Si no aceptó las cookies, la acción no guarda nada. */
              empezar(() => {
                void guardarPreferencia({ tareas: valor });
              });
            }}
            className={FILTRO(filtro === valor)}
          >
            {texto} <span className="tabular-nums opacity-55">{cuantas[valor]}</span>
          </button>
        ))}
      </div>

      {error && (
        <div className="mt-3">
          <Error_>{error}</Error_>
        </div>
      )}

      {tareas.length === 0 ? (
        <Vacio>
          Todavía no hay tareas. {esAdmin ? 'Cargá la primera y agrupala por rubro.' : ''}
        </Vacio>
      ) : !hayAlgoQueMostrar ? (
        <Vacio>
          {filtro === 'pendientes'
            ? 'No queda nada pendiente. Está todo hecho.'
            : 'Todavía no hay ninguna tarea terminada.'}
        </Vacio>
      ) : (
        grupos.map((grupo) => {
          const aMostrar = grupo.filas.filter(entra);
          if (aMostrar.length === 0) return null;

          const hechas = grupo.filas.filter((f) => f.enTerminadas).length;

          return (
            <Seccion
              key={grupo.id}
              titulo={grupo.nombre}
              /*
                Cuántas van, sobre el total del rubro y no sobre lo que el
                filtro deja ver: parado en la obra lo que se quiere saber es
                cuánto le falta al gremio, y ese número no puede cambiar
                porque alguien tocó un filtro.
              */
              accion={
                <span className="shrink-0 text-[11px] tabular-nums text-apagado">
                  {hechas} de {grupo.filas.length} hechas
                </span>
              }
            >
              <ul className="space-y-1.5">
                {aMostrar.map((fila) => (
                  <FilaDeTarea
                    key={fila.tarea.id}
                    tarea={fila.tarea}
                    esAdmin={esAdmin}
                    cambiar={cambiar}
                    pais={pais}
                  />
                ))}
              </ul>
            </Seccion>
          );
        })
      )}
    </>
  );
}

function FilaDeTarea({
  tarea,
  esAdmin,
  cambiar,
  pais,
}: {
  tarea: Tarea;
  esAdmin: boolean;
  cambiar: (cambio: Cambio) => void;
  /* Para decir el día en la hora de la obra, no en UTC. */
  pais: string;
}) {
  /*
    Eliminar pide confirmación en la fila misma y no en un cartel del
    navegador: en el celular un `confirm()` tapa la pantalla y no dice cuál de
    las tareas es la que se va.
  */
  const [confirmando, setConfirmando] = useState(false);

  /*
    La fila entera es el objetivo del dedo, no un botón al costado.

    Así el área que se toca para dar algo por hecho mide los 44 px de alto de
    la fila y todo su ancho, y encima la pantalla queda la mitad de alta que
    con un botón por tarea. La ✕ de eliminar queda chica justamente porque no
    se quiere que se toque sin querer.
  */
  const texto = (
    <>
      <span
        className={`block text-sm leading-snug ${tarea.hecha ? 'text-apagado line-through' : 'text-tinta'}`}
      >
        {tarea.descripcion}
      </span>

      {/*
        Quién la dio por hecha y cuándo. Se paga por tarea terminada, así que
        "hecha" sin firma no sirve el día que alguien discute.
      */}
      {tarea.hecha && (
        <span className="mt-0.5 block text-[11px] text-apagado">
          {tarea.hechaPor ? `La dio por hecha ${tarea.hechaPor}` : 'Hecha'}
          {tarea.hechaEn && ` · ${formatearFecha(diaEn(tarea.hechaEn, pais))}`}
        </span>
      )}
    </>
  );

  return (
    <li className="rounded-md border border-linea bg-papel">
      <div className="flex items-center gap-2 pr-1.5">
        {esAdmin ? (
          <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3 py-2 pl-3">
            <input
              type="checkbox"
              checked={tarea.hecha}
              onChange={() => cambiar({ que: 'marcar', id: tarea.id, hecha: !tarea.hecha })}
              aria-label={tarea.hecha ? 'Dar por pendiente' : 'Dar por hecha'}
              className="size-[17px] shrink-0 accent-oro"
            />
            <span className="min-w-0 flex-1">{texto}</span>
          </label>
        ) : (
          <div className="flex min-h-11 flex-1 items-center gap-3 py-2 pl-3">
            {/* Quien solo mira ve el estado, no un tilde que no puede tocar. */}
            <span aria-hidden className="w-[17px] shrink-0 text-center text-xs text-oro">
              {tarea.hecha ? '✓' : ''}
            </span>
            <span className="min-w-0 flex-1">{texto}</span>
          </div>
        )}

        {esAdmin && !confirmando && (
          <button
            type="button"
            aria-label="Eliminar la tarea"
            onClick={() => setConfirmando(true)}
            className={BOTON.icono}
          >
            <span aria-hidden className="text-[13px]">✕</span>
          </button>
        )}
      </div>

      {/*
        La confirmación ocupa un renglón entero debajo: al lado de la
        descripción, a 375 px, los dos botones quedarían de tres letras de ancho.
      */}
      {confirmando && (
        <div className="flex flex-wrap items-center gap-2 border-t border-linea-suave px-3 py-2">
          <p className="flex-1 text-xs text-apagado">¿La eliminás de la lista?</p>
          <button
            type="button"
            onClick={() => {
              setConfirmando(false);
              cambiar({ que: 'borrar', id: tarea.id });
            }}
            className={BOTON.peligro}
          >
            Eliminar
          </button>
          <button type="button" onClick={() => setConfirmando(false)} className={BOTON.secundario}>
            No
          </button>
        </div>
      )}
    </li>
  );
}

/*
  Agrupado por rubro porque en la obra se trabaja por gremio: el plomero quiere
  ver lo suyo junto, no mezclado con la pintura según el orden en que alguien
  cargó la lista.

  `tareasDe` ya vuelve ordenada por el orden del rubro, así que alcanza con
  respetar el orden en que aparecen. Las que no tienen rubro van al final: son
  el cajón de sastre y arriba empujarían abajo al trabajo de verdad.
*/
function agrupar(filas: Fila[]): Grupo[] {
  const porRubro = new Map<string, Grupo>();
  const sinRubro: Grupo = { id: 'sin-rubro', nombre: 'Sin rubro', filas: [] };

  for (const fila of filas) {
    const { rubroId, rubro } = fila.tarea;
    if (!rubroId || !rubro) {
      sinRubro.filas.push(fila);
      continue;
    }

    const grupo = porRubro.get(rubroId);
    if (grupo) grupo.filas.push(fila);
    else porRubro.set(rubroId, { id: rubroId, nombre: rubro, filas: [fila] });
  }

  const grupos = [...porRubro.values()];

  /*
    Dentro del rubro, lo pendiente antes que lo hecho. Importa con el filtro en
    "Todas": lo que falta es lo que se vino a ver, y queda arriba sin tener que
    saltear tachados. El `sort` de JavaScript es estable, así que entre dos
    pendientes se mantiene el orden de carga.
  */
  for (const grupo of [...grupos, sinRubro]) {
    grupo.filas.sort((a, b) => Number(a.enTerminadas) - Number(b.enTerminadas));
  }

  if (sinRubro.filas.length > 0) grupos.push(sinRubro);
  return grupos;
}
