import { Suspense } from 'react';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import {
  COOKIE_PREFERENCIAS,
  formatear,
  formatearFecha,
  leerPreferencias,
  nombreDelTipo,
} from '@arquentina/core';
import {
  movimientosDe,
  obraPara,
  type MovimientoEnLista,
  type ObraConDetalle,
} from '@arquentina/db';
import { Barra, Pantalla, Pestanias, ROTULO, Tarjeta } from '@/components/ui';
import { IconoFoto, IconoMicrofono, IconoMovimiento } from '@/components/iconos';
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

  const [movimientos, prefs] = await Promise.all([
    movimientosDe(obra.id),
    cookies().then((tarro) => leerPreferencias(tarro.get(COOKIE_PREFERENCIAS)?.value)),
  ]);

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
            <Atajo
              href={`/obras/${obra.id}/movimiento`}
              icono={<IconoMovimiento className="text-oro" />}
            >
              Cargar movimiento
            </Atajo>
            <Atajo
              href={`/obras/${obra.id}/comprobante`}
              icono={<IconoFoto className="text-apagado" />}
            >
              Foto de factura
            </Atajo>
          </div>
        )}

        {/*
          Contar algo hablando va solo, debajo y al ancho entero: no es una
          forma más de cargar un movimiento, es la que carga varias cosas de
          clases distintas de una vez.
        */}
        {obra.esAdmin && (
          <div className="mt-2">
            <Atajo href={`/obras/${obra.id}/dictar`} icono={<IconoMicrofono className="text-oro" />}>
              Contar algo hablando
            </Atajo>
          </div>
        )}

        <Movimientos
          obra={obra}
          movimientos={movimientos}
          puedeAnular={obra.esAdmin}
          verAnuladosInicial={prefs.anulados ?? false}
        />
      </Pantalla>
    </>
  );
}

/*
  Los atajos de los mockups: dos fichas de papel, ancho partido, el ícono
  arriba y el nombre abajo. Es lo que se toca apenas se abre la obra, así que
  va antes que la lista y no escondido en un menú.

  44 px de alto: es de los lugares donde el dedo importa.
*/
function Atajo({
  href,
  icono,
  children,
}: {
  href: string;
  icono: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="flex min-h-11 flex-1 flex-col items-center justify-center gap-1 rounded-md border border-linea bg-papel px-2 py-2.5 text-center transition-colors hover:border-apagado/40 active:bg-fondo"
    >
      {icono}
      <span className="text-[11px] font-semibold">{children}</span>
    </Link>
  );
}

/*
  Cada moneda por su lado, del mismo tamaño y sin total combinado. Sumar pesos
  y dólares daría un número que no existe, y convertirlos obligaría a elegir
  una cotización que cambia todos los días.

  Las dos van iguales: mismo rótulo arriba, mismo tamaño de cifra, una debajo
  de la otra separadas por una línea fina. Lo pidió Max y tiene razón de obra:
  en una obra con presupuesto en dólares, los dólares no son el dato chico. Y
  hacer la segunda más petisa sugiere una jerarquía que no existe —no es un
  subtotal de la primera, es otra plata—.

  Los colores sí son distintos, y eso no es decoración: oro es la moneda
  principal, verde la segunda, ladrillo cualquiera de las dos en negativo.
*/
function Saldos({ obra }: { obra: ObraConDetalle }) {
  if (obra.saldos.length === 0) {
    return (
      <p className="mt-3 rounded-md border border-dashed border-linea px-4 py-6 text-center text-[13px] text-apagado">
        Esta obra todavía no tiene presupuesto cargado.
      </p>
    );
  }

  return (
    <Tarjeta className="mt-3 divide-y divide-linea-suave px-4">
      {obra.saldos.map((s, i) => {
        const monto = Number(s.saldo);
        /*
          En ladrillo cuando está en negativo. En una obra se paga igual y
          después entra la plata, así que el negativo es normal — pero tiene
          que verse de un vistazo, no leyendo el signo.
        */
        const color = monto < 0 ? 'text-ladrillo' : i === 0 ? 'text-oro' : 'text-verde';

        return (
          <div key={s.moneda} className="py-3">
            <p className={ROTULO}>{s.moneda} disponibles</p>
            <p
              className={`ancho-cifra text-[32px] font-semibold leading-none tabular-nums sm:text-[38px] ${color}`}
            >
              {formatear(monto, s.moneda, { pais: obra.pais })}
            </p>
          </div>
        );
      })}
    </Tarjeta>
  );
}
