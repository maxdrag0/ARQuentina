import { redirect } from 'next/navigation';
import Link from 'next/link';
import { Pantalla, Tarjeta } from '@/components/ui';
import { accesoDeSoporte, type QuienEsDeSoporte } from '@/lib/soporte';

/*
  La puerta del panel.

  Se llama al principio de cada pantalla y no desde un layout: con
  cacheComponents el layout y la página se arman en paralelo, así que un
  chequeo en el layout no frena lo de adentro. Una puerta que no frena no es
  una puerta.
*/
export async function exigirSoporte(): Promise<QuienEsDeSoporte | never> {
  const acceso = await accesoDeSoporte();
  if (acceso.ok) return acceso.quien;

  if (acceso.porque === 'sin_sesion') redirect('/sign-in');

  /*
    A quien no es de soporte no se le dice que el panel existe. "No tenés
    permiso" ya cuenta que hay algo del otro lado y a quién buscar.
  */
  if (acceso.porque === 'no_es_soporte') redirect('/obras');

  redirect(`/soporte/verificar?porque=${acceso.porque}`);
}

export function Encabezado({ quien, aca }: { quien: QuienEsDeSoporte; aca: string }) {
  const horas = Math.floor(quien.minutosDesdeElSegundoFactor / 60);

  return (
    <header className="sticky top-0 z-10 bg-tinta text-claro">
      <div className="mx-auto w-full max-w-4xl px-4 py-3 sm:px-6">
        <div className="flex items-center justify-between gap-3">
          <span className="ancho-titulo text-[15px] font-bold">
            Soporte
            <span className="ml-2 rounded-xs bg-oro-vivo px-1.5 py-0.5 text-[10px] font-semibold text-tinta">
              interno
            </span>
          </span>
          <Link href="/obras" className="text-[11px] text-apagado-claro hover:text-claro">
            Salir del panel
          </Link>
        </div>

        <nav className="-mb-px mt-2.5 flex gap-4 overflow-x-auto">
          {[
            ['Resumen', '/soporte'],
            ['Usuarios', '/soporte/usuarios'],
            ['Obras', '/soporte/obras'],
            ['Registro', '/soporte/registro'],
          ].map(([texto, href]) => (
            <Link
              key={href}
              href={href!}
              className={`shrink-0 border-b-2 pb-1.5 text-[13px] font-semibold transition-colors ${
                aca === href
                  ? 'border-oro-vivo text-claro'
                  : 'border-transparent text-apagado-claro hover:text-claro'
              }`}
            >
              {texto}
            </Link>
          ))}
        </nav>
      </div>

      {/* Quién está mirando y hace cuánto se verificó, siempre a la vista: lo
          que se hace acá queda con nombre y apellido en el registro. */}
      <div className="border-t border-[#2b3b42] bg-[#1d2d34]">
        <p className="mx-auto w-full max-w-4xl px-4 py-1.5 text-[11px] text-apagado-claro sm:px-6">
          {quien.email} · segundo factor hace {horas === 0 ? 'menos de 1 hora' : `${horas} h`}
        </p>
      </div>
    </header>
  );
}

export function Vacio_({ children }: { children: React.ReactNode }) {
  return (
    <Pantalla>
      <Tarjeta className="px-4 py-8 text-center">
        <p className="text-[13px] text-apagado">{children}</p>
      </Tarjeta>
    </Pantalla>
  );
}
