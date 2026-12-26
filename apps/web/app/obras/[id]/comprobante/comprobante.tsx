'use client';

import { useActionState, useRef, useState } from 'react';
import { TIPOS_QUE_ACEPTAMOS, formatear, type EgresoPropuesto, paraElegir } from '@arquentina/core';
import type { Rubro } from '@arquentina/db';
import { prepararFoto, FotoIlegible } from '@/lib/foto';
import { APAGADO, Aviso, BOTON, CAMPO, ETIQUETA, Error_ } from '@/components/ui';
import { confirmar, leer, type EstadoDeGuardado, type EstadoDeLectura } from './acciones';

export function Comprobante({
  obraId,
  principal,
  secundaria,
  pais,
  rubros,
}: {
  obraId: string;
  principal: string;
  secundaria: string | null;
  pais: string;
  rubros: Rubro[];
}) {
  const [lectura, pedirLectura, leyendo] = useActionState<EstadoDeLectura, FormData>(leer, {});
  const [problema, setProblema] = useState<string | null>(null);
  const [vistaPrevia, setVistaPrevia] = useState<string | null>(null);
  const formulario = useRef<HTMLFormElement>(null);
  const campoFoto = useRef<HTMLInputElement>(null);

  /*
    La foto se reprocesa acá, en el navegador, antes de salir.

    Una foto de celular pesa 3 a 5 MB y esto se sube desde una obra, con la
    señal que haya. Achicarla a unos 400 KB es la diferencia entre que funcione
    y que no. De paso convierte el HEIC del iPhone, que Gemini no lee, y manda
    menos resolución: Gemini cobra la imagen por lo que mide.
  */
  async function alElegirFoto(e: React.ChangeEvent<HTMLInputElement>) {
    const elegido = e.target.files?.[0];
    if (!elegido) return;

    setProblema(null);
    try {
      const lista = await prepararFoto(elegido);
      setVistaPrevia(URL.createObjectURL(lista.archivo));

      /*
        El campo se reemplaza por la foto ya achicada. Sin esto se subiría la
        original y todo el trabajo anterior no habría servido de nada.
      */
      const traspaso = new DataTransfer();
      traspaso.items.add(new File([lista.archivo], 'comprobante.jpg', { type: 'image/jpeg' }));
      if (campoFoto.current) campoFoto.current.files = traspaso.files;

      formulario.current?.requestSubmit();
    } catch (x) {
      setProblema(
        x instanceof FotoIlegible ? x.message : 'No pudimos abrir esa foto. Probá con otra.',
      );
    }
  }

  if (lectura.egreso) {
    return (
      <Revision
        egreso={lectura.egreso}
        obraId={obraId}
        principal={principal}
        secundaria={secundaria}
        pais={pais}
        rubros={rubros}
        vistaPrevia={vistaPrevia}
      />
    );
  }

  return (
    <div className="mt-6">
      <form ref={formulario} action={pedirLectura}>
        <input type="hidden" name="obraId" value={obraId} />
        <input
          ref={campoFoto}
          type="file"
          name="foto"
          /*
            Sin `image/heic` a propósito. Parece al revés, pero es lo que hace
            que iOS convierta la foto a JPEG solo: si lo ofrecemos, macOS
            Safari deja de convertir y Safari 17 renombra a .heic archivos que
            son PNG o JPG.
          */
          accept={TIPOS_QUE_ACEPTAMOS}
          /* Abre la cámara de atrás directo en el celular, sin pasar por la galería. */
          capture="environment"
          onChange={alElegirFoto}
          disabled={leyendo}
          className="sr-only"
          id="foto"
        />
        <label
          htmlFor="foto"
          className={`${BOTON.principal} w-full cursor-pointer sm:w-auto ${leyendo ? 'pointer-events-none opacity-50' : ''}`}
        >
          {leyendo ? 'Leyendo la factura…' : 'Sacar o elegir una foto'}
        </label>
      </form>

      {problema && <div className="mt-4"><Error_>{problema}</Error_></div>}
      {lectura.error && <div className="mt-4"><Error_>{lectura.error}</Error_></div>}

      <p className={`mt-4 text-sm ${APAGADO}`}>
        Se guarda un egreso por comprobante, con el total final que pagaste. El detalle de
        renglones queda al lado.
      </p>
    </div>
  );
}

