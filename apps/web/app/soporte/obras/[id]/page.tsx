import { Suspense } from 'react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { formatear, formatearFecha, nombreDelTipo } from '@arquentina/core';
import {
  aperturaReciente,
  miembrosDe,
  movimientosDe,
  obraParaSoporte,
  type MiembroDeObra,
  type MovimientoEnLista,
  type ObraVistaPorSoporte,
} from '@arquentina/db';
import { Pantalla, ROTULO, Tarjeta } from '@/components/ui';
import { Encabezado, exigirSoporte } from '../../puerta';

export default function Pagina({ params }: PageProps<'/soporte/obras/[id]'>) {
  return (
    <Suspense fallback={null}>
      <Contenido params={params} />
    </Suspense>
  );
}

/*
  La obra de otro, vista desde soporte y sin tocar nada.

  Dos puertas, no una. `exigirSoporte` dice que esta persona puede estar en el
  panel; `aperturaReciente` dice que además escribió por qué entra a ESTA obra.
  Sin la segunda, el motivo sería un formulario que se saltea escribiendo la
  dirección a mano, y todo lo que el panel promete —que abrir una obra queda
  anotado— se caería por ahí.

  Acá sí se ven los montos, al revés que en el listado. Es la diferencia entre
  buscar y entrar: a soporte se le escribe cuando alguien dice que un número
  está mal, y sin los números no hay nada que contestar.

  Esta pantalla no escribe nada y se queda así. Para corregir está el botón que
  lleva a las pantallas de la obra de verdad, donde soporte entra con permisos
  de administrador: las mismas pantallas, las mismas validaciones y el mismo
  libro. Un segundo juego de formularios "para soporte" sería el lugar perfecto
  para que un invariante de la plata se escape sin que nadie lo note.
*/
async function Contenido({ params }: { params: PageProps<'/soporte/obras/[id]'>['params'] }) {
  const quien = await exigirSoporte();
  const { id } = await params;

  if (!(await aperturaReciente(quien.email, id))) {
    redirect('/soporte/obras?falta=motivo');
  }

  const obra = await obraParaSoporte(id);
  if (!obra) notFound();

  const [movimientos, gente] = await Promise.all([movimientosDe(obra.id), miembrosDe(obra.id)]);

  return (
    <>
      <Encabezado quien={quien} aca="/soporte/obras" />
      <Pantalla>
        <Link
          href="/soporte/obras"
          className="text-[11px] font-semibold text-apagado underline underline-offset-2 hover:text-tinta"
        >
          ← Obras
        </Link>

        {/*
          El aviso va arriba del nombre. Quien mira esta pantalla tiene abierta
          la obra de un cliente, y eso tiene que estar dicho antes que nada:
          dos pestañas más tarde es fácil olvidarse de en cuál se está.
        */}
        <p className="mt-2 rounded-md border border-ladrillo/30 bg-ladrillo/5 px-3 py-2 text-[11px] leading-relaxed text-tinta">
          Esta obra es de otra persona. Entraste como soporte y quedó registrado con tu mail y el
          motivo que escribiste. Acá solo mirás; para corregir algo entrá a las pantallas de la
          obra, donde escribís como administrador y cada cosa queda firmada con tu nombre, a la
          vista del cliente.
        </p>

        <h1 className="ancho-titulo mt-3 text-[22px] font-bold leading-tight">{obra.nombre}</h1>
        <p className="text-xs text-apagado">
          {nombreDelTipo(obra.tipo)} · {obra.direccion}, {obra.ciudad}
          {obra.pais ? ` (${obra.pais})` : ''}
        </p>
        {obra.archivadaEn && (
          <p className="mt-1 text-[11px] font-semibold text-ladrillo">
            Archivada el {obra.archivadaEn.toLocaleDateString('es-AR')}
          </p>
        )}

        {!obra.archivadaEn && (
          <Link
            href={`/obras/${obra.id}`}
            className="mt-3 flex min-h-11 items-center justify-center rounded-md bg-tinta px-4 text-[13px] font-semibold text-claro"
          >
            Entrar a la obra para corregir
          </Link>
        )}

        <Saldos obra={obra} />
        <Cuentas obra={obra} />
        <Gente gente={gente} />
        <Movimientos obra={obra} movimientos={movimientos} />
      </Pantalla>
    </>
  );
}

/*
  Cada moneda por su lado y todas del mismo tamaño.

  En la obra propia la principal va grande, porque es el número al que se
  viene. Acá no: soporte entra a comparar, no a mirar su plata, y una cifra
  gigante en la pantalla de un cliente invita a leerla como propia.
*/
function Saldos({ obra }: { obra: ObraVistaPorSoporte }) {
  if (obra.saldos.length === 0) {
    return (
      <p className="mt-3 rounded-md border border-dashed border-linea px-4 py-5 text-center text-[13px] text-apagado">
        Sin presupuesto cargado.
      </p>
    );
  }

  return (
    <div className="mt-3 space-y-2">
      {obra.saldos.map((s) => (
        <Tarjeta key={s.moneda} className="px-4 py-3">
          <p className={ROTULO}>{s.moneda} disponibles</p>
          <p
            className={`ancho-cifra text-[26px] font-semibold leading-tight tabular-nums ${
              Number(s.saldo) < 0 ? 'text-ladrillo' : 'text-tinta'
            }`}
          >
            {formatear(Number(s.saldo), s.moneda, { pais: obra.pais })}
          </p>
        </Tarjeta>
      ))}
    </div>
  );
}

