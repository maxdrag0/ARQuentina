'use client';

import { useOptimistic, useState, useTransition, type ReactNode } from 'react';
import { escribirCantidad } from '@arquentina/core';
import type { Material } from '@arquentina/db';
import { APAGADO, BOTON, Error_, Vacio } from '@/components/ui';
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
}: {
  obraId: string;
  materiales: Material[];
  esAdmin: boolean;
}) {
  const [filtro, setFiltro] = useState<Filtro>('pendientes');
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
        {esAdmin && ' Cargá el primer material acá abajo.'}
      </Vacio>
    );
  }

  return (
    <section className="mt-6">
      {/*
        Por defecto se ven los pendientes: la pregunta que trae a alguien a esta
        pantalla es qué falta comprar, no qué se compró.
      */}
      <div className="flex flex-wrap gap-2">
        <Solapa activa={filtro === 'pendientes'} onClick={() => setFiltro('pendientes')}>
          Por comprar <Cuenta>{pendientes.length}</Cuenta>
        </Solapa>
        <Solapa activa={filtro === 'comprados'} onClick={() => setFiltro('comprados')}>
          Comprados <Cuenta>{comprados.length}</Cuenta>
        </Solapa>
      </div>

      {error && (
        <div className="mt-4">
          <Error_>{error}</Error_>
        </div>
      )}

      {visibles.length === 0 ? (
        <p className={`mt-6 text-sm ${APAGADO}`}>
          {filtro === 'pendientes'
            ? 'No queda nada por comprar.'
            : 'Todavía no se compró nada.'}
        </p>
      ) : (
        <div className="mt-2">
          {agrupar(visibles).map((grupo) => (
            <div key={grupo.clave} className="mt-6">
              <h3 className={`text-xs font-medium uppercase tracking-wide ${APAGADO}`}>
                {grupo.rubro ?? 'Sin rubro'}
              </h3>
              <ul className="mt-1 divide-y divide-neutral-200 dark:divide-neutral-800">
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
            </div>
          ))}
        </div>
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

function Solapa({
  activa,
  onClick,
  children,
}: {
  activa: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activa}
      className={activa ? BOTON.principal : BOTON.secundario}
    >
      {children}
    </button>
  );
}

const Cuenta = ({ children }: { children: ReactNode }) => (
  <span className="tabular-nums opacity-70">{children}</span>
);

/*
  La fila entera es el botón, no un cuadradito de 20 px: esto se toca parado en
  una obra, con el dedo, a veces con guantes. Los 44 px de alto los pone
  `min-h-11`, igual que en el resto de la app.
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

  if (!esAdmin) {
    return (
      <li className="flex min-h-11 items-center gap-3 py-2">
        <Texto descripcion={material.descripcion} cantidad={cantidad} comprado={material.comprado} />
      </li>
    );
  }

  /*
    La pregunta ocupa la fila entera en vez de abrir un cartel: en el celular un
    diálogo tapa la lista y hay que volver a buscar dónde se estaba.
  */
  if (confirmando) {
    return (
      <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm">
          ¿Sacamos <span className="font-medium">{material.descripcion}</span> de la lista?
        </p>
        <div className="flex gap-2">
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
    <li className="flex items-center gap-1">
      <button
        type="button"
        onClick={onMarcar}
        aria-pressed={material.comprado}
        className="flex min-h-11 flex-1 items-center gap-3 py-2 text-left"
      >
        <Casilla marcada={material.comprado} />
        <Texto descripcion={material.descripcion} cantidad={cantidad} comprado={material.comprado} />
      </button>
      <button
        type="button"
        onClick={onPreguntar}
        aria-label={`Eliminar ${material.descripcion}`}
        /* Rojo solo en el signo: un botón rojo entero, al lado del otro, se toca sin querer. */
        className="flex min-h-11 w-11 shrink-0 items-center justify-center rounded-md text-lg text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
      >
        ×
      </button>
    </li>
  );
}

function Casilla({ marcada }: { marcada: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex size-6 shrink-0 items-center justify-center rounded border text-sm ${
        marcada
          ? 'border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900'
          : 'border-neutral-400 dark:border-neutral-600'
      }`}
    >
      {marcada ? '✓' : ''}
    </span>
  );
}

/*
  La cantidad va al lado de la descripción y no debajo: "2,75 m³" son siete
  caracteres, no un monto de siete cifras. La descripción es la que envuelve
  cuando no entra, por eso lleva `min-w-0`.
*/
function Texto({
  descripcion,
  cantidad,
  comprado,
}: {
  descripcion: string;
  cantidad: string | null;
  comprado: boolean;
}) {
  return (
    <span className="flex min-w-0 flex-1 items-baseline justify-between gap-3">
      <span className={`min-w-0 ${comprado ? `line-through ${APAGADO}` : ''}`}>{descripcion}</span>
      {cantidad && (
        <span className={`shrink-0 font-mono text-sm tabular-nums ${APAGADO}`}>{cantidad}</span>
      )}
    </span>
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