/*
  Lo que la IA propuso, para mirar antes de guardar.

  Todos los campos se pueden corregir. Lo que se guarda es lo que queda acá
  después de que alguien lo miró, nunca lo que la IA dijo: una lectura de una
  foto arrugada no escribe sola en el libro de una obra.
*/
function Revision({
  egreso,
  obraId,
  principal,
  secundaria,
  pais,
  rubros,
  vistaPrevia,
}: {
  egreso: EgresoPropuesto;
  obraId: string;
  principal: string;
  secundaria: string | null;
  pais: string;
  rubros: Rubro[];
  vistaPrevia: string | null;
}) {
  const [estado, guardar, guardando] = useActionState<EstadoDeGuardado, FormData>(confirmar, {});

  /* El total viene en centavos enteros; el campo lo quiere escrito como se lee. */
  const totalEscrito =
    egreso.total === null ? '' : (egreso.total / 100).toFixed(2).replace('.', ',');

  return (
    <form action={guardar} className="mt-6 space-y-5">
      <input type="hidden" name="obraId" value={obraId} />

      {vistaPrevia && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={vistaPrevia}
          alt="El comprobante que sacaste"
          className="max-h-64 w-full rounded-md border border-linea bg-papel object-contain"
        />
      )}

      {egreso.avisos.length > 0 && (
        <div className="space-y-2">
          {egreso.avisos.map((a) => (
            <Aviso key={a.motivo}>{a.mensaje}</Aviso>
          ))}
        </div>
      )}

      <div>
        <label htmlFor="concepto" className={ETIQUETA}>Qué fue la compra</label>
        <input
          id="concepto"
          name="concepto"
          maxLength={300}
          defaultValue={egreso.concepto}
          className={CAMPO}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="total" className={ETIQUETA}>Total pagado</label>
          <input
            id="total"
            name="total"
            inputMode="decimal"
            defaultValue={totalEscrito}
            placeholder="0,00"
            className={`${CAMPO} tabular-nums`}
            autoFocus={egreso.total === null}
          />
        </div>
        <div>
          <label htmlFor="fecha" className={ETIQUETA}>Fecha</label>
          <input id="fecha" name="fecha" type="date" defaultValue={egreso.fecha} className={CAMPO} />
        </div>
      </div>

      {secundaria && (
        <div>
          <label htmlFor="moneda" className={ETIQUETA}>Moneda</label>
          <select id="moneda" name="moneda" defaultValue={egreso.moneda} className={CAMPO}>
            <option value={principal}>{principal}</option>
            <option value={secundaria}>{secundaria}</option>
          </select>
        </div>
      )}
      {!secundaria && <input type="hidden" name="moneda" value={principal} />}

      <div>
        <label htmlFor="rubroId" className={ETIQUETA}>Rubro</label>
        <select id="rubroId" name="rubroId" defaultValue={egreso.rubro?.id ?? ''} className={CAMPO}>
          <option value="">Sin rubro</option>
          {paraElegir(rubros).map((r) => (
            <option key={r.id} value={r.id}>{r.nombre}</option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="numero" className={ETIQUETA}>
          Número de comprobante <span className={APAGADO}>(opcional)</span>
        </label>
        <input id="numero" name="numero" maxLength={60} defaultValue={egreso.numero ?? ''} className={CAMPO} />
      </div>

      {/*
        Los renglones son detalle de lo que se compró, no se convierten en
        egresos. En una factura A van en neto y el total lleva IVA: cargar
        renglones dejaría el libro 21% corto en cada compra.
      */}
      {egreso.renglones.length > 0 && (
        <details className="rounded-md border border-linea bg-papel px-3 py-2.5">
          <summary className="cursor-pointer text-sm font-medium">
            Detalle de la factura ({egreso.renglones.length})
          </summary>
          <ul className={`mt-3 space-y-1 text-sm ${APAGADO}`}>
            {egreso.renglones.map((r, i) => (
              <li key={i} className="flex justify-between gap-4">
                <span className="min-w-0">{r.descripcion}</span>
                {r.importe !== null && (
                  <span className="shrink-0 tabular-nums">
                    {formatear(r.importe, egreso.moneda, { pais })}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      {estado.error && <Error_>{estado.error}</Error_>}

      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={guardando} className={BOTON.principal}>
          {guardando ? 'Guardando…' : 'Guardar el egreso'}
        </button>
        <a href={`/obras/${obraId}`} className={BOTON.secundario}>Cancelar</a>
      </div>
    </form>
  );
}
