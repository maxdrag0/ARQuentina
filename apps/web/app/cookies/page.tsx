import type { Metadata } from 'next';
import { Pie, Encabezado, COLUMNA } from '@/components/publico';

export const metadata: Metadata = {
  title: 'Cookies · ARQuentina',
  description: 'Qué cookies usa ARQuentina y para qué.',
};

export default function CookiesPagina() {
  return (
    <>
      <Encabezado />

      <main className="flex-1">
        <section className={`${COLUMNA} py-12 sm:py-16`}>
          <h1 className="ancho-titulo text-[30px] font-semibold leading-tight sm:text-[38px]">
            Cookies
          </h1>

          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-apagado">
            Dos, y ninguna sirve para seguirte. No hay publicidad ni analítica.
          </p>

          <div className="mt-10 max-w-md space-y-8">
            <div>
              <h2 className="ancho-titulo text-[18px] font-semibold">La sesión</h2>
              <p className="mt-2 text-[14px] leading-relaxed text-apagado">
                Es la que te mantiene adentro entre una pantalla y la siguiente. Sin ella habría que
                escribir el mail en cada página, así que no se puede desactivar: rechazarla es
                cerrar sesión. La pone Clerk, que es con quien entrás.
              </p>
            </div>

            <div>
              <h2 className="ancho-titulo text-[18px] font-semibold">Tus preferencias</h2>
              <p className="mt-2 text-[14px] leading-relaxed text-apagado">
                Guarda cómo dejaste cada pantalla: el filtro de tareas, el de materiales y si
                estabas mirando los movimientos anulados. Al volver, la obra aparece como la
                dejaste.
              </p>
              <p className="mt-3 text-[14px] leading-relaxed text-apagado">
                Esta la elegís vos. Sin ella la app funciona igual; lo único que pasa es que cada
                pantalla arranca como la primera vez. Dura un año y se cambia cuando quieras desde
                Mi cuenta. Si decís que no, borramos la que hubiera.
              </p>
            </div>
          </div>

          <p className="mt-10 max-w-md border-t border-linea pt-5 text-[13px] leading-relaxed text-apagado">
            Si alguna vez agregamos una cookie que haga otra cosa, te lo vamos a volver a
            preguntar.
          </p>
        </section>
      </main>

      <Pie />
    </>
  );
}
