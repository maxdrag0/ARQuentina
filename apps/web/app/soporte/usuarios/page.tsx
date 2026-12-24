import { Suspense } from 'react';
import { buscarUsuarios } from '@arquentina/db';
import { planEfectivo } from '@arquentina/core';
import { CAMPO, Pantalla, ROTULO, Tarjeta } from '@/components/ui';
import { Encabezado, exigirSoporte } from '../puerta';
import { Plan } from './plan';

export default function Pagina({ searchParams }: PageProps<'/soporte/usuarios'>) {
  return (
    <Suspense fallback={null}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}

async function Contenido({
  searchParams,
}: {
  searchParams: PageProps<'/soporte/usuarios'>['searchParams'];
}) {
  const quien = await exigirSoporte();
  const { q } = await searchParams;
  const buscado = typeof q === 'string' ? q : '';
  const usuarios = await buscarUsuarios(buscado);
  const ahora = new Date();

  return (
    <>
      <Encabezado quien={quien} aca="/soporte/usuarios" />
      <Pantalla>
        {/* Un GET y no una acción: así la búsqueda queda en la URL y se puede
            pegar en un ticket. */}
        <form method="get" className="flex gap-2">
          <label htmlFor="q" className="sr-only">
            Buscar por nombre, mail o teléfono
          </label>
          <input
            id="q"
            name="q"
            defaultValue={buscado}
            placeholder="Nombre, mail o teléfono"
            className={`${CAMPO} flex-1`}
          />
          <button type="submit" className="rounded-md bg-tinta px-4 text-[13px] font-semibold text-claro">
            Buscar
          </button>
        </form>

        <p className="mt-3 text-[11px] text-apagado">
          {usuarios.length === 0
            ? 'Nadie con esos datos.'
            : buscado
              ? `${usuarios.length} ${usuarios.length === 1 ? 'resultado' : 'resultados'}`
              : 'Los últimos que se registraron'}
        </p>

        <ul className="mt-2 space-y-2">
          {usuarios.map((u) => {
            /*
              Lo que vale es el plan efectivo y no la columna: una cuenta con
              plan pago y plan_hasta vencido está en gratis aunque la columna
              diga otra cosa, y soporte tiene que ver lo mismo que ve la app.
            */
            const efectivo = planEfectivo(
              {
                id: u.id,
                creadoEn: new Date(u.creadoEn),
                plan: u.plan as 'gratis' | 'pago',
                planHasta: u.planHasta ? new Date(u.planHasta) : null,
                tipoCuenta: u.tipoCuenta,
              },
              ahora,
            );

            return (
              <li key={u.id}>
                <Tarjeta className="px-4 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="ancho-titulo truncate text-[15px] font-semibold">{u.nombre}</p>
                      <p className="truncate text-xs text-apagado">{u.email}</p>
                    </div>
                    <span
                      className={`shrink-0 rounded-xs px-1.5 py-0.5 text-[10px] font-semibold ${
                        u.tipoCuenta === 'cortesia'
                          ? 'bg-papel-oro text-oro'
                          : efectivo === 'pago'
                            ? 'bg-verde/10 text-verde'
                            : 'border border-linea text-apagado'
                      }`}
                    >
                      {u.tipoCuenta === 'cortesia' ? 'Cortesía' : efectivo === 'pago' ? 'Pago' : 'Gratis'}
                    </span>
                  </div>

                  <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-linea-suave pt-2 text-xs sm:grid-cols-4">
                    <Campo rotulo="Teléfono">
                      {u.telefono ? (
                        <>
                          {u.telefono}
                          {!u.telefonoOk && <span className="ml-1 text-oro">sin verificar</span>}
                        </>
                      ) : (
                        <span className="text-apagado">sin cargar</span>
                      )}
                    </Campo>
                    <Campo rotulo="Administra">{u.obrasQueAdministra}</Campo>
                    <Campo rotulo="Invitado en">{u.obrasDondeEsMiembro}</Campo>
                    <Campo rotulo="Vence">
                      {u.planHasta ? new Date(u.planHasta).toLocaleDateString('es-AR') : '—'}
                    </Campo>
                  </dl>

                  <Plan usuarioId={u.id} nombre={u.nombre} />
                </Tarjeta>
              </li>
            );
          })}
        </ul>
      </Pantalla>
    </>
  );
}

function Campo({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className={ROTULO}>{rotulo}</dt>
      <dd className="truncate">{children}</dd>
    </div>
  );
}
