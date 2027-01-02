'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { formatear, formatearFecha } from '@arquentina/core';
import type { MarcaDePresupuesto, MovimientoEnLista, ObraConDetalle } from '@arquentina/db';
import { BOTON, CAMPO } from '@/components/ui';
import { guardarPreferencia } from '@/app/cookies/acciones';
import { anular } from './acciones';

/*
  La lista de movimientos, con el tacho.

  Tres formas de llegar al mismo lugar, porque tres manos distintas lo buscan
  en lugares distintos:

  - **Arrastrar el renglón**, para cualquiera de los dos lados. Es el gesto del
    celular. El tacho aparece atrás, del lado hacia el que se arrastra.
  - **El botón del tacho a la derecha**, que aparece al pasar el mouse. Es lo
    que se busca en una computadora, donde arrastrar no es natural.
  - **Mantener apretado**, que abre la selección y deja marcar varios. Un
    egreso cargado dos veces viene de a uno; una importación que salió mal
    viene de a doce.

  Y lo que hace no es borrar: **anula**. El renglón se queda tachado con el
  motivo y quién fue. Los saldos lo ignoran desde el momento en que se anula,
  así que la plata vuelve sola a donde estaba. Que el renglón siga a la vista
  es el punto: un libro donde las cosas desaparecen no sirve para discutir con
  nadie, y esto se usa justamente para eso.
*/

/** Cuánto hay que arrastrar para que el tacho quede abierto. Menos que esto se
    vuelve solo: un roce mientras se scrollea no tiene que abrir nada. */
const ABRE_EN = 56;

/** Cuánto hay que mantener apretado para que arranque la selección. */
const MANTENER_MS = 500;

/** Cuánto moverse para que deje de ser un toque y pase a ser un arrastre. */
const YA_ES_ARRASTRE = 8;

const MOTIVOS_AL_PASO = ['Cargado por error', 'Duplicado', 'Se canceló'];

