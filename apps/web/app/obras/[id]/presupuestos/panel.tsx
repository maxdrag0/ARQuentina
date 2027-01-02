'use client';

import { useActionState, useEffect, useState, useTransition } from 'react';
import { MONEDAS, formatear, formatearFecha, rotuloDelRenglon } from '@arquentina/core';
import type { PresupuestoEnLista, RenglonDePresupuesto } from '@arquentina/db';
import { BOTON, CAMPO, ETIQUETA, Error_, ROTULO, Tarjeta, Vacio } from '@/components/ui';
import {
  abrirATodos,
  ajustar,
  anular,
  cargar,
  dejarDeMostrarA,
  eliminar,
  mostrarA,
  type EstadoDelFormulario,
  type Resultado,
} from './acciones';

interface Persona {
  usuarioId: string;
  nombre: string;
}

export function Panel({
  obraId,
  pais,
  principal,
  secundaria,
  presupuestos,
  miembros,
  administra,
  hoy,
}: {
  obraId: string;
  pais: string;
  principal: string;
  secundaria: string | null;
  presupuestos: PresupuestoEnLista[];
  miembros: Persona[];
  administra: boolean;
  hoy: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [, empezar] = useTransition();

  const correr = (accion: () => Promise<Resultado>) => {
    setError(null);
    empezar(async () => {
      const r = await accion();
      if (r.error) setError(r.error);
    });
  };

  return (
    <>
      {administra && (
        <div className="mt-4">
          {cargando ? (
            <Nuevo
              obraId={obraId}
              principal={principal}
              secundaria={secundaria}
              hoy={hoy}
              cerrar={() => setCargando(false)}
            />
          ) : (
            <button type="button" onClick={() => setCargando(true)} className={BOTON.grande}>
              <span aria-hidden>+</span> Nuevo presupuesto
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="mt-3">
          <Error_>{error}</Error_>
        </div>
      )}

      {presupuestos.length === 0 ? (
        <Vacio>
          {administra
            ? 'Todavía no cargaste ninguno. Plomería, electricidad, honorarios: cada uno con lo que cuesta y lo que queda.'
            : 'Acá no hay nada para mostrarte todavía.'}
        </Vacio>
      ) : (
        <ul className="mt-4 space-y-3">
          {presupuestos.map((p) => (
            <Fila
              key={p.id}
              obraId={obraId}
              pais={pais}
              presupuesto={p}
              miembros={miembros}
              administra={administra}
              hoy={hoy}
              correr={correr}
            />
          ))}
        </ul>
      )}
    </>
  );
}

/*
  Un presupuesto.

  Las tres cifras van apiladas y no en fila: a 375 px tres montos de siete
  dígitos al lado no entran, y ya se rompió una vez así con los presupuestos
  saliéndose de la tarjeta.
*/
function Fila({
  obraId,
  pais,
  presupuesto: p,
  miembros,
  administra,
  hoy,
  correr,
}: {
  obraId: string;
  pais: string;
  presupuesto: PresupuestoEnLista;
  miembros: Persona[];
  administra: boolean;
  hoy: string;
  correr: (accion: () => Promise<Resultado>) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [ajustando, setAjustando] = useState(false);

  const costo = Number(p.costo);
  const pagado = Number(p.pagado);
  const saldo = Number(p.saldo);
  const plata = (n: number) => formatear(n, p.moneda, { pais });

  /*
    Puede pasar de 100 y la barra se llena entera en ladrillo. No se recorta:
    que un presupuesto esté pasado es justo lo que hay que ver de un vistazo.
  */
  const usado = costo === 0 ? 0 : Math.round((pagado / costo) * 100);
  const pasado = saldo < 0;

  return (
    <li>
      <Tarjeta className="overflow-hidden">
        <div className="px-4 pt-3">
          <div className="flex items-start justify-between gap-2">
            <h3 className="ancho-titulo min-w-0 flex-1 truncate text-[15px] font-semibold">
              {p.nombre}
            </h3>
            <span className={`${ROTULO} shrink-0 pt-0.5`}>{p.moneda}</span>
          </div>

          <p
            className={
              'ancho-cifra mt-2 text-[28px] font-semibold leading-none tabular-nums sm:text-[32px] ' +
              (pasado ? 'text-ladrillo' : 'text-oro')
            }
          >
            {plata(saldo)}
          </p>
          <p className={`${ROTULO} mt-1`}>{pasado ? 'Pasado del presupuesto' : 'Queda'}</p>

          <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-linea-suave">
            <div
              className={`h-full ${pasado ? 'bg-ladrillo' : 'bg-oro'}`}
              style={{ width: `${Math.min(usado, 100)}%` }}
            />
          </div>

          <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-[13px] tabular-nums">
            <dt className="text-apagado">Costo</dt>
            <dd className="text-right font-semibold">{plata(costo)}</dd>
            <dt className="text-apagado">Pagado</dt>
            <dd className="text-right font-semibold">{plata(pagado)}</dd>
          </dl>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-linea-suave px-4 py-2">
          <span className="min-w-0 truncate text-[11px] text-apagado">
            {administra ? quienLoVe(p) : 'Te lo compartieron'}
          </span>
          <button
            type="button"
            onClick={() => setAbierto(!abierto)}
            aria-expanded={abierto}
            className="shrink-0 text-[11px] font-semibold text-apagado transition-colors hover:text-tinta"
          >
            {abierto ? 'Cerrar' : 'Ver detalle'}
          </button>
        </div>

        {abierto && (
          <div className="border-t border-linea-suave bg-claro/40 px-4 py-3">
            <Renglones
              obraId={obraId}
              pais={pais}
              moneda={p.moneda}
              renglones={p.renglones}
              administra={administra}
              correr={correr}
            />

            {p.egresos > 0 && (
              <p className="mt-3 text-[11px] text-apagado">
                {p.egresos === 1
                  ? 'Un egreso del libro se descuenta de acá.'
                  : `${p.egresos} egresos del libro se descuentan de acá.`}
              </p>
            )}

            {administra && (
              <>
                <div className="mt-3 border-t border-linea-suave pt-3">
                  {ajustando ? (
                    <Ajuste
                      obraId={obraId}
                      presupuestoId={p.id}
                      moneda={p.moneda}
                      hoy={hoy}
                      cerrar={() => setAjustando(false)}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAjustando(true)}
                      className={BOTON.secundario}
                    >
                      Adicional o quita
                    </button>
                  )}
                </div>

                <Compartir
                  obraId={obraId}
                  presupuesto={p}
                  miembros={miembros}
                  correr={correr}
                />

                <div className="mt-3 border-t border-linea-suave pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        confirm(
                          `¿Eliminar "${p.nombre}"? Los egresos que lo descontaban quedan en el libro, sin la marca.`,
                        )
                      ) {
                        correr(() => eliminar(obraId, p.id));
                      }
                    }}
                    className={BOTON.peligro}
                  >
                    Eliminar este presupuesto
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </Tarjeta>
    </li>
  );
}

const quienLoVe = (p: PresupuestoEnLista): string => {
  if (p.visibleParaTodos) return 'Lo ven todos los de la obra';
  if (p.accesos.length === 0) return 'Solo vos';
  return `Vos y ${p.accesos.map((a) => a.nombre).join(', ')}`;
};

// ───────────────────────────────────────────────────────────── renglones

function Renglones({
  obraId,
  pais,
  moneda,
  renglones,
  administra,
  correr,
}: {
  obraId: string;
  pais: string;
  moneda: string;
  renglones: RenglonDePresupuesto[];
  administra: boolean;
  correr: (accion: () => Promise<Resultado>) => void;
}) {
  if (renglones.length === 0) {
    return <p className="text-[13px] text-apagado">Sin renglones.</p>;
  }

  return (
    <ul className="space-y-2">
      {renglones.map((r) => {
        const monto = Number(r.monto);
        const anulado = Boolean(r.anuladoEn);
        /*
          El original y lo pagado antes llevan de motivo el mismo texto que su
          rótulo, porque los escribe la app y no una persona. Repetirlo daba
          "Presupuesto original / Presupuesto original · 02/01/2027" en dos
          renglones seguidos.
        */
        const rotulo = rotuloDelRenglon({ tipo: r.tipo, monto });
        const repetido = rotulo === r.motivo;
        return (
          <li key={r.id} className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className={`text-[13px] leading-snug ${anulado ? 'text-apagado line-through' : ''}`}>
                {r.motivo}
              </p>
              <p className="text-[11px] text-apagado">
                {repetido ? '' : `${rotulo} · `}
                {formatearFecha(r.fecha)}
                {anulado && ` · anulado: ${r.motivoAnulado}`}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <span
                className={
                  'text-[13px] font-semibold tabular-nums ' +
                  (anulado ? 'text-apagado line-through' : monto < 0 ? 'text-ladrillo' : '')
                }
              >
                {formatear(monto, moneda, { pais })}
              </span>
              {/*
                El original no se anula: sin él el presupuesto no tiene costo y
                la pantalla mostraría cero sin decir por qué. Para borrar todo
                está eliminar el presupuesto.
              */}
              {administra && !anulado && r.tipo === 'ajuste' && (
                <button
                  type="button"
                  aria-label="Anular este renglón"
                  onClick={() => {
                    const motivo = prompt('¿Por qué lo anulás? Queda a la vista.');
                    if (motivo?.trim()) correr(() => anular(obraId, r.id, motivo));
                  }}
                  className={BOTON.icono}
                >
                  ✕
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// ──────────────────────────────────────────────────────────── compartir

function Compartir({
  obraId,
  presupuesto: p,
  miembros,
  correr,
}: {
  obraId: string;
  presupuesto: PresupuestoEnLista;
  miembros: Persona[];
  correr: (accion: () => Promise<Resultado>) => void;
}) {
  const conAcceso = new Set(p.accesos.map((a) => a.usuarioId));

  return (
    <div className="mt-3 border-t border-linea-suave pt-3">
      <p className={ETIQUETA}>Quién lo ve</p>

      <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-2.5">
        <input
          type="checkbox"
          checked={p.visibleParaTodos}
          onChange={(e) => correr(() => abrirATodos(obraId, p.id, e.target.checked))}
          className="size-4 accent-oro"
        />
        <span className="text-[13px]">Todos los de la obra</span>
      </label>

      {/*
        Con el presupuesto abierto a todos, la lista de a uno no decide nada:
        dejarla tocable haría creer que sacarle el acceso a alguien lo esconde.
      */}
      {!p.visibleParaTodos && (
        <ul className="mt-1 space-y-0.5">
          {miembros.length === 0 ? (
            <li className="py-2 text-[11px] text-apagado">
              Todavía no hay nadie más en la obra.
            </li>
          ) : (
            miembros.map((m) => (
              <li key={m.usuarioId}>
                <label className="flex min-h-11 cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={conAcceso.has(m.usuarioId)}
                    onChange={(e) =>
                      correr(() =>
                        e.target.checked
                          ? mostrarA(obraId, p.id, m.usuarioId)
                          : dejarDeMostrarA(obraId, p.id, m.usuarioId),
                      )
                    }
                    className="size-4 accent-oro"
                  />
                  <span className="min-w-0 truncate text-[13px]">{m.nombre}</span>
                </label>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

// ───────────────────────────────────────────────────────── formularios

function Nuevo({
  obraId,
  principal,
  secundaria,
  hoy,
  cerrar,
}: {
  obraId: string;
  principal: string;
  secundaria: string | null;
  hoy: string;
  cerrar: () => void;
}) {
  const [estado, enviar, enviando] = useActionState<EstadoDelFormulario, FormData>(cargar, {});
  const [moneda, setMoneda] = useState(principal);
  const [yaPago, setYaPago] = useState(false);

  useEffect(() => {
    if (estado.listo) cerrar();
  }, [estado.listo, cerrar]);

  return (
    <Tarjeta className="p-4">
      <form action={enviar} className="space-y-3">
        <input type="hidden" name="obraId" value={obraId} />
        <input type="hidden" name="fecha" value={hoy} />

        {estado.error && <Error_>{estado.error}</Error_>}

        <div>
          <label htmlFor="nombre" className={ETIQUETA}>
            De qué es
          </label>
          <input
            id="nombre"
            name="nombre"
            required
            autoFocus
            maxLength={120}
            className={CAMPO}
            placeholder="Plomería"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="costo" className={ETIQUETA}>
              Cuánto cuesta
            </label>
            <input
              id="costo"
              name="costo"
              required
              inputMode="decimal"
              className={`${CAMPO} tabular-nums`}
              placeholder="2.300.000"
            />
          </div>
          {secundaria ? (
            <div>
              <label htmlFor="moneda" className={ETIQUETA}>
                En qué moneda
              </label>
              <select
                id="moneda"
                name="moneda"
                value={moneda}
                className={CAMPO}
                onChange={(e) => setMoneda(e.target.value)}
              >
                {[principal, secundaria].map((c) => (
                  <option key={c} value={c}>
                    {c} — {MONEDAS[c]?.nombre ?? c}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <input type="hidden" name="moneda" value={principal} />
          )}
        </div>

        {/*
          Lo que queda es opcional y casi siempre sobra: un presupuesto nuevo no
          tiene nada pagado. Pedirlo siempre sería un campo de más en la pantalla
          que se usa parado en una obra.
        */}
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5">
          <input
            type="checkbox"
            checked={yaPago}
            onChange={(e) => setYaPago(e.target.checked)}
            className="size-4 accent-oro"
          />
          <span className="text-[13px]">Ya pagué una parte de esto</span>
        </label>

        {yaPago && (
          <div>
            <label htmlFor="saldo" className={ETIQUETA}>
              Cuánto queda por pagar
            </label>
            <input
              id="saldo"
              name="saldo"
              inputMode="decimal"
              className={`${CAMPO} tabular-nums`}
              placeholder="1.800.000"
            />
            <p className="mt-1.5 text-xs leading-relaxed text-apagado">
              La diferencia queda anotada como pagado antes de cargarlo acá. De ahí en más el
              saldo lo mueven los egresos del libro.
            </p>
          </div>
        )}

        <div className="flex items-center gap-2 border-t border-linea-suave pt-3">
          <button type="submit" disabled={enviando} className={BOTON.principal}>
            {enviando ? 'Guardando…' : 'Guardar'}
          </button>
          <button type="button" onClick={cerrar} className={BOTON.secundario}>
            Cancelar
          </button>
        </div>
      </form>
    </Tarjeta>
  );
}

function Ajuste({
  obraId,
  presupuestoId,
  moneda,
  hoy,
  cerrar,
}: {
  obraId: string;
  presupuestoId: string;
  moneda: string;
  hoy: string;
  cerrar: () => void;
}) {
  const [estado, enviar, enviando] = useActionState<EstadoDelFormulario, FormData>(ajustar, {});
  const [direccion, setDireccion] = useState<'adicional' | 'quita'>('adicional');

  useEffect(() => {
    if (estado.listo) cerrar();
  }, [estado.listo, cerrar]);

  return (
    <form action={enviar} className="space-y-3">
      <input type="hidden" name="obraId" value={obraId} />
      <input type="hidden" name="presupuestoId" value={presupuestoId} />
      <input type="hidden" name="moneda" value={moneda} />
      <input type="hidden" name="fecha" value={hoy} />
      <input type="hidden" name="direccion" value={direccion} />

      {estado.error && <Error_>{estado.error}</Error_>}

      <div className="flex gap-2">
        {(
          [
            { valor: 'adicional', texto: 'Adicional', signo: '+', color: 'text-verde' },
            { valor: 'quita', texto: 'Quita', signo: '−', color: 'text-ladrillo' },
          ] as const
        ).map((d) => (
          <button
            key={d.valor}
            type="button"
            onClick={() => setDireccion(d.valor)}
            aria-pressed={direccion === d.valor}
            className={
              'flex flex-1 items-center justify-center gap-1.5 rounded-md border px-2 py-2 transition-colors ' +
              (direccion === d.valor
                ? 'border-tinta bg-tinta text-claro'
                : 'border-linea bg-papel hover:border-apagado/40')
            }
          >
            <span
              aria-hidden
              className={`text-base leading-none ${direccion === d.valor ? 'text-oro-vivo' : d.color}`}
            >
              {d.signo}
            </span>
            <span className="text-[11px] font-semibold">{d.texto}</span>
          </button>
        ))}
      </div>

      <div>
        <label htmlFor={`motivo-${presupuestoId}`} className={ETIQUETA}>
          De qué es
        </label>
        <input
          id={`motivo-${presupuestoId}`}
          name="motivo"
          required
          autoFocus
          maxLength={300}
          className={CAMPO}
          placeholder="Cambio de grifería, lo pidió el cliente"
        />
      </div>

      <div>
        <label htmlFor={`monto-${presupuestoId}`} className={ETIQUETA}>
          Cuánto, en {moneda}
        </label>
        <input
          id={`monto-${presupuestoId}`}
          name="monto"
          required
          inputMode="decimal"
          className={`${CAMPO} tabular-nums`}
          placeholder="300.000"
        />
      </div>

      <div className="flex items-center gap-2">
        <button type="submit" disabled={enviando} className={BOTON.principal}>
          {enviando ? 'Guardando…' : 'Guardar'}
        </button>
        <button type="button" onClick={cerrar} className={BOTON.secundario}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
