import { Suspense } from 'react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { formatear, formatearFecha, nombreDelTipo } from '@arquentina/core';
import {
  movimientosDe,
  obraPara,
  type MovimientoEnLista,
  type ObraConDetalle,
} from '@arquentina/db';
import { Barra, Pantalla, Pestanias, ROTULO, Tarjeta } from '@/components/ui';
import { usuarioActual } from '@/lib/sesion';
import { Movimientos } from './movimientos';

export default function Detalle({ params }: PageProps<'/obras/[id]'>) {
  return (
    <Suspense
      fallback={
        <Pantalla>
          <p className="text-[13px] text-apagado">Cargando…</p>
        </Pantalla>
      }
    >
      <Contenido params={params} />
    </Suspense>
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
      <Barra
        titulo={obra.nombre}
        bajada={`${nombreDelTipo(obra.tipo)} · ${obra.direccion}, ${obra.ciudad}`}
        volverA="/"
        volverTexto="Mis obras"
      />

      <Pantalla>
        <Pestanias obraId={obra.id} activa="obra" comoSoporte={obra.comoSoporte} />

        <Saldos obra={obra} />

        {/* La pantalla esconde lo que no se puede hacer; la acción lo rechaza igual. */}
        {obra.esAdmin && (
          <div className="mt-3 flex gap-2">
            <Atajo href={`/obras/${obra.id}/movimiento`} signo="±" color="text-oro">
              Cargar movimiento
            </Atajo>
            <Atajo href={`/obras/${obra.id}/comprobante`} signo="▣" color="text-apagado">
              Foto de factura
            </Atajo>
          </div>
        )}

        <Movimientos obra={obra} movimientos={movimientos} puedeAnular={obra.esAdmin} />
      </Pantalla>
    </>
  );
}

/*
  Los atajos de los mockups: dos fichas de papel, ancho partido, el signo
  arriba y el nombre abajo. Es lo que se toca apenas se abre la obra, así que
  va antes que la lista y no escondido en un menú.
*/
function Atajo({
  href,
  signo,
  color,
  children,
}: {
  href: string;
  signo: string;
  color: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="flex flex-1 flex-col items-center gap-1 rounded-md border border-linea bg-papel px-2 py-2.5 text-center transition-colors hover:border-apagado/40"
    >
      <span aria-hidden className={`text-base leading-none ${color}`}>
        {signo}
      </span>
      <span className="text-[11px] font-semibold">{children}</span>
    </Link>
  );
}

/*
  Cada moneda por su lado, del mismo tamaño y sin total combinado. Sumar pesos
  y dólares daría un número que no existe, y convertirlos obligaría a elegir
  una cotización que cambia todos los días.

  La principal va grande, que es el número al que se viene a esta pantalla. La
  segunda va abajo, más chica pero con el mismo peso visual que en los mockups:
  rótulo al lado del monto en vez de encima.
*/
function Saldos({ obra }: { obra: ObraConDetalle }) {
  if (obra.saldos.length === 0) {
    return (
      <p className="mt-3 rounded-md border border-dashed border-linea px-4 py-6 text-center text-[13px] text-apagado">
        Esta obra todavía no tiene presupuesto cargado.
      </p>
    );
  }

  const [principal, ...resto] = obra.saldos;

  return (
    <Tarjeta className="mt-3 px-4 py-3.5">
      <p className={ROTULO}>{principal.moneda} disponibles</p>
      {/*
        En rojo cuando está en negativo. En una obra se paga igual y después
        entra la plata, así que el negativo es normal — pero tiene que verse de
        un vistazo, no leyendo el signo.
      */}
      <p
        className={`ancho-cifra text-[34px] font-semibold leading-tight tabular-nums sm:text-[40px] ${
          Number(principal.saldo) < 0 ? 'text-ladrillo' : 'text-oro'
        }`}
      >
        {formatear(Number(principal.saldo), principal.moneda, { pais: obra.pais })}
      </p>

      {resto.map((s) => (
        <div
          key={s.moneda}
          className="mt-2.5 flex items-baseline gap-2.5 border-t border-linea-suave pt-2.5"
        >
          <span className={ROTULO}>{s.moneda}</span>
          <span
            className={`ancho-cifra text-[22px] font-semibold tabular-nums ${
              Number(s.saldo) < 0 ? 'text-ladrillo' : 'text-verde'
            }`}
          >
            {formatear(Number(s.saldo), s.moneda, { pais: obra.pais })}
          </span>
        </div>
      ))}
    </Tarjeta>
  );
}
