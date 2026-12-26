'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BOTON, Error_, ROTULO, Tarjeta } from '@/components/ui';
import type { AccionPropuesta, Rubro } from '@arquentina/core';
import { confirmar, escuchar, type AccionConfirmada } from './acciones';

/*
  Grabar parado en la obra.

  Un solo botón grande: se aprieta, se habla, se vuelve a apretar. No hay
  pausa ni reanudar, que son dos cosas más para equivocarse con guantes
  puestos y el teléfono en una mano.

  El micrófono se pide recién al apretar, no al abrir la pantalla: un permiso
  que salta solo, antes de que la persona haya pedido nada, se rechaza de
  memoria.
*/
export function Grabador({
  obraId,
  rubros,
  monedaPrincipal,
  monedaSecundaria,
}: {
  obraId: string;
  rubros: Rubro[];
  monedaPrincipal: string;
  monedaSecundaria: string | null;
}) {
  const router = useRouter();
  const [estado, setEstado] = useState<'quieto' | 'grabando' | 'pensando' | 'revisando'>('quieto');
  const [error, setError] = useState<string | null>(null);
  const [transcripcion, setTranscripcion] = useState<string | null>(null);
  const [acciones, setAcciones] = useState<Fila[]>([]);
  const [segundos, setSegundos] = useState(0);

  const grabadora = useRef<MediaRecorder | null>(null);
  const pedazos = useRef<Blob[]>([]);
  const reloj = useRef<ReturnType<typeof setInterval> | null>(null);

  const frenarReloj = () => {
    if (reloj.current) clearInterval(reloj.current);
    reloj.current = null;
  };

  async function arrancar() {
    setError(null);
    setTranscripcion(null);
    setAcciones([]);

    let pista: MediaStream;
    try {
      pista = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError(
        'No pudimos usar el micrófono. Fijate que el navegador tenga permiso para esta página.',
      );
      return;
    }

    pedazos.current = [];
    const rec = new MediaRecorder(pista);
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) pedazos.current.push(e.data);
    };
    rec.onstop = async () => {
      /* Soltar el micrófono apaga la lucecita del teléfono. Importa. */
      pista.getTracks().forEach((t) => t.stop());
      frenarReloj();
      await mandar(new Blob(pedazos.current, { type: rec.mimeType }));
    };

    grabadora.current = rec;
    rec.start();
    setEstado('grabando');
    setSegundos(0);
    reloj.current = setInterval(() => setSegundos((s) => s + 1), 1000);
  }

  function parar() {
    grabadora.current?.stop();
    setEstado('pensando');
  }

  async function mandar(audio: Blob) {
    const datos = new FormData();
    datos.append('audio', audio, 'dictado.webm');

    const r = await escuchar(obraId, datos);
    setTranscripcion(r.transcripcion ?? null);

    if (r.error) {
      setError(r.error);
      setEstado('quieto');
      return;
    }
    if (!r.acciones || r.acciones.length === 0) {
      setError('No encontramos nada para cargar en lo que dijiste.');
      setEstado('quieto');
      return;
    }

    setAcciones(r.acciones.map(aFila));
    setEstado('revisando');
  }

  async function guardar() {
    setEstado('pensando');
    setError(null);

    const r = await confirmar(obraId, acciones.map(aConfirmada));
    if (r.error) {
      setError(r.error);
      setEstado('revisando');
      return;
    }

    router.push(`/obras/${obraId}`);
    router.refresh();
  }

  // ── la pantalla ──────────────────────────────────────────────────────
  if (estado === 'revisando') {
    return (
      <Revision
        acciones={acciones}
        setAcciones={setAcciones}
        transcripcion={transcripcion}
        rubros={rubros}
        monedas={[monedaPrincipal, monedaSecundaria].filter((m): m is string => Boolean(m))}
        error={error}
        onGuardar={guardar}
        onDescartar={() => {
          setAcciones([]);
          setEstado('quieto');
        }}
      />
    );
  }

  return (
    <div className="mt-6 flex flex-col items-center">
      <button
        type="button"
        onClick={estado === 'grabando' ? parar : arrancar}
        disabled={estado === 'pensando'}
        aria-label={estado === 'grabando' ? 'Parar y mandar' : 'Empezar a grabar'}
        className={`flex size-32 items-center justify-center rounded-full border transition-colors ${
          estado === 'grabando'
            ? 'border-ladrillo bg-ladrillo text-papel'
            : 'border-linea bg-papel text-tinta hover:border-oro'
        } disabled:opacity-50`}
      >
        {estado === 'grabando' ? (
          <span className="size-10 rounded-[3px] bg-papel" />
        ) : (
          <IconoMicrofono />
        )}
      </button>

      <p className="mt-4 text-center text-[14px] font-semibold tabular-nums">
        {estado === 'grabando'
          ? `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}`
          : estado === 'pensando'
            ? 'Escuchando lo que dijiste…'
            : 'Tocá y contá qué pasó'}
      </p>

      <p className="mt-2 max-w-xs text-center text-[12px] leading-relaxed text-apagado">
        {estado === 'grabando'
          ? 'Tocá de nuevo cuando termines.'
          : 'Podés decir varias cosas juntas: un gasto, una tarea que se terminó, materiales que faltan.'}
      </p>

      {transcripcion && estado === 'quieto' && (
        <Tarjeta className="mt-5 w-full px-4 py-3">
          <p className={ROTULO}>Lo que entendimos</p>
          <p className="mt-1 text-[13px] leading-relaxed">{transcripcion}</p>
        </Tarjeta>
      )}

      {error && (
        <div className="mt-4 w-full">
          <Error_>{error}</Error_>
        </div>
      )}
    </div>
  );
}