export function Movimientos({
  obra,
  movimientos,
  puedeAnular,
  verAnuladosInicial,
  marcas,
}: {
  obra: ObraConDetalle;
  movimientos: MovimientoEnLista[];
  puedeAnular: boolean;
  /* Si la última vez los estabas mirando, y aceptaste esa cookie. */
  verAnuladosInicial: boolean;
  /*
    De qué presupuesto se descuenta cada egreso, para quien puede verlo.
    Vienen solo las que a esta persona le corresponden: la consulta las filtra
    adentro del SQL. A quien no tiene acceso le llega una lista vacía y sus
    egresos se dibujan como cualquier otro.
  */
  marcas: MarcaDePresupuesto[];
}) {
  const marcaDe = new Map(marcas.map((x) => [x.movimientoId, x.nombre]));
  const [seleccion, setSeleccion] = useState<ReadonlySet<string>>(new Set());
  const [abierto, setAbierto] = useState<string | null>(null);
  const [preguntando, setPreguntando] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  /*
    Lo anulado NO se ve, salvo que se lo pida.

    El libro guarda todo —anular no borra— pero mostrarlo siempre convierte la
    lista en un cementerio: en una obra larga, los renglones tachados se mezclan
    con los que importan y hay que leer dos veces para saber cuáles cuentan. El
    dato sigue estando, a un toque de distancia, que es donde tiene que estar
    algo que se mira cuando alguien pregunta y no todos los días.
  */
  const [verAnulados, setVerAnulados] = useState(verAnuladosInicial);
  const [recienAnule, setRecienAnule] = useState(0);

  /*
    Lo anulado recién, para que el renglón se tache en el acto. El servidor
    revalida y manda los datos de verdad enseguida; mientras tanto esto evita
    el medio segundo en que la pantalla parece no haber hecho nada.
  */
  const [reciennAnulados, setReciennAnulados] = useState<Record<string, string>>({});

  const salirDeSeleccion = useCallback(() => setSeleccion(new Set()), []);

  const alternar = useCallback((id: string) => {
    setSeleccion((previa) => {
      const nueva = new Set(previa);
      if (nueva.has(id)) nueva.delete(id);
      else nueva.add(id);
      return nueva;
    });
  }, []);

  /* Escape sale de la selección: es lo que espera quien usa el teclado. */
  useEffect(() => {
    if (seleccion.size === 0 && !preguntando) return;
    const alTeclado = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (preguntando) setPreguntando(null);
      else salirDeSeleccion();
    };
    window.addEventListener('keydown', alTeclado);
    return () => window.removeEventListener('keydown', alTeclado);
  }, [seleccion.size, preguntando, salirDeSeleccion]);

  async function confirmar(motivo: string) {
    const ids = preguntando;
    if (!ids || ids.length === 0) return;

    setError(null);
    const resultado = await anular(obra.id, ids, motivo);

    if (resultado.error) {
      setError(resultado.error);
      return;
    }

    setReciennAnulados((previos) => {
      const nuevos = { ...previos };
      for (const id of resultado.ids) nuevos[id] = motivo;
      return nuevos;
    });
    setRecienAnule(resultado.ids.length);
    setPreguntando(null);
    setAbierto(null);
    salirDeSeleccion();
  }

  const enSeleccion = seleccion.size > 0;

  const estaAnulado = (m: MovimientoEnLista) =>
    m.anulado || reciennAnulados[m.id] !== undefined;

  const anulados = movimientos.filter(estaAnulado).length;
  const aLaVista = verAnulados ? movimientos : movimientos.filter((m) => !estaAnulado(m));

  return (
    <section className="mt-6">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="ancho-titulo text-[17px] font-semibold">Movimientos</h2>

        {anulados > 0 ? (
          <button
            type="button"
            onClick={() => {
              const ahora = !verAnulados;
              setVerAnulados(ahora);
              void guardarPreferencia({ anulados: ahora });
            }}
            className="text-[11px] text-oro hover:underline"
          >
            {verAnulados
              ? 'Ocultar los anulados'
              : `Ver ${anulados === 1 ? 'el anulado' : `los ${anulados} anulados`}`}
          </button>
        ) : (
          puedeAnular &&
          movimientos.length > 0 && (
            <p className="text-[11px] text-apagado">Deslizá un renglón para anularlo</p>
          )
        )}
      </div>

      {/*
        El renglón desaparece al anularlo, y sin una palabra eso se lee como
        que se borró algo. El aviso dice qué pasó y dónde quedó.
      */}
      {recienAnule > 0 && !verAnulados && (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-md border border-oro-suave bg-papel-oro px-3 py-2">
          <p className="text-xs text-apagado">
            {recienAnule === 1 ? 'Se anuló el movimiento.' : `Se anularon ${recienAnule}.`} El
            saldo ya está actualizado.
          </p>
          <button
            type="button"
            onClick={() => {
              setVerAnulados(true);
              setRecienAnule(0);
            }}
            className="shrink-0 text-xs font-semibold text-oro hover:underline"
          >
            Verlo
          </button>
        </div>
      )}

      {movimientos.length === 0 ? (
        <p className="mt-2 text-[13px] text-apagado">Todavía no hay ninguno.</p>
      ) : aLaVista.length === 0 ? (
        <p className="mt-2 text-[13px] text-apagado">
          Están todos anulados. Tocá «Ver los anulados» para mirarlos.
        </p>
      ) : (
        <ul className={`mt-2 space-y-1.5 ${enSeleccion ? 'pb-16' : ''}`}>
          {aLaVista.map((m) => {
            const motivoNuevo = reciennAnulados[m.id];
            const anulado = m.anulado || motivoNuevo !== undefined;
            return (
              <Renglon
                key={m.id}
                movimiento={m}
                obra={obra}
                anulado={anulado}
                motivo={motivoNuevo ?? m.motivoAnulado}
                puedeAnular={puedeAnular && !anulado}
                enSeleccion={enSeleccion}
                marcado={seleccion.has(m.id)}
                abierto={abierto === m.id}
                onAbrir={(abrilo) => setAbierto(abrilo ? m.id : null)}
                onMarcar={() => alternar(m.id)}
                onAnular={() => setPreguntando([m.id])}
                presupuesto={marcaDe.get(m.id) ?? null}
              />
            );
          })}
        </ul>
      )}

      {enSeleccion && (
        <BarraDeSeleccion
          cuantos={seleccion.size}
          onAnular={() => setPreguntando([...seleccion])}
          onSalir={salirDeSeleccion}
        />
      )}

      {preguntando && (
        <PorQue
          cuantos={preguntando.length}
          error={error}
          onConfirmar={confirmar}
          onCerrar={() => {
            setPreguntando(null);
            setError(null);
          }}
        />
      )}
    </section>
  );
}

