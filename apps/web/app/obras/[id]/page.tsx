import { Suspense } from 'react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { formatear, formatearFecha } from '@arquentina/core';
import {
  movimientosDe,
  obraPara,
  type MovimientoEnLista,
  type ObraConDetalle,
} from '@arquentina/db';
import { BOTON, Pestanias } from '@/components/ui';
import { usuarioActual } from '@/lib/sesion';

const NOMBRE_DEL_TIPO: Record<string, string> = {
  refaccion: 'Refacción',
  obra_nueva: 'Obra nueva',
  edificio: 'Edificio',
};

export default function Detalle({ params }: PageProps<'/obras/[id]'>) {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <Suspense fallback={<p className="text-sm text-neutral-500">Cargando…</p>}>
        <Contenido params={params} />
      </Suspense>
    </main>
  );
}

async function Contenido({ params }: { params: PageProps<'/obras/[id]'>['params'] }) {
  const { id } = await params;
  const usuario = await usuarioActual();
  if (!usuario) redirect('/sign-in');

  /*
    `obraPara` devuelve null tanto si la obra no existe como si quien pregunta
    no es miembro, y las dos cosas terminan en la misma pantalla. A alguien que
    no tiene nada que ver no se le confirma ni que la obra existe.
  */
  const obra = await obraPara(id, usuario.id);
  if (!obra) notFound();

  const movimientos = await movimientosDe(obra.id);

  return (
    <>
      <Link href="/" className="text-sm text-neutral-600 dark:text-neutral-400">
        ← Mis obras
      </Link>

      <header className="mt-4">
        <h1 className="text-2xl font-semibold tracking-tight">{obra.nombre}</h1>
        <p className="mt-1 text-neutral-600 dark:text-neutral-400">
          {NOMBRE_DEL_TIPO[obra.tipo] ?? obra.tipo} · {obra.direccion}, {obra.ciudad}
        </p>
        {obra.esAdmin && (
          <p className="mt-1 text-sm text-neutral-500">Administrás esta obra</p>
        )}
      </header>

      <Pestanias obraId={obra.id} activa="obra" />

      {/* La pantalla esconde lo que no se puede hacer; la acción lo rechaza igual. */}
      {obra.esAdmin && (
        <div className="mt-6 flex flex-wrap gap-2">
          <Link href={`/obras/${obra.id}/movimiento`} className={BOTON.principal}>
            Cargar un movimiento
          </Link>
          <Link href={`/obras/${obra.id}/comprobante`} className={BOTON.secundario}>
            Sacar foto a una factura
          </Link>
        </div>
      )}

      <Saldos obra={obra} />
      <Movimientos obra={obra} movimientos={movimientos} />
    </>
  );
}

/*
  Cada moneda por su lado, del mismo tamaño y sin total combinado. Sumar pesos
  y dólares daría un número que no existe, y convertirlos obligaría a elegir
  una cotización que cambia todos los días.
*/
function Saldos({ obra }: { obra: ObraConDetalle }) {
  if (obra.saldos.length === 0) {
    return (
      <p className="mt-8 rounded-lg border border-dashed border-neutral-300 px-5 py-6 text-sm text-neutral-600 dark:border-neutral-700 dark:text-neutral-400">
        Esta obra todavía no tiene presupuesto cargado.
      </p>
    );
  }
  return (
    <section className="mt-8 flex flex-wrap gap-x-10 gap-y-5">
      {obra.saldos.map((s) => (
        <div key={s.moneda}>
          <p className="text-xs uppercase tracking-wide text-neutral-500">{s.moneda}</p>
          {/*
            En rojo cuando está en negativo. En una obra se paga igual y
            después entra la plata, así que el negativo es normal — pero tiene
            que verse de un vistazo, no leyendo el signo.
          */}
          <p
            className={`mt-0.5 font-mono text-2xl tabular-nums sm:text-3xl ${
              Number(s.saldo) < 0 ? 'text-red-600 dark:text-red-400' : ''
            }`}
          >
            {formatear(Number(s.saldo), s.moneda, { pais: obra.pais })}
          </p>
        </div>
      ))}
    </section>
  );
}

function Movimientos({
  obra,
  movimientos,
}: {
  obra: ObraConDetalle;
  movimientos: MovimientoEnLista[];
}) {
  /*
    En el celular el monto va debajo de la descripción, no al lado.
    "$2.490.000,00" junto a "Pasé dólares para el hormigón" en 375 px deja la
    descripción en una columna de tres palabras de ancho.
  */
  return (
    <section className="mt-10">
      <h2 className="font-medium">Movimientos</h2>
      {movimientos.length === 0 ? (
        <p className="mt-3 text-sm text-neutral-600 dark:text-neutral-400">
          Todavía no hay ninguno.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-neutral-200 dark:divide-neutral-800">
          {movimientos.map((m) => (
            <li key={m.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
              <div className="min-w-0">
                <p className={m.anulado ? 'line-through text-neutral-500' : ''}>
                  {m.concepto}
                </p>
                <p className="mt-0.5 text-sm text-neutral-500">
                  {formatearFecha(m.fecha)}
                  {m.rubro && ` · ${m.rubro}`}
                  {` · ${m.cargadoPor}`}
                </p>
                {/*
                  Un movimiento anulado se muestra tachado y con el motivo, no
                  se esconde. El libro es un registro: una plata que estuvo y se
                  dio de baja es información. Los saldos sí lo ignoran.
                */}
                {m.anulado && m.motivoAnulado && (
                  <p className="mt-0.5 text-sm text-neutral-500">
                    Anulado: {m.motivoAnulado}
                  </p>
                )}
              </div>
              <div
                className={`shrink-0 sm:text-right ${m.anulado ? 'line-through text-neutral-500' : ''}`}
              >
                {m.patas.map((p) => (
                  <p key={p.moneda} className="font-mono tabular-nums">
                    {formatear(Number(p.monto), p.moneda, { pais: obra.pais })}
                  </p>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
