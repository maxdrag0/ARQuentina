import { Suspense } from 'react';
import { buscarObras } from '@arquentina/db';
import { CAMPO, Pantalla, ROTULO, Tarjeta } from '@/components/ui';
import { Encabezado, exigirSoporte } from '../puerta';
import { Abrir } from './abrir';

export default function Pagina({ searchParams }: PageProps<'/soporte/obras'>) {
  return (
    <Suspense fallback={null}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}

async function Contenido({
  searchParams,
}: {
  searchParams: PageProps<'/soporte/obras'>['searchParams'];
}) {
  const quien = await exigirSoporte();
  const { q, falta } = await searchParams;
  const buscado = typeof q === 'string' ? q : '';
  const obras = await buscarObras(buscado);

  return (
    <>
      <Encabezado quien={quien} aca="/soporte/obras" />
      <Pantalla>
        <form method="get" className="flex gap-2">
          <label htmlFor="q" className="sr-only">
            Buscar por nombre, ciudad o dirección
          </label>
          <input
            id="q"
            name="q"
            defaultValue={buscado}
            placeholder="Nombre, ciudad o dirección"
            className={`${CAMPO} flex-1`}
          />
          <button type="submit" className="rounded-md bg-tinta px-4 text-[13px] font-semibold text-claro">
            Buscar
          </button>
        </form>

        {/*
          El aviso va arriba y no al final: que el panel no muestre plata es
          una decisión del producto, no una limitación, y quien lo usa tiene
          que saberlo antes de buscar y no después.
        */}
        <p className="mt-3 rounded-md border border-linea bg-papel-oro px-3 py-2 text-[11px] leading-relaxed text-tinta">
          Acá no se ven montos, movimientos ni presupuestos. Para entrar a una obra hay que escribir
          el motivo; queda registrado y se le avisa a quien la administra. Adentro sí se ve todo.
        </p>

        {/*
          Se llega acá cuando alguien escribió la dirección de una obra a mano
          sin pasar por el motivo. No es un error de la persona: es la puerta
          haciendo lo suyo, así que el texto explica qué falta y no reta.
        */}
        {falta === 'motivo' && (
          <p className="mt-2 rounded-md border border-ladrillo/30 bg-ladrillo/5 px-3 py-2 text-[11px] leading-relaxed text-tinta">
            Para entrar a una obra hay que escribir el motivo. Buscala abajo y entrá desde ahí; lo
            que escribís vale una hora.
          </p>
        )}

        <ul className="mt-3 space-y-2">
          {obras.map((o) => (
            <li key={o.id}>
              <Tarjeta className="px-4 py-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="ancho-titulo truncate text-[15px] font-semibold">{o.nombre}</p>
                    <p className="truncate text-xs text-apagado">
                      {o.ciudad}
                      {o.pais ? ` · ${o.pais}` : ''}
                    </p>
                  </div>
                  {o.archivadaEn && (
                    <span className="shrink-0 rounded-xs border border-linea px-1.5 py-0.5 text-[10px] font-semibold text-apagado">
                      Archivada
                    </span>
                  )}
                </div>

                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-linea-suave pt-2 text-xs">
                  <div>
                    <dt className={ROTULO}>Administra</dt>
                    <dd className="truncate">{o.adminNombre ?? <span className="text-apagado">sin administrador</span>}</dd>
                  </div>
                  <div>
                    <dt className={ROTULO}>Gente</dt>
                    <dd>{o.miembros}</dd>
                  </div>
                </dl>

                <Abrir obraId={o.id} nombre={o.nombre} adminEmail={o.adminEmail} />
              </Tarjeta>
            </li>
          ))}
        </ul>

        {obras.length === 0 && (
          <p className="mt-3 text-[13px] text-apagado">No hay obras con esos datos.</p>
        )}
      </Pantalla>
    </>
  );
}