/*
  Un renglón, con sus gestos.

  El arrastre y el mantener apretado conviven en el mismo dedo, así que hay que
  decidir cuál es apenas se mueve: si se corre al costado más de unos píxeles,
  era un arrastre y el reloj del mantener se cancela. Si se va para arriba o
  para abajo, era scroll y no era ninguno de los dos.

  `touch-action: pan-y` es lo que hace que el navegador siga manejando el
  scroll vertical y nos deje a nosotros el horizontal. Sin eso, o se traba el
  scroll de la lista o el arrastre nunca llega.
*/
function Renglon({
  movimiento: m,
  obra,
  anulado,
  motivo,
  puedeAnular,
  enSeleccion,
  marcado,
  abierto,
  onAbrir,
  onMarcar,
  onAnular,
  presupuesto,
}: {
  movimiento: MovimientoEnLista;
  obra: ObraConDetalle;
  anulado: boolean;
  motivo: string | null;
  puedeAnular: boolean;
  enSeleccion: boolean;
  marcado: boolean;
  abierto: boolean;
  onAbrir: (abrilo: boolean) => void;
  onMarcar: () => void;
  onAnular: () => void;
  /** De qué presupuesto se descuenta, o null si no se descuenta o no lo ves. */
  presupuesto: string | null;
}) {
  const [dx, setDx] = useState(0);
  const gesto = useRef<{
    x: number;
    y: number;
    arrastrando: boolean;
    descartado: boolean;
    reloj: ReturnType<typeof setTimeout> | null;
  } | null>(null);

  const soltarReloj = () => {
    if (gesto.current?.reloj) {
      clearTimeout(gesto.current.reloj);
      gesto.current.reloj = null;
    }
  };

  useEffect(() => () => soltarReloj(), []);

  /* Si lo cierra alguien de afuera (se abrió otro), el renglón vuelve solo. */
  useEffect(() => {
    if (!abierto) setDx(0);
  }, [abierto]);

  const puedeGesto = puedeAnular;

  function alBajar(e: React.PointerEvent<HTMLDivElement>) {
    if (!puedeGesto || e.button !== 0) return;
    gesto.current = {
      x: e.clientX,
      y: e.clientY,
      arrastrando: false,
      descartado: false,
      reloj: setTimeout(() => {
        /*
          Mantener apretado abre la selección con este ya marcado. El golpecito
          es la señal de que pasó algo: sin él, en el celular el cambio de modo
          se nota tarde. En iPhone no existe y no pasa nada.
        */
        navigator.vibrate?.(12);
        onMarcar();
        if (gesto.current) gesto.current.descartado = true;
      }, MANTENER_MS),
    };
  }

  function alMover(e: React.PointerEvent<HTMLDivElement>) {
    const g = gesto.current;
    if (!g || g.descartado) return;

    const corridoX = e.clientX - g.x;
    const corridoY = e.clientY - g.y;

    if (!g.arrastrando) {
      /* Se fue para arriba o para abajo: era scroll. */
      if (Math.abs(corridoY) > Math.abs(corridoX) && Math.abs(corridoY) > YA_ES_ARRASTRE) {
        soltarReloj();
        g.descartado = true;
        return;
      }
      if (Math.abs(corridoX) <= YA_ES_ARRASTRE) return;
      soltarReloj();
      g.arrastrando = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }

    /*
      El arrastre se frena pasado el ancho del tacho: dejarlo correr hasta el
      borde de la pantalla haría parecer que el renglón se va a ir, que es lo
      que hacen las listas donde soltar borra. Acá soltar no borra nada:
      descubre el tacho y hay que tocarlo.
    */
    const tope = ABRE_EN * 1.6;
    setDx(Math.max(-tope, Math.min(tope, corridoX)));
  }

  function alSoltar() {
    const g = gesto.current;
    soltarReloj();
    gesto.current = null;
    if (!g) return;

    if (g.arrastrando) {
      const abrir = Math.abs(dx) >= ABRE_EN;
      onAbrir(abrir);
      setDx(abrir ? Math.sign(dx) * ABRE_EN : 0);
      return;
    }

    if (g.descartado) return;

    /* Fue un toque. En selección marca; fuera de selección, cierra el tacho. */
    if (enSeleccion) onMarcar();
    else if (abierto) onAbrir(false);
  }

  const haciaLaIzquierda = dx < 0;

  return (
    <li className="relative overflow-hidden rounded-md">
      {/*
        El tacho vive atrás, a los dos lados, y se descubre del lado hacia el
        que se arrastra. Es por eso que da igual para dónde se arrastre: el
        pedido era ese, y además nadie se acuerda de cuál era el lado bueno.
      */}
      {puedeAnular && (
        <div
          aria-hidden
          className="absolute inset-0 flex items-center justify-between bg-ladrillo px-4 text-papel"
        >
          <Tacho visible={!haciaLaIzquierda && dx !== 0} />
          <Tacho visible={haciaLaIzquierda} />
        </div>
      )}

      {/* El botón de verdad: el de atrás es dibujo, este es el que se toca. */}
      {puedeAnular && abierto && (
        <button
          type="button"
          onClick={onAnular}
          className={`absolute inset-y-0 ${haciaLaIzquierda ? 'right-0' : 'left-0'} z-10 w-14`}
        >
          <span className="sr-only">Anular {m.concepto}</span>
        </button>
      )}

      <div
        onPointerDown={alBajar}
        onPointerMove={alMover}
        onPointerUp={alSoltar}
        onPointerCancel={alSoltar}
        style={{
          transform: `translateX(${dx}px)`,
          transition: gesto.current?.arrastrando ? undefined : 'transform 160ms ease-out',
          touchAction: 'pan-y',
          /*
            Sin esto, mantener apretado selecciona el texto del renglón y en el
            celular aparece el menú de copiar encima del gesto. Se vio apenas
            se probó: el concepto quedaba resaltado en azul mientras se
            arrastraba. Un renglón de una lista no es un párrafo para copiar.
          */
          WebkitUserSelect: 'none',
          userSelect: 'none',
          WebkitTouchCallout: 'none',
        }}
        className={`group relative flex gap-2.5 border px-3 py-2.5 ${
          marcado ? 'border-oro bg-papel-oro' : 'border-linea bg-papel'
        }`}
      >
        {enSeleccion && (
          <span
            aria-hidden
            className={`mt-0.5 flex size-[17px] shrink-0 items-center justify-center rounded-xs border text-[11px] leading-none ${
              marcado ? 'border-oro bg-oro text-papel' : 'border-apagado-claro'
            }`}
          >
            {marcado ? '✓' : ''}
          </span>
        )}

        <div className="min-w-0 flex-1">
          {/*
            En el celular el monto va debajo de la descripción, no al lado.
            "$2.490.000,00" junto a "Pasé dólares para el hormigón" en 375 px
            deja la descripción en una columna de tres palabras de ancho.
          */}
          <div className="flex items-baseline justify-between gap-3">
            <p className={`min-w-0 text-sm leading-snug ${anulado ? 'text-apagado line-through' : ''}`}>
              {m.concepto}
            </p>
            <div className={`shrink-0 text-right ${anulado ? 'line-through opacity-60' : ''}`}>
              {m.patas.map((p) => (
                <p
                  key={p.moneda}
                  className={`text-[13px] font-semibold tabular-nums ${
                    Number(p.monto) < 0 ? 'text-ladrillo' : 'text-verde'
                  }`}
                >
                  {formatear(Number(p.monto), p.moneda, { pais: obra.pais })}
                </p>
              ))}
            </div>
          </div>

          <p className="mt-0.5 text-[11px] text-apagado">
            {formatearFecha(m.fecha)}
            {m.rubro && ` · ${m.rubro}`}
            {` · ${m.cargadoPor}`}
          </p>

          {/*
            Un movimiento anulado se muestra tachado y con el motivo, no se
            esconde. El libro es un registro: una plata que estuvo y se dio
            de baja es información. Los saldos sí lo ignoran.
          */}
          {anulado && motivo && <p className="mt-0.5 text-[11px] text-ladrillo">Anulado: {motivo}</p>}

          {/*
            De qué presupuesto se descuenta. Solo aparece si esta persona puede
            ver ese presupuesto: el libro lo ve toda la obra y esto no. Para
            quien no tiene acceso, la fila se dibuja sin esta línea y no hay
            nada que le diga que falta algo.
          */}
          {presupuesto && (
            <p className="mt-1 inline-flex max-w-full items-center gap-1 rounded-xs border border-oro-suave bg-papel-oro px-1.5 py-0.5 text-[10px] font-semibold text-oro">
              <span aria-hidden>↳</span>
              <span className="truncate">{presupuesto}</span>
            </p>
          )}
        </div>

        {/*
          El tacho de la computadora. Aparece al pasar el mouse, y con el
          teclado aparece siempre que esté enfocado: si no, quien no usa mouse
          se queda sin forma de anular, porque arrastrar tampoco puede.
        */}
        {puedeAnular && !enSeleccion && (
          <button
            type="button"
            onClick={onAnular}
            aria-label={`Anular ${m.concepto}`}
            className="-mr-1 h-8 w-8 shrink-0 self-center rounded-md text-apagado opacity-0 transition-opacity hover:bg-claro hover:text-ladrillo focus-visible:opacity-100 group-hover:opacity-100 max-sm:sr-only max-sm:focus:not-sr-only"
          >
            <span aria-hidden className="text-sm leading-none">
              🗑
            </span>
          </button>
        )}
      </div>
    </li>
  );
}

