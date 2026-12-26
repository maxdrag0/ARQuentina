'use client';

import { useActionState, useState } from 'react';
import { MONEDAS, paraElegir } from '@arquentina/core';
import type { Rubro } from '@arquentina/db';
import { BOTON, CAMPO, ETIQUETA, Error_ } from '@/components/ui';
import { cargar, type EstadoDelFormulario } from './acciones';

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

  /*
    El signo y el color dicen qué pasa con la plata antes de leer la palabra.
    Es lo de los mockups: lo que resta en ladrillo, lo que suma en verde, el
    cambio en oro porque no es ninguna de las dos.
  */
  const tipos: Array<{ valor: Tipo; texto: string; signo: string; color: string }> = [
    { valor: 'egreso', texto: 'Sale', signo: '−', color: 'text-ladrillo' },
    { valor: 'ingreso', texto: 'Entra', signo: '+', color: 'text-verde' },
    ...(secundaria
      ? [{ valor: 'cambio' as Tipo, texto: 'Cambio', signo: '⇄', color: 'text-oro' }]
      : []),
  ];

  return (
    <form action={enviar} className="mt-4 space-y-4">
      <input type="hidden" name="obraId" value={obraId} />
      <input type="hidden" name="tipo" value={tipo} />

      {estado.error && <Error_>{estado.error}</Error_>}

      <div className="flex gap-2">
        {tipos.map((t) => (
          <button
            key={t.valor}
            type="button"
            onClick={() => setTipo(t.valor)}
            aria-pressed={tipo === t.valor}
            className={
              'flex flex-1 flex-col items-center gap-1 rounded-md border px-2 py-2.5 transition-colors ' +
              (tipo === t.valor
                ? 'border-tinta bg-tinta text-claro'
                : 'border-linea bg-papel hover:border-apagado/40')
            }
          >
            <span
              aria-hidden
              className={`text-base leading-none ${tipo === t.valor ? 'text-oro-vivo' : t.color}`}
            >
              {t.signo}
            </span>
            <span className="text-[11px] font-semibold">{t.texto}</span>
          </button>
        ))}
      </div>

      <div>
        <label htmlFor="concepto" className={ETIQUETA}>
          {tipo === 'cambio' ? 'Qué cambiaste' : 'En qué'}
        </label>
        <input
          id="concepto"
          name="concepto"
          maxLength={300}
          required
          autoFocus
          className={CAMPO}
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

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="fecha" className={ETIQUETA}>
            Cuándo
          </label>
          <input id="fecha" name="fecha" type="date" defaultValue={hoy} className={CAMPO} />
        </div>
        {tipo === 'egreso' && (
          <div>
            <label htmlFor="rubroId" className={ETIQUETA}>
              Rubro <span className="font-normal text-apagado">(opcional)</span>
            </label>
            <select id="rubroId" name="rubroId" className={CAMPO} defaultValue="">
              <option value="">Sin rubro</option>
              {paraElegir(rubros).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nombre}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div>
        <label htmlFor="comprobante" className={ETIQUETA}>
          Comprobante <span className="font-normal text-apagado">(opcional)</span>
        </label>
        <input
          id="comprobante"
          name="comprobante"
          className={CAMPO}
          placeholder="Factura A 0001-00012345"
        />
      </div>

      <div className="flex items-center gap-2 border-t border-linea-suave pt-4">
        <button type="submit" disabled={enviando} className={BOTON.principal}>
          {enviando ? 'Guardando…' : 'Guardar'}
        </button>
        <a href={`/obras/${obraId}`} className={BOTON.secundario}>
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
    <div className="grid gap-3 sm:grid-cols-2">
      <div>
        <label htmlFor="monto" className={ETIQUETA}>
          Cuánto {tipo === 'egreso' ? 'salió' : 'entró'}
        </label>
        <input
          id="monto"
          name="monto"
          required
          inputMode="decimal"
          className={`${CAMPO} tabular-nums`}
          placeholder="385.400"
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
    <div className="space-y-3 rounded-md border border-linea bg-papel p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="montoSale" className={ETIQUETA}>
            Cuánto sale, en {secundaria}
          </label>
          <input
            id="montoSale"
            name="montoSale"
            required
            inputMode="decimal"
            value={sale}
            className={`${CAMPO} tabular-nums`}
            placeholder="2.000"
            onChange={(e) => {
              setSale(e.target.value);
              sugerir(e.target.value, cotizacion);
            }}
          />
        </div>
        <div>
          <label htmlFor="cotizacion" className={ETIQUETA}>
            A cuánto lo cambiaste
          </label>
          <input
            id="cotizacion"
            name="cotizacion"
            required
            inputMode="decimal"
            value={cotizacion}
            className={`${CAMPO} tabular-nums`}
            placeholder="1.245,50"
            onChange={(e) => {
              setCotizacion(e.target.value);
              sugerir(sale, e.target.value);
            }}
          />
        </div>
      </div>

      <div>
        <label htmlFor="montoEntra" className={ETIQUETA}>
          Cuánto entró de verdad, en {principal}
        </label>
        <input
          id="montoEntra"
          name="montoEntra"
          required
          inputMode="decimal"
          value={entra}
          className={`${CAMPO} tabular-nums`}
          placeholder="2.491.000"
          onChange={(e) => {
            setEntra(e.target.value);
            setTocado(true);
          }}
        />
        <p className="mt-1.5 text-xs leading-relaxed text-apagado">
          Lo calculamos con la cotización, pero manda lo que te dieron. Si el cambista redondeó,
          corregilo acá: se guarda este número, no la cuenta.
        </p>
      </div>
    </div>
  );
}
