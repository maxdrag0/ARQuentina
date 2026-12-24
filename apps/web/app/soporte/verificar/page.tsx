import { Suspense } from 'react';
import Link from 'next/link';
import { Pantalla, Tarjeta } from '@/components/ui';
import { esDeSoporte } from '@/lib/soporte';
import { redirect } from 'next/navigation';

/*
  Lo que ve alguien de soporte cuando le falta el segundo factor o se le
  venció. No es un error: es el paso que falta, así que explica cuál es.
*/
export default function Pagina({ searchParams }: PageProps<'/soporte/verificar'>) {
  return (
    <Suspense fallback={null}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}

async function Contenido({
  searchParams,
}: {
  searchParams: PageProps<'/soporte/verificar'>['searchParams'];
}) {
  if (!(await esDeSoporte())) redirect('/obras');

  const { porque } = await searchParams;
  const nuncaLoHizo = porque === 'sin_segundo_factor';

  return (
    <Pantalla>
      <Tarjeta className="px-4 py-6">
        <h1 className="ancho-titulo text-[19px] font-bold">
          {nuncaLoHizo ? 'Falta el segundo factor' : 'Se venció tu verificación'}
        </h1>

        <p className="mt-2 text-[13px] leading-relaxed text-apagado">
          {nuncaLoHizo ? (
            <>
              El panel de soporte ve cuentas, obras y planes de todo el mundo. Para entrar hace
              falta un segundo factor, y tu cuenta todavía no tiene uno configurado. Activalo en tu
              perfil con una app de autenticación y guardá los códigos de respaldo.
            </>
          ) : (
            <>
              El segundo factor vale 12 horas. Pasaron más, así que hay que repetirlo. Cerrá sesión
              y volvé a entrar: no es que perdiste el permiso.
            </>
          )}
        </p>

        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <Link
            href="/cuenta"
            className="inline-flex min-h-11 items-center justify-center rounded-md bg-tinta px-5 text-[15px] font-semibold text-claro"
          >
            {nuncaLoHizo ? 'Ir a mi cuenta' : 'Ir a mi cuenta'}
          </Link>
          <Link
            href="/obras"
            className="inline-flex min-h-11 items-center justify-center rounded-md border border-linea px-5 text-[15px] font-semibold text-apagado"
          >
            Volver a mis obras
          </Link>
        </div>
      </Tarjeta>
    </Pantalla>
  );
}