function Tacho({ visible }: { visible: boolean }) {
  return (
    <span
      className={`text-base leading-none transition-opacity ${visible ? 'opacity-100' : 'opacity-0'}`}
    >
      🗑
    </span>
  );
}

/*
  La barra de abajo cuando hay varios marcados.

  Va fija abajo y no arriba: el pulgar está ahí, y lo que se acaba de marcar
  está en la mano, no en el encabezado.
*/
function BarraDeSeleccion({
  cuantos,
  onAnular,
  onSalir,
}: {
  cuantos: number;
  onAnular: () => void;
  onSalir: () => void;
}) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-linea bg-papel px-4 py-2.5 shadow-[0_-2px_12px_rgba(23,37,44,0.08)]">
      <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
        <p aria-live="polite" className="text-[13px] font-semibold">
          {cuantos === 1 ? '1 movimiento' : `${cuantos} movimientos`}
        </p>
        <div className="flex items-center gap-2">
          <button type="button" onClick={onSalir} className={BOTON.secundario}>
            Cancelar
          </button>
          <button type="button" onClick={onAnular} className={BOTON.peligro}>
            Anular
          </button>
        </div>
      </div>
    </div>
  );
}

/*
  Por qué se anula.

  La base exige el motivo: la restricción `anulacion_completa` no deja guardar
  la anulación sin él. Y está bien que lo exija, porque el motivo es la mitad
  de para qué sirve anular en vez de borrar: dentro de seis meses, "lo cargué
  dos veces" y "el proveedor devolvió la plata" son dos historias distintas y
  nadie se va a acordar de cuál era.

  Los tres de arriba son un toque. El campo está para lo que no entra en tres
  palabras.
*/
function PorQue({
  cuantos,
  error,
  onConfirmar,
  onCerrar,
}: {
  cuantos: number;
  error: string | null;
  onConfirmar: (motivo: string) => Promise<void>;
  onCerrar: () => void;
}) {
  const [escrito, setEscrito] = useState('');
  const [yendo, setYendo] = useState(false);

  async function mandar(motivo: string) {
    if (yendo) return;
    setYendo(true);
    try {
      await onConfirmar(motivo);
    } finally {
      setYendo(false);
    }
  }

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-tinta/40 sm:items-center">
      {/* Tocar afuera cierra. Es lo que todos esperan de una hoja de abajo. */}
      <button
        type="button"
        aria-label="Cerrar"
        onClick={onCerrar}
        className="absolute inset-0 cursor-default"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-anular"
        className="relative w-full max-w-md rounded-t-xl border border-linea bg-papel px-4 pb-5 pt-4 sm:rounded-xl"
      >
        <h3 id="titulo-anular" className="ancho-titulo text-[15px] font-bold">
          {cuantos === 1 ? 'Anular el movimiento' : `Anular ${cuantos} movimientos`}
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-apagado">
          El importe vuelve al saldo en el momento. El renglón queda tachado con el motivo, para que
          se sepa qué pasó.
        </p>

        {error && <p className="mt-2 text-xs text-ladrillo">{error}</p>}

        <div className="mt-3 flex flex-wrap gap-1.5">
          {MOTIVOS_AL_PASO.map((motivo) => (
            <button
              key={motivo}
              type="button"
              disabled={yendo}
              onClick={() => mandar(motivo)}
              className="rounded-full border border-linea px-3.5 py-1.5 text-xs transition-colors hover:border-oro hover:bg-papel-oro disabled:opacity-50"
            >
              {motivo}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (escrito.trim()) void mandar(escrito.trim());
          }}
          className="mt-3 flex items-end gap-2"
        >
          <div className="min-w-0 flex-1">
            <label htmlFor="motivo" className="sr-only">
              Otro motivo
            </label>
            <input
              id="motivo"
              value={escrito}
              onChange={(e) => setEscrito(e.target.value)}
              maxLength={200}
              placeholder="Otro motivo"
              className={CAMPO}
            />
          </div>
          <button type="submit" disabled={yendo || !escrito.trim()} className={BOTON.peligro}>
            {yendo ? 'Anulando…' : 'Anular'}
          </button>
        </form>

        <button
          type="button"
          onClick={onCerrar}
          className="mt-2 w-full py-2 text-xs text-apagado hover:text-tinta"
        >
          Dejarlo como está
        </button>
      </div>
    </div>
  );
}
