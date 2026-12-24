'use client';

import { useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import {
  leerCantidad,
  paraElegir,
  type ClaseImportacion,
  type ItemPropuesto,
  type Rubro,
} from '@arquentina/core';
import { Aviso, BOTON, CAMPO, ETIQUETA, Error_, ROTULO, Tarjeta } from '@/components/ui';
import { confirmar, leerDePlanilla, leerTexto, type Propuesta } from './acciones';

/*
  Importar una lista, por tres caminos.

  1. **Pegarla.** Alguien tiene la lista en un mail, en un mensaje, en un PDF.
     La pega como está —desordenada, sin rubros, con abreviaturas— y la IA la
     ordena. Es el camino que cuesta plata, porque esa llamada se paga.
  2. **Un archivo de texto.** Lo mismo, pero el texto llega en un .txt o un
     .csv. Se lee en el navegador y termina en el mismo cuadro, a la vista:
     así se ve qué se va a mandar antes de mandarlo.
  3. **Una planilla.** Primero se baja la planilla base, se llena, se sube.
     Este NO pasa por la IA —las columnas ya están, porque las definimos
     nosotros— así que funciona en el plan gratis y es instantáneo.

  Los tres terminan en la misma pantalla de confirmación. Nada entra a la obra
  sin que alguien lo mire: es la regla de la casa para todo lo que propone la
  IA, y vale igual para lo que propone una planilla.
*/

const COMO_SE_LLAMA: Record<ClaseImportacion, { una: string; varias: string; verbo: string }> = {
  tareas: { una: 'tarea', varias: 'tareas', verbo: 'hacer' },
  materiales: { una: 'material', varias: 'materiales', verbo: 'comprar' },
};

type Camino = 'texto' | 'planilla';

export function Importar({
  obraId,
  clase,
  rubros,
}: {
  obraId: string;
  clase: ClaseImportacion;
  rubros: Rubro[];
}) {
  const [camino, setCamino] = useState<Camino>('texto');
  const [texto, setTexto] = useState('');
  const [propuesta, setPropuesta] = useState<Propuesta | null>(null);
  const [yendo, empezar] = useTransition();

  const nombres = COMO_SE_LLAMA[clase];

  if (propuesta?.items) {
    return (
      <Confirmacion
        obraId={obraId}
        clase={clase}
        rubros={rubros}
        propuesta={propuesta}
        onVolver={() => setPropuesta(null)}
      />
    );
  }

  return (
    <>
      {/* Dos caminos, y cuál conviene se dice sin vueltas. */}
      <div className="flex gap-1.5">
        <Solapa activa={camino === 'texto'} onClick={() => setCamino('texto')}>
          Pegar la lista
        </Solapa>
        <Solapa activa={camino === 'planilla'} onClick={() => setCamino('planilla')}>
          Planilla de Excel
        </Solapa>
      </div>

      {propuesta?.error && (
        <div className="mt-3">
          <Error_>{propuesta.error}</Error_>
        </div>
      )}

      {camino === 'texto' ? (
        <PegarLaLista
          clase={clase}
          nombres={nombres}
          texto={texto}
          setTexto={setTexto}
          yendo={yendo}
          onMandar={() =>
            empezar(async () => setPropuesta(await leerTexto(obraId, clase, texto)))
          }
        />
      ) : (
        <ConPlanilla
          clase={clase}
          nombres={nombres}
          yendo={yendo}
          onMandar={(datos) =>
            empezar(async () => setPropuesta(await leerDePlanilla(obraId, clase, datos)))
          }
        />
      )}
    </>
  );
}

function Solapa({
  activa,
  onClick,
  children,
}: {
  activa: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={activa ? 'page' : undefined}
      className={`flex-1 rounded-md border px-3 py-2 text-xs font-semibold transition-colors sm:text-[13px] ${
        activa
          ? 'border-tinta bg-tinta text-claro'
          : 'border-linea bg-papel text-apagado hover:border-apagado/40'
      }`}
    >
      {children}
    </button>
  );
}

/*
  Pegar la lista, o traerla de un archivo de texto.

  El archivo no se sube: se lee en el navegador y cae en el mismo cuadro. Así
  se ve lo que se va a mandar antes de mandarlo, que con un archivo que se
  sube a ciegas no pasa; y de paso se puede corregir ahí mismo.
*/
function PegarLaLista({
  clase,
  nombres,
  texto,
  setTexto,
  yendo,
  onMandar,
}: {
  clase: ClaseImportacion;
  nombres: { una: string; varias: string; verbo: string };
  texto: string;
  setTexto: React.Dispatch<React.SetStateAction<string>>;
  yendo: boolean;
  onMandar: () => void;
}) {
  const [leyendo, setLeyendo] = useState(false);
  const campo = useRef<HTMLInputElement>(null);

  async function traerDelArchivo(archivo: File) {
    setLeyendo(true);
    try {
      const contenido = await archivo.text();
      setTexto((previo) => (previo.trim() ? `${previo}\n${contenido}` : contenido));
    } finally {
      setLeyendo(false);
      if (campo.current) campo.current.value = '';
    }
  }

  const renglones = texto.split('\n').filter((l) => l.trim()).length;

  return (
    <Tarjeta className="mt-3 px-4 py-3.5">
      <p className={ROTULO}>La lista como esté</p>
      <p className="mt-1 text-xs leading-relaxed text-apagado">
        Pegala tal cual: de un mail, de un mensaje, de lo que te pasó el contratista. No importa
        que esté desordenada ni que falten rubros.
      </p>

      <label htmlFor="lista" className="sr-only">
        La lista de {nombres.varias}
      </label>
      <textarea
        id="lista"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        rows={9}
        placeholder={
          clase === 'tareas'
            ? 'plomeria: colocar termotanque, cambiar flexibles\npintura - 2 manos living y cocina\nrevisar canaleta del fondo'
            : '40 bolsas cemento\nhormigon H21 2,5 m3\n12 varillas hierro 8mm\npintura latex 20 lts'
        }
        className={`${CAMPO} mt-2 min-h-44 resize-y font-normal`}
      />

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <input
            ref={campo}
            id="archivo"
            type="file"
            accept=".txt,.csv,.md,text/plain,text/csv"
            onChange={(e) => {
              const archivo = e.target.files?.[0];
              if (archivo) void traerDelArchivo(archivo);
            }}
            className="sr-only"
          />
          <label
            htmlFor="archivo"
            className={`${BOTON.secundario} cursor-pointer`}
          >
            {leyendo ? 'Leyendo…' : 'Traer de un archivo'}
          </label>
        </div>
        {renglones > 0 && (
          <p className="text-[11px] text-apagado">
            {renglones} {renglones === 1 ? 'renglón' : 'renglones'}
          </p>
        )}
      </div>

      <button
        type="button"
        disabled={yendo || !texto.trim()}
        onClick={onMandar}
        className={`${BOTON.grande} mt-3`}
      >
        {yendo ? 'Interpretando…' : 'Interpretar la lista'}
      </button>

      {/*
        Qué cuesta y qué no, dicho antes y no después. Alguien que se entera
        al chocar con el límite se enoja con razón.
      */}
      <p className="mt-2 text-[11px] leading-relaxed text-apagado">
        Interpretar una lista escrita usa la IA y entra en el plan pago. La planilla de Excel no
        la usa y funciona siempre.
      </p>
    </Tarjeta>
  );
}

/*
  La planilla: bajar, llenar, subir.

  El orden importa y por eso el botón de bajar va primero y más grande. Subir
  una planilla cualquiera funciona —reconocemos varios nombres de columna—
  pero la base ya viene con las columnas que esperamos, con un ejemplo, y con
  los ejemplos arriba del encabezado para que no se importen solos.
*/
function ConPlanilla({
  clase,
  nombres,
  yendo,
  onMandar,
}: {
  clase: ClaseImportacion;
  nombres: { una: string; varias: string; verbo: string };
  yendo: boolean;
  onMandar: (datos: FormData) => void;
}) {
  const [elegida, setElegida] = useState<string | null>(null);

  return (
    <>
      <Tarjeta className="mt-3 px-4 py-3.5">
        <p className={ROTULO}>Primero, la planilla</p>
        <p className="mt-1 text-xs leading-relaxed text-apagado">
          Una sola planilla con dos hojas: <strong className="font-semibold text-tinta">Tareas</strong>{' '}
          y <strong className="font-semibold text-tinta">Materiales</strong>. Llenás la que
          necesites, o las dos. Guardala y reusala en cada obra, o mandásela al contratista para
          que la complete.
        </p>
        <a href="/planilla" download className={`${BOTON.grande} mt-3 inline-flex`}>
          Descargar la planilla base
        </a>
        <p className="mt-2 text-[11px] text-apagado">
          Excel, Google Sheets o LibreOffice. Esto no usa la IA, así que no cuesta nada y entra al
          instante.
        </p>
      </Tarjeta>

      <form
        action={onMandar}
        className="mt-3"
      >
        <Tarjeta className="px-4 py-3.5">
          <p className={ROTULO}>Después, subila</p>

          <label htmlFor="planilla" className={`${ETIQUETA} mt-2`}>
            Tu planilla ya llena
          </label>
          <input
            id="planilla"
            name="planilla"
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            required
            onChange={(e) => setElegida(e.target.files?.[0]?.name ?? null)}
            className="mt-1 block w-full text-[13px] file:mr-3 file:rounded-md file:border file:border-linea file:bg-papel file:px-3 file:py-1.5 file:text-[13px] file:text-tinta hover:file:bg-claro"
          />
          {elegida && <p className="mt-1.5 truncate text-[11px] text-apagado">{elegida}</p>}

          <button type="submit" disabled={yendo} className={`${BOTON.grande} mt-3`}>
            {yendo ? 'Leyendo la planilla…' : 'Leer la planilla'}
          </button>

          <p className="mt-2 text-[11px] leading-relaxed text-apagado">
            Leemos las dos hojas. Si además de {nombres.varias} cargaste lo otro, te lo
            preguntamos antes de guardar nada. Lo que esté arriba del encabezado oscuro no se
            importa: ahí está el ejemplo.
          </p>
        </Tarjeta>
      </form>
    </>
  );
}

/*
  La confirmación: lo único que entra a la obra.

  Esta pantalla existe porque la regla de la casa es que la IA propone y una
  persona confirma. Pero no es solo para la IA: la planilla pasa por acá
  igual, porque una columna corrida o un rubro mal escrito se ven acá y no
  después, cuando ya hay cuarenta renglones cargados.

  Lo que se guarda es lo que está en esta pantalla, no lo que propuso el
  modelo: entre una cosa y la otra alguien corrigió rubros y borró renglones,
  y ese trabajo es el que vale.
*/
function Confirmacion({
  obraId,
  clase,
  rubros,
  propuesta,
  onVolver,
}: {
  obraId: string;
  clase: ClaseImportacion;
  rubros: Rubro[];
  propuesta: Propuesta;
  onVolver: () => void;
}) {
  const [items, setItems] = useState(() => (propuesta.items ?? []).map(aFila));
  const [otros, setOtros] = useState(() => (propuesta.tambien?.items ?? []).map(aFila));
  /*
    Arranca tildado cuando esta clase vino vacía y la otra no: ahí no hay
    ninguna duda de qué quiso subir la persona. Si las dos tienen algo, parte
    sin tildar, porque entró por una puerta y lo otro es una pregunta.
  */
  const [tambienLosOtros, setTambienLosOtros] = useState(
    () => (propuesta.items?.length ?? 0) === 0 && (propuesta.tambien?.items.length ?? 0) > 0,
  );
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState<Partial<Record<ClaseImportacion, number>> | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);
  const [yendo, empezar] = useTransition();

  const nombres = COMO_SE_LLAMA[clase];
  const otraClase: ClaseImportacion = clase === 'tareas' ? 'materiales' : 'tareas';
  const otraCosa = COMO_SE_LLAMA[otraClase];
  const ordenados = paraElegir(rubros);
  const porMirar = items.filter((i) => i.avisos.length > 0 && !i.rubroId).length;

  const cuantosOtros = tambienLosOtros ? otros.length : 0;
  const nadaQueAgregar = items.length === 0 && cuantosOtros === 0;

  /* Lo que dice la barra de abajo: lo que va a entrar, no lo que se leyó. */
  const cuentaDeAbajo = [
    items.length > 0 ? `${items.length} ${items.length === 1 ? nombres.una : nombres.varias}` : '',
    cuantosOtros > 0
      ? `${cuantosOtros} ${cuantosOtros === 1 ? otraCosa.una : otraCosa.varias}`
      : '',
  ]
    .filter(Boolean)
    .join(' y ') || 'Nada para agregar';

  function cambiar(indice: number, cambio: Partial<Fila>) {
    setItems((previos) => previos.map((i, j) => (j === indice ? { ...i, ...cambio } : i)));
  }

  if (listo !== null) {
    const entraron = (['tareas', 'materiales'] as const)
      .filter((c) => (listo[c] ?? 0) > 0)
      .map((c) => `${listo[c]} ${listo[c] === 1 ? COMO_SE_LLAMA[c].una : COMO_SE_LLAMA[c].varias}`);

    return (
      <Tarjeta className="mt-4 px-4 py-6 text-center">
        <p className="ancho-titulo text-[19px] font-bold text-verde">
          {entraron.length === 1 ? `Entraron ${entraron[0]}` : `Entraron ${entraron.join(' y ')}`}
        </p>
        <p className="mt-1 text-[13px] text-apagado">Ya están en la obra, por rubro.</p>

        {/* Lo que quedó afuera se dice acá y no en otra pantalla: lo primero
            que hay que saber es qué entró y qué no, sin tener que buscarlo. */}
        {fallo && (
          <p className="mx-auto mt-3 max-w-xs rounded-md border border-oro-suave bg-papel-oro px-3 py-2 text-xs leading-relaxed text-oro">
            {fallo}
          </p>
        )}
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {(['tareas', 'materiales'] as const)
            .filter((c) => (listo[c] ?? 0) > 0)
            .map((c) => (
              <Link
                key={c}
                href={`/obras/${obraId}/${c}`}
                className={c === clase ? BOTON.principal : BOTON.secundario}
              >
                Ver {c === 'tareas' ? 'las tareas' : 'los materiales'}
              </Link>
            ))}
        </div>
      </Tarjeta>
    );
  }

  return (
    <>
      <div className="mt-3 flex items-baseline justify-between gap-2">
        <h2 className="ancho-titulo text-[17px] font-semibold">
          {items.length} {items.length === 1 ? nombres.una : nombres.varias}
        </h2>
        <button type="button" onClick={onVolver} className="text-[11px] text-oro hover:underline">
          Empezar de nuevo
        </button>
      </div>

      {propuesta.aviso && (
        <div className="mt-2">
          <Aviso>{propuesta.aviso}</Aviso>
        </div>
      )}

      {porMirar > 0 && (
        <p className="mt-2 text-xs text-apagado">
          {porMirar === 1
            ? 'Hay 1 que no pudimos clasificar. Elegile el rubro o dejalo sin rubro.'
            : `Hay ${porMirar} que no pudimos clasificar. Elegiles el rubro o dejalos sin rubro.`}
        </p>
      )}

      {error && (
        <div className="mt-2">
          <Error_>{error}</Error_>
        </div>
      )}

      <ul className="mt-3 space-y-1.5 pb-20">
        {items.map((item, i) => (
          <li
            key={i}
            className={`rounded-md border bg-papel px-3 py-2.5 ${
              item.avisos.length > 0 && !item.rubroId ? 'border-oro-suave' : 'border-linea'
            }`}
          >
            <div className="flex items-start gap-2">
              <label className="sr-only" htmlFor={`d${i}`}>
                Qué hay que {nombres.verbo}
              </label>
              <input
                id={`d${i}`}
                value={item.descripcion}
                onChange={(e) => cambiar(i, { descripcion: e.target.value })}
                className="min-w-0 flex-1 border-0 bg-transparent p-0 text-sm leading-snug outline-none"
              />
              <button
                type="button"
                onClick={() => setItems((previos) => previos.filter((_, j) => j !== i))}
                aria-label={`Sacar ${item.descripcion}`}
                className={`${BOTON.icono} -mr-1 shrink-0`}
              >
                <span aria-hidden>✕</span>
              </button>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <label className="sr-only" htmlFor={`r${i}`}>
                Rubro
              </label>
              <select
                id={`r${i}`}
                value={item.rubroId ?? ''}
                onChange={(e) => cambiar(i, { rubroId: e.target.value || null })}
                className={`min-w-0 flex-1 rounded-md border px-2 py-1 text-xs ${
                  item.rubroId ? 'border-linea bg-papel' : 'border-oro bg-papel-oro text-oro'
                }`}
              >
                <option value="">Sin rubro</option>
                {ordenados.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nombre}
                  </option>
                ))}
              </select>

              {clase === 'materiales' && (
                <>
                  <label className="sr-only" htmlFor={`c${i}`}>
                    Cantidad
                  </label>
                  <input
                    id={`c${i}`}
                    value={item.cantidad}
                    onChange={(e) => cambiar(i, { cantidad: e.target.value })}
                    inputMode="decimal"
                    placeholder="Cant."
                    className="w-20 rounded-md border border-linea px-2 py-1 text-xs tabular-nums"
                  />
                  <label className="sr-only" htmlFor={`u${i}`}>
                    Unidad
                  </label>
                  <input
                    id={`u${i}`}
                    value={item.unidad}
                    onChange={(e) => cambiar(i, { unidad: e.target.value })}
                    placeholder="Unidad"
                    className="w-24 rounded-md border border-linea px-2 py-1 text-xs"
                  />
                </>
              )}
            </div>

            {/* Lo que hay que mirar de este renglón, con el motivo. */}
            {item.avisos.map((a, k) => (
              <p key={k} className="mt-1 text-[11px] text-oro">
                {a}
              </p>
            ))}
          </li>
        ))}
      </ul>

      {/*
        Lo que vino en la otra hoja del mismo archivo.

        Va abajo de la lista y no arriba: la pregunta es sobre algo de más, y
        ponerla primero haría dudar de si lo que se pidió está. Parte sin
        tildar cuando las dos hojas trajeron algo, para que agregar lo otro
        sea una decisión y no un descuido.
      */}
      {otros.length > 0 && (
        <div className="mt-3 rounded-md border border-oro-suave bg-papel-oro px-4 py-3.5">
          <label className="flex cursor-pointer items-start gap-2.5">
            <input
              type="checkbox"
              checked={tambienLosOtros}
              onChange={(e) => setTambienLosOtros(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-oro"
            />
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold">
                {items.length === 0
                  ? `No vemos ${nombres.varias} en la planilla, pero sí ${otros.length} ${
                      otros.length === 1 ? otraCosa.una : otraCosa.varias
                    }`
                  : `Además hay ${otros.length} ${
                      otros.length === 1 ? otraCosa.una : otraCosa.varias
                    } en la planilla`}
              </span>
              <span className="mt-0.5 block text-xs leading-relaxed text-apagado">
                {tambienLosOtros
                  ? `Se van a agregar junto con ${items.length > 0 ? 'lo otro' : 'esto'}.`
                  : 'Tildalo si también los querés crear.'}
              </span>
            </span>
          </label>

          {tambienLosOtros && (
            <ul className="mt-2.5 space-y-1 border-t border-oro-suave pt-2.5">
              {otros.map((o, i) => (
                <li key={i} className="flex items-start justify-between gap-2 text-xs">
                  <span className="min-w-0 break-words">
                    {o.descripcion}
                    {o.cantidad && (
                      <span className="text-apagado">
                        {' '}
                        · {o.cantidad}
                        {o.unidad ? ` ${o.unidad}` : ''}
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => setOtros((previos) => previos.filter((_, j) => j !== i))}
                    aria-label={`Sacar ${o.descripcion}`}
                    className="shrink-0 text-apagado hover:text-ladrillo"
                  >
                    <span aria-hidden>✕</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {propuesta.tambien?.aviso && (
            <p className="mt-2 text-[11px] leading-relaxed text-apagado">
              {propuesta.tambien.aviso}
            </p>
          )}
        </div>
      )}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-linea bg-papel px-4 py-2.5">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
          <p className="min-w-0 text-[13px] font-semibold">{cuentaDeAbajo}</p>
          <button
            type="button"
            disabled={yendo || nadaQueAgregar}
            onClick={() =>
              empezar(async () => {
                setError(null);
                const r = await confirmar(obraId, propuesta.origen ?? 'texto', [
                  { clase, items: items.map(aGuardar) },
                  ...(tambienLosOtros && otros.length > 0
                    ? [{ clase: otraClase, items: otros.map(aGuardar) }]
                    : []),
                ]);
                if (r.error) setError(r.error);
                else {
                  setFallo(r.fallo ?? null);
                  setListo(r.cuantos ?? {});
                }
              })
            }
            className={BOTON.principal}
          >
            {yendo ? 'Agregando…' : 'Agregar a la obra'}
          </button>
        </div>
      </div>
    </>
  );
}

/*
  De lo que se edita en pantalla a lo que entiende la acción.

  La cantidad se edita como texto —"2,5" con coma, que es como se escribe
  acá— y la base la quiere con punto. La traducción la hace `leerCantidad`,
  la misma que usa el formulario de a uno: si cada camino leyera a su manera,
  "1.250" sería mil doscientos cincuenta por un lado y uno con veinticinco
  por el otro.

  Una cantidad que no se entiende va como null y no revienta: la unidad es
  opcional, y un renglón sin cantidad es un material igual.
*/
function aGuardar(fila: Fila) {
  const cantidad = leerCantidad(fila.cantidad);

  return {
    descripcion: fila.descripcion,
    rubroId: fila.rubroId,
    cantidad: cantidad === null ? null : String(cantidad),
    unidad: fila.unidad.trim() || null,
  };
}

interface Fila {
  descripcion: string;
  rubroId: string | null;
  cantidad: string;
  unidad: string;
  avisos: string[];
}

/* El item propuesto, pasado a algo que se pueda editar en un formulario. */
function aFila(item: ItemPropuesto): Fila {
  return {
    descripcion: item.descripcion,
    rubroId: item.rubro?.id ?? null,
    /*
      La cantidad va como texto porque el campo es texto: pasarla a número y
      de vuelta le comería los decimales de "2,50" mientras alguien escribe.
    */
    cantidad: item.cantidad === null ? '' : String(item.cantidad).replace('.', ','),
    unidad: item.unidad ?? '',
    avisos: item.avisos.map((a) => a.mensaje),
  };
}
