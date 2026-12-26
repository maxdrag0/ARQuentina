'use client';

import { useOptimistic, useState, useTransition } from 'react';
import { escribirCantidad } from '@arquentina/core';
import type { Material } from '@arquentina/db';
import { BOTON, Error_, FILTRO, Seccion, Vacio } from '@/components/ui';
import { guardarPreferencia } from '@/app/cookies/acciones';
import { borrar, marcar } from './acciones';

type Filtro = 'pendientes' | 'comprados';

type Cambio =
  | { tipo: 'marcar'; id: string; comprado: boolean }
  | { tipo: 'borrar'; id: string };

interface Grupo {
  clave: string;
  rubro: string | null;
  items: Material[];
}

export function Lista({
  obraId,
  materiales,
  esAdmin,
  filtroInicial,
}: {
  obraId: string;
  materiales: Material[];
  esAdmin: boolean;
  /* Cómo dejaste esta pantalla la última vez, si aceptaste esa cookie. */
  filtroInicial: Filtro;
}) {
  const [filtro, setFiltro] = useState<Filtro>(filtroInicial);
  const [error, setError] = useState<string | null>(null);
  /*
    Eliminar pregunta una vez. El botón queda al lado del que marca comprado y
    los dos se tocan con el dedo: sin este paso, un roce borra un material que
    alguien escribió y desde la pantalla no hay forma de traerlo de vuelta.
  */
  const [porBorrar, setPorBorrar] = useState<string | null>(null);
  const [, empezar] = useTransition();

  /*
    `useOptimistic` y no un `useState` con la lista: en una obra la señal es
    mala y el tilde tiene que aparecer cuando se levanta el dedo, no cuando
    contesta el servidor. Si la acción falla, React devuelve la lista del
    servidor sola y abajo aparece el motivo.
  */
  const [lista, aplicar] = useOptimistic(materiales, (actual: Material[], cambio: Cambio) =>
    cambio.tipo === 'borrar'
      ? actual.filter((m) => m.id !== cambio.id)
      : actual.map((m) => (m.id === cambio.id ? { ...m, comprado: cambio.comprado } : m)),
  );

  const pendientes = lista.filter((m) => !m.comprado);
  const comprados = lista.filter((m) => m.comprado);
  const visibles = filtro === 'pendientes' ? pendientes : comprados;

  function cambiar(cambio: Cambio) {
    /*
      El `await` va adentro de la transición a propósito: mientras no termine,
      lo que se ve es lo optimista. Afuera, la pantalla volvería al estado
      viejo en el frame siguiente y el tilde parpadearía.
    */
    empezar(async () => {
      setError(null);
      setPorBorrar(null);
      aplicar(cambio);
      const r =
        cambio.tipo === 'borrar'
          ? await borrar(obraId, cambio.id)
          : await marcar(obraId, cambio.id, cambio.comprado);
      if (r.error) setError(r.error);
    });
  }

  if (lista.length === 0) {
    return (
      <Vacio>
        Todavía no hay nada anotado para comprar.
        {esAdmin && ' Cargá el primer material con el botón de arriba.'}
      </Vacio>
    );
  }

  return (
    <section className="mt-4">
      {/*
        Por defecto se ven los pendientes: la pregunta que trae a alguien a esta
        pantalla es qué falta comprar, no qué se compró.
      */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          aria-pressed={filtro === 'pendientes'}
          onClick={() => {
            setFiltro('pendientes');
            empezar(() => {
              void guardarPreferencia({ materiales: 'pendientes' });
            });
          }}
          className={FILTRO(filtro === 'pendientes')}
        >
          Por comprar <span className="tabular-nums opacity-55">{pendientes.length}</span>
        </button>
        <button
          type="button"
          aria-pressed={filtro === 'comprados'}
          onClick={() => {
            setFiltro('comprados');
            empezar(() => {
              void guardarPreferencia({ materiales: 'comprados' });
            });
          }}
          className={FILTRO(filtro === 'comprados')}
        >
          Comprados <span className="tabular-nums opacity-55">{comprados.length}</span>
        </button>
      </div>

      {error && (
        <div className="mt-3">
          <Error_>{error}</Error_>
        </div>
      )}

      {visibles.length === 0 ? (
        <Vacio>
          {filtro === 'pendientes' ? 'No queda nada por comprar.' : 'Todavía no se compró nada.'}
        </Vacio>
      ) : (
        agrupar(visibles).map((grupo) => (
          <Seccion
            key={grupo.clave}
            titulo={grupo.rubro ?? 'Sin rubro'}
            accion={
              <span className="shrink-0 text-[11px] tabular-nums text-apagado">
                {grupo.items.length} {grupo.items.length === 1 ? 'ítem' : 'ítems'}
              </span>
            }
          >
            <ul className="space-y-1.5">
              {grupo.items.map((m) => (
                <Fila
                  key={m.id}
                  material={m}
                  esAdmin={esAdmin}
                  confirmando={porBorrar === m.id}
                  onMarcar={() => cambiar({ tipo: 'marcar', id: m.id, comprado: !m.comprado })}
                  onPreguntar={() => setPorBorrar(m.id)}
                  onCancelar={() => setPorBorrar(null)}
                  onBorrar={() => cambiar({ tipo: 'borrar', id: m.id })}
                />
              ))}
            </ul>
          </Seccion>
        ))
      )}
    </section>
  );
}

/*
  Agrupado por rubro para que el que va al corralón compre todo lo de un rubro
  de una. Los que nadie clasificó van juntos al final: son los que entraron
  apurado o por el bot, y no tienen por qué encabezar la lista.
*/
function agrupar(materiales: Material[]): Grupo[] {
  const grupos = new Map<string, Grupo>();
  for (const m of materiales) {
    const clave = m.rubroId ?? '';
    const grupo = grupos.get(clave) ?? { clave, rubro: m.rubro, items: [] };
    grupo.items.push(m);
    grupos.set(clave, grupo);
  }

  const sinRubro = grupos.get('');
  grupos.delete('');
  const ordenados = [...grupos.values()];
  if (sinRubro) ordenados.push(sinRubro);
  return ordenados;
}

/*
  La fila entera es el objetivo del dedo: esto se toca parado en un corralón,
  a veces con guantes. Los 44 px de alto los pone `min-h-11`, igual que en
  tareas, y la ✕ queda chica justamente para que no se toque sin querer.
*/
function Fila({
  material,
  esAdmin,
  confirmando,
  onMarcar,
  onPreguntar,
  onCancelar,
  onBorrar,
}: {
  material: Material;
  esAdmin: boolean;
  confirmando: boolean;
  onMarcar: () => void;
  onPreguntar: () => void;
  onCancelar: () => void;
  onBorrar: () => void;
}) {
  const cantidad = cantidadEscrita(material);

  const texto = (
    <span className="flex min-w-0 flex-1 items-baseline justify-between gap-3">
      <span
        className={`min-w-0 text-sm leading-snug ${
          material.comprado ? 'text-apagado line-through' : 'text-tinta'
        }`}
      >
        {material.descripcion}
      </span>
      {cantidad && (
        <span className="shrink-0 text-xs font-semibold tabular-nums text-apagado">{cantidad}</span>
      )}
    </span>
  );

  if (!esAdmin) {
    return (
      <li className="rounded-md border border-linea bg-papel">
        <div className="flex min-h-11 items-center gap-3 px-3 py-2">
          <span aria-hidden className="w-[17px] shrink-0 text-center text-xs text-oro">
            {material.comprado ? '✓' : ''}
          </span>
          {texto}
        </div>
      </li>
    );
  }

  /*
    La pregunta ocupa la fila entera en vez de abrir un cartel: en el celular un
    diálogo tapa la lista y hay que volver a buscar dónde se estaba.
  */
  if (confirmando) {
    return (
      <li className="rounded-md border border-linea bg-papel px-3 py-2">
        <p className="text-xs text-apagado">
          ¿Sacamos <span className="font-semibold text-tinta">{material.descripcion}</span> de la
          lista?
        </p>
        <div className="mt-2 flex gap-2">
          <button type="button" onClick={onBorrar} className={BOTON.peligro}>
            Sacar
          </button>
          <button type="button" onClick={onCancelar} className={BOTON.secundario}>
            No
          </button>
        </div>
      </li>
    );
  }

  return (
    <li className="rounded-md border border-linea bg-papel">
      <div className="flex items-center gap-2 pr-1.5">
        <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3 py-2 pl-3">
          <input
            type="checkbox"
            checked={material.comprado}
            onChange={onMarcar}
            aria-label={material.comprado ? 'Dar por no comprado' : 'Dar por comprado'}
            className="size-[17px] shrink-0 accent-oro"
          />
          {texto}
        </label>
        <button
          type="button"
          onClick={onPreguntar}
          aria-label={`Eliminar ${material.descripcion}`}
          className={BOTON.icono}
        >
          <span aria-hidden className="text-[13px]">✕</span>
        </button>
      </div>
    </li>
  );
}

/*
  Cuántos decimales se muestran lo decide la unidad, igual que al guardarlos:
  "20 bolsas" y "2,75 m³", nunca "20,000 bolsas".
*/
function cantidadEscrita(material: Material): string | null {
  if (material.cantidad === null) return null;
  const numero = Number(material.cantidad);
  if (!Number.isFinite(numero)) return null;
  return escribirCantidad(numero, material.unidad);
}