// ───────────────────────────────────────────── la fila que se puede editar

interface Fila {
  clase: AccionPropuesta['clase'];
  descripcion: string;
  monto: string;
  moneda: string | null;
  rubroId: string | null;
  cantidad: string;
  unidad: string | null;
  apuntaA: string | null;
  avisos: AccionPropuesta['avisos'];
}

const aFila = (a: AccionPropuesta): Fila => ({
  clase: a.clase,
  descripcion: a.descripcion,
  monto: a.monto === null ? '' : String(a.monto),
  moneda: a.moneda,
  rubroId: a.rubro?.id ?? null,
  cantidad: a.cantidad === null ? '' : String(a.cantidad),
  unidad: a.unidad,
  apuntaA: a.apunta?.id ?? null,
  avisos: a.avisos,
});

const aConfirmada = (f: Fila): AccionConfirmada => ({
  clase: f.clase,
  descripcion: f.descripcion,
  monto: f.monto.trim() === '' ? null : Number(f.monto.replace(',', '.')),
  moneda: f.moneda,
  rubroId: f.rubroId,
  cantidad: f.cantidad.trim() === '' ? null : Number(f.cantidad.replace(',', '.')),
  unidad: f.unidad,
  apuntaA: f.apuntaA,
});

const NOMBRE: Record<AccionPropuesta['clase'], string> = {
  gasto: 'Gasto',
  ingreso: 'Ingreso',
  tarea_nueva: 'Tarea nueva',
  tarea_terminada: 'Tarea terminada',
  material_nuevo: 'Material',
  material_comprado: 'Material comprado',
};

function Revision({
  acciones,
  setAcciones,
  transcripcion,
  rubros,
  monedas,
  error,
  onGuardar,
  onDescartar,
}: {
  acciones: Fila[];
  setAcciones: (f: Fila[]) => void;
  transcripcion: string | null;
  rubros: Rubro[];
  monedas: string[];
  error: string | null;
  onGuardar: () => void;
  onDescartar: () => void;
}) {
  const cambiar = (i: number, cambio: Partial<Fila>) =>
    setAcciones(acciones.map((f, j) => (i === j ? { ...f, ...cambio } : f)));

  return (
    <div className="mt-5">
      {transcripcion && (
        <Tarjeta className="px-4 py-3">
          <p className={ROTULO}>Lo que entendimos</p>
          <p className="mt-1 text-[13px] leading-relaxed">{transcripcion}</p>
        </Tarjeta>
      )}

      <p className="mt-5 text-[13px] text-apagado">
        Revisá antes de guardar. Nada entró todavía.
      </p>

      <ul className="mt-2 space-y-2">
        {acciones.map((f, i) => (
          <li key={i}>
            <Tarjeta className="px-4 py-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="ancho-rotulo text-[11px] font-semibold uppercase tracking-wide text-oro">
                  {NOMBRE[f.clase]}
                </span>
                <button
                  type="button"
                  onClick={() => setAcciones(acciones.filter((_, j) => j !== i))}
                  className="text-[12px] text-apagado hover:underline"
                >
                  Sacar
                </button>
              </div>

              <p className="mt-1.5 text-[14px] leading-snug">{f.descripcion}</p>

              {(f.clase === 'gasto' || f.clase === 'ingreso') && (
                <div className="mt-2.5 flex gap-2">
                  <label className="flex-1">
                    <span className={ROTULO}>Cuánto</span>
                    <input
                      inputMode="decimal"
                      value={f.monto}
                      onChange={(e) => cambiar(i, { monto: e.target.value })}
                      className="mt-1 w-full rounded-md border border-linea bg-papel px-2.5 py-2 text-base tabular-nums"
                    />
                  </label>
                  {monedas.length > 1 && (
                    <label>
                      <span className={ROTULO}>Moneda</span>
                      <select
                        value={f.moneda ?? ''}
                        onChange={(e) => cambiar(i, { moneda: e.target.value })}
                        className="mt-1 rounded-md border border-linea bg-papel px-2 py-2 text-base"
                      >
                        {monedas.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              )}

              {(f.clase === 'gasto' || f.clase === 'tarea_nueva' || f.clase === 'material_nuevo') && (
                <label className="mt-2.5 block">
                  <span className={ROTULO}>Rubro</span>
                  <select
                    value={f.rubroId ?? ''}
                    onChange={(e) => cambiar(i, { rubroId: e.target.value || null })}
                    className="mt-1 w-full rounded-md border border-linea bg-papel px-2 py-2 text-base"
                  >
                    <option value="">Sin rubro</option>
                    {rubros.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.nombre}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {f.avisos.length > 0 && (
                <ul className="mt-2 space-y-0.5">
                  {f.avisos.map((v, k) => (
                    <li key={k} className="text-[12px] text-ladrillo">
                      {v.mensaje}
                    </li>
                  ))}
                </ul>
              )}
            </Tarjeta>
          </li>
        ))}
      </ul>

      {error && (
        <div className="mt-3">
          <Error_>{error}</Error_>
        </div>
      )}

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={onGuardar}
          disabled={acciones.length === 0}
          className={`${BOTON.principal} min-h-11 flex-1`}
        >
          Guardar {acciones.length === 1 ? 'esto' : `las ${acciones.length}`}
        </button>
        <button type="button" onClick={onDescartar} className={`${BOTON.secundario} min-h-11`}>
          Descartar
        </button>
      </div>
    </div>
  );
}

function IconoMicrofono() {
  return (
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0" />
      <path d="M12 18v4" />
    </svg>
  );
}