/** Tareas y materiales, para saber si la obra se usa o quedó a medio cargar. */
function Cuentas({ obra }: { obra: ObraVistaPorSoporte }) {
  const filas: [string, string][] = [
    ['Tareas', `${obra.tareasPendientes} pendientes · ${obra.tareasHechas} hechas`],
    ['Materiales', `${obra.materialesPendientes} por comprar · ${obra.materialesComprados} comprados`],
    ['Monedas', obra.monedaSecundaria ? `${obra.monedaPrincipal} y ${obra.monedaSecundaria}` : obra.monedaPrincipal],
    ['Creada', obra.creadaEn.toLocaleDateString('es-AR')],
  ];

  return (
    <Tarjeta className="mt-2 px-4 py-3">
      <dl className="grid grid-cols-1 gap-y-2 text-xs sm:grid-cols-2 sm:gap-x-4">
        {filas.map(([rotulo, valor]) => (
          <div key={rotulo}>
            <dt className={ROTULO}>{rotulo}</dt>
            <dd>{valor}</dd>
          </div>
        ))}
      </dl>
    </Tarjeta>
  );
}

function Gente({ gente }: { gente: MiembroDeObra[] }) {
  return (
    <section className="mt-3">
      <h2 className={ROTULO}>Gente de la obra</h2>
      <ul className="mt-1.5 space-y-1.5">
        {gente.map((p) => (
          <li key={p.usuarioId}>
            <Tarjeta className="flex items-center justify-between gap-2 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold">{p.nombre}</p>
                <p className="truncate text-[11px] text-apagado">{p.email}</p>
              </div>
              <span className="shrink-0 rounded-xs border border-linea px-1.5 py-0.5 text-[10px] font-semibold text-apagado">
                {p.rol === 'admin' ? (p.esAdmin ? 'Administra' : 'Admin suspendido') : 'Mira'}
              </span>
            </Tarjeta>
          </li>
        ))}
      </ul>
      {gente.length === 0 && <p className="mt-1.5 text-[13px] text-apagado">No quedó nadie.</p>}
    </section>
  );
}

/*
  El libro, de solo lectura y con los anulados a la vista.

  En la obra propia los anulados se esconden hasta que alguien los pide, porque
  molestan. Acá van siempre: el motivo más común para que soporte entre es
  justamente un movimiento que se anuló, o uno que habría que haber anulado.
*/
function Movimientos({
  obra,
  movimientos,
}: {
  obra: ObraVistaPorSoporte;
  movimientos: MovimientoEnLista[];
}) {
  return (
    <section className="mt-4">
      <h2 className={ROTULO}>Movimientos ({movimientos.length})</h2>
      <ul className="mt-1.5 space-y-1.5">
        {movimientos.map((m) => (
          <li key={m.id}>
            <Tarjeta className={`px-3 py-2 ${m.anulado ? 'opacity-60' : ''}`}>
              <div className="flex items-baseline justify-between gap-2">
                <p
                  className={`min-w-0 flex-1 truncate text-[13px] font-semibold ${
                    m.anulado ? 'line-through' : ''
                  }`}
                >
                  {m.concepto}
                </p>
                <span className="shrink-0 text-[10px] uppercase tracking-wide text-apagado">
                  {m.tipo}
                </span>
              </div>

              {/* Las cifras se apilan y no van en fila: a 375 px dos montos y
                  una fecha en un renglón se salen de la tarjeta. */}
              <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                {m.patas.map((p, i) => (
                  <span
                    key={`${p.moneda}-${i}`}
                    className={`ancho-cifra text-[15px] font-semibold tabular-nums ${
                      m.anulado ? 'line-through' : ''
                    }`}
                  >
                    {formatear(Number(p.monto), p.moneda, { pais: obra.pais }, { conDecimales: true })}
                  </span>
                ))}
              </div>

              <p className="mt-0.5 text-[11px] text-apagado">
                {formatearFecha(m.fecha)} · {m.cargadoPor}
                {m.rubro ? ` · ${m.rubro}` : ''}
                {m.cotizacion ? ` · cotización ${m.cotizacion}` : ''}
              </p>

              {m.anulado && (
                <p className="mt-0.5 text-[11px] font-semibold text-ladrillo">
                  Anulado{m.motivoAnulado ? `: ${m.motivoAnulado}` : ''}
                </p>
              )}
            </Tarjeta>
          </li>
        ))}
      </ul>
      {movimientos.length === 0 && (
        <p className="mt-1.5 text-[13px] text-apagado">Todavía no se cargó nada.</p>
      )}
    </section>
  );
}
