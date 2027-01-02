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
  marcasDePresupuesto,
  movimientosDe,
  obraPara,
  resumenDePresupuestos,
  type MovimientoEnLista,
  type ObraConDetalle,
  type ResumenDePresupuestos,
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

  /*
    Las marcas de presupuesto se piden aparte del libro a propósito: el libro lo
    ve toda la obra y las marcas no. `marcasDePresupuesto` filtra por
    `ve_presupuesto` adentro del SQL, así que a quien no tiene acceso le vuelve
    vacío y sus egresos se dibujan como cualquier otro.
  */
  const [movimientos, prefs, resumen, marcas] = await Promise.all([
    movimientosDe(obra.id),
    cookies().then((tarro) => leerPreferencias(tarro.get(COOKIE_PREFERENCIAS)?.value)),
    resumenDePresupuestos(obra.id, usuario.id),
    marcasDePresupuesto(obra.id, usuario.id),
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

        <Presupuestos obra={obra} resumen={resumen} />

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
          marcas={marcas}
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

/*
  Los presupuestos, resumidos, con el link a la pantalla entera.

  No hay una quinta solapa arriba porque las cuatro están medidas para entrar a
  375 px: con cinco le tocan 65 px a cada una y "Materiales" mide 66. Pero lo
  que decide que esto vaya acá y no en una solapa es otra cosa: a quien no
  tiene acceso a ningún presupuesto no se le dibuja nada, así que ni se entera
  de que la obra tiene presupuestos cargados. Una solapa ausente se nota.

  `resumenDePresupuestos` ya filtró por `ve_presupuesto` adentro del SQL. Acá no
  hay un segundo chequeo: una lista vacía es una lista vacía, sea porque no hay
  ninguno o porque no le corresponden.
*/
function Presupuestos({
  obra,
  resumen,
}: {
  obra: ObraConDetalle;
  resumen: ResumenDePresupuestos[];
}) {
  const href = `/obras/${obra.id}/presupuestos`;

  if (resumen.length === 0) {
    /*
      El creador ve la puerta aunque no haya cargado ninguno: si no, no tiene
      por dónde entrar. Cualquier otro no ve nada.
    */
    if (!obra.esCreador) return null;
    return (
      <Link
        href={href}
        className="mt-3 flex min-h-11 items-center justify-between gap-2 rounded-md border border-dashed border-linea px-4 transition-colors hover:border-oro"
      >
        <span className="text-[13px] text-apagado">Cargar tus presupuestos</span>
        <span aria-hidden className="text-apagado">
          ›
        </span>
      </Link>
    );
  }

  const cuantos = resumen.reduce((t, r) => t + r.cuantos, 0);

  return (
    <Link href={href} className="mt-3 block">
      <Tarjeta className="px-4 py-3 transition-colors hover:border-apagado/40">
        <div className="flex items-baseline justify-between gap-2">
          <p className={ROTULO}>Presupuestos</p>
          <span className="shrink-0 text-[11px] tabular-nums text-apagado">
            {cuantos} · ver ›
          </span>
        </div>

        {/* Una línea por moneda y sin total combinado, igual que los saldos. */}
        <dl className="mt-2 space-y-1.5">
          {resumen.map((r) => {
            const saldo = Number(r.saldo);
            return (
              <div key={r.moneda} className="flex items-baseline justify-between gap-3">
                <dt className="text-[13px] text-apagado">
                  {resumen.length > 1 ? `${r.moneda} · queda` : 'Queda por pagar'}
                </dt>
                <dd
                  className={
                    'ancho-cifra shrink-0 text-[17px] font-semibold tabular-nums ' +
                    (saldo < 0 ? 'text-ladrillo' : '')
                  }
                >
                  {formatear(saldo, r.moneda, { pais: obra.pais })}
                </dd>
              </div>
            );
          })}
        </dl>
      </Tarjeta>
    </Link>
  );
}
