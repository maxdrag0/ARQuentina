'use client';

import { useActionState, useState } from 'react';
import { MONEDAS } from '@arquentina/core';
import type { Rubro } from '@arquentina/db';
import { cargar, type EstadoDelFormulario } from './acciones';

const etiqueta = 'block text-sm font-medium';
const campo =
  'mt-1.5 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2.5 ' +
  // 16 px en el celular: con menos, iOS hace zoom solo al tocar el campo.
  'text-base outline-none focus:border-neutral-900 sm:py-2 sm:text-sm ' +
  'dark:border-neutral-700 dark:focus:border-neutral-300';

type Tipo = 'egreso' | 'ingreso' | 'cambio';

export function Formulario({
  obraId,
  principal,
  secundaria,
  rubros,
  hoy,
}: {
  obraId: string;
  principal: string;
  secundaria: string | null;
  rubros: Rubro[];
  hoy: string;
}) {
  const [estado, enviar, enviando] = useActionState<EstadoDelFormulario, FormData>(cargar, {});
  const [tipo, setTipo] = useState<Tipo>('egreso');

  const tipos: Array<{ valor: Tipo; texto: string }> = [
    { valor: 'egreso', texto: 'Sale plata' },
    { valor: 'ingreso', texto: 'Entra plata' },
    ...(secundaria ? [{ valor: 'cambio' as Tipo, texto: `Cambio de moneda` }] : []),
  ];

  return (
    <form action={enviar} className="mt-8 space-y-6">
      <input type="hidden" name="obraId" value={obraId} />
      <input type="hidden" name="tipo" value={tipo} />

      {estado.error && (
        <p
          role="alert"
          className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-200"
        >
          {estado.error}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {tipos.map((t) => (
          <button
            key={t.valor}
            type="button"
            onClick={() => setTipo(t.valor)}
            aria-pressed={tipo === t.valor}
            className={`rounded-md border px-3.5 py-2 text-sm ${
              tipo === t.valor
                ? 'border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900'
                : 'border-neutral-300 dark:border-neutral-700'
            }`}
          >
            {t.texto}
          </button>
        ))}
      </div>

      <div>
        <label htmlFor="concepto" className={etiqueta}>
          {tipo === 'cambio' ? 'Qué cambiaste' : 'En qué'}
        </label>
        <input
          id="concepto"
          name="concepto"
          required
          autoFocus
          className={campo}
          placeholder={
            tipo === 'egreso'
              ? 'Hierro del 8, 40 barras'
              : tipo === 'ingreso'
                ? 'Segundo pago del cliente'
                : 'Pasé dólares para pagar el hormigón'
          }
        />
      </div>

      {tipo === 'cambio' ? (
        <Cambio principal={principal} secundaria={secundaria!} />
      ) : (
        <Simple principal={principal} secundaria={secundaria} tipo={tipo} />
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="fecha" className={etiqueta}>Cuándo</label>
          <input id="fecha" name="fecha" type="date" defaultValue={hoy} className={campo} />
        </div>
        {tipo === 'egreso' && (
          <div>
            <label htmlFor="rubroId" className={etiqueta}>
              Rubro <span className="font-normal text-neutral-500">(opcional)</span>
            </label>
            <select id="rubroId" name="rubroId" className={campo} defaultValue="">
              <option value="">Sin rubro</option>
              {rubros.map((r) => (
                <option key={r.id} value={r.id}>{r.nombre}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div>
        <label htmlFor="comprobante" className={etiqueta}>
          Comprobante <span className="font-normal text-neutral-500">(opcional)</span>
        </label>
        <input
          id="comprobante" name="comprobante" className={campo}
          placeholder="Factura A 0001-00012345"
        />
      </div>

      <div className="flex items-center gap-3 border-t border-neutral-200 pt-6 dark:border-neutral-800">
        <button
          type="submit" disabled={enviando}
          className="rounded-md bg-neutral-900 px-5 py-3 text-sm font-medium text-white disabled:opacity-50 sm:py-2 dark:bg-white dark:text-neutral-900"
        >
          {enviando ? 'Guardando…' : 'Guardar'}
        </button>
        <a href={`/obras/${obraId}`} className="text-sm text-neutral-600 dark:text-neutral-400">
          Cancelar
        </a>
      </div>
    </form>
  );
}

/* Un ingreso o un egreso: una sola pata. El signo lo pone el tipo, no la persona. */
function Simple({
  principal,
  secundaria,
  tipo,
}: {
  principal: string;
  secundaria: string | null;
  tipo: Tipo;
}) {
  const [moneda, setMoneda] = useState(principal);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <label htmlFor="monto" className={etiqueta}>
          Cuánto {tipo === 'egreso' ? 'salió' : 'entró'}
        </label>
        <input
          id="monto" name="monto" required inputMode="decimal"
          className={campo} placeholder="385.400"
        />
      </div>
      {secundaria ? (
        <div>
          <label htmlFor="moneda" className={etiqueta}>En qué moneda</label>
          <select
            id="moneda" name="moneda" value={moneda} className={campo}
            onChange={(e) => setMoneda(e.target.value)}
          >
            {[principal, secundaria].map((c) => (
              <option key={c} value={c}>{c} — {MONEDAS[c]?.nombre ?? c}</option>
            ))}
          </select>
        </div>
      ) : (
        <input type="hidden" name="moneda" value={principal} />
      )}
    </div>
  );
}

/*
  Un cambio saca de una moneda y mete en la otra. Los dos montos se guardan
  completos y la cotización solo SUGIERE el que entra.

  Si el monto que entra se calculara, el redondeo haría que el libro no cierre
  contra el resumen del banco. Y el cambista casi nunca da el número redondo:
  la persona ve la sugerencia, la pisa con lo que de verdad recibió, y se
  guarda lo suyo.
*/
function Cambio({ principal, secundaria }: { principal: string; secundaria: string }) {
  const [sale, setSale] = useState('');
  const [cotizacion, setCotizacion] = useState('');
  const [entra, setEntra] = useState('');
  const [tocado, setTocado] = useState(false);

  const aNumero = (s: string) => Number(s.trim().replace(/\./g, '').replace(',', '.'));

  const sugerir = (nuevoSale: string, nuevaCot: string) => {
    const s = aNumero(nuevoSale);
    const c = aNumero(nuevaCot);
    if (!tocado && Number.isFinite(s) && Number.isFinite(c) && s > 0 && c > 0) {
      setEntra((s * c).toFixed(2).replace('.', ','));
    }
  };

  return (
    <div className="space-y-4 rounded-lg border border-neutral-200 p-4 dark:border-neutral-800">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="montoSale" className={etiqueta}>Cuánto sale, en {secundaria}</label>
          <input
            id="montoSale" name="montoSale" required inputMode="decimal" value={sale}
            className={campo} placeholder="2.000"
            onChange={(e) => { setSale(e.target.value); sugerir(e.target.value, cotizacion); }}
          />
        </div>
        <div>
          <label htmlFor="cotizacion" className={etiqueta}>A cuánto lo cambiaste</label>
          <input
            id="cotizacion" name="cotizacion" required inputMode="decimal" value={cotizacion}
            className={campo} placeholder="1.245,50"
            onChange={(e) => { setCotizacion(e.target.value); sugerir(sale, e.target.value); }}
          />
        </div>
      </div>

      <div>
        <label htmlFor="montoEntra" className={etiqueta}>Cuánto entró de verdad, en {principal}</label>
        <input
          id="montoEntra" name="montoEntra" required inputMode="decimal" value={entra}
          className={campo} placeholder="2.491.000"
          onChange={(e) => { setEntra(e.target.value); setTocado(true); }}
        />
        <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
          Lo calculamos con la cotización, pero manda lo que te dieron. Si el
          cambista redondeó, corregilo acá: se guarda este número, no la cuenta.
        </p>
      </div>
    </div>
  );
}
