import { Suspense } from 'react';
import { ultimasAcciones } from '@arquentina/db';
import { Pantalla, Tarjeta } from '@/components/ui';
import { Encabezado, exigirSoporte } from '../puerta';

export default function Pagina() {
  return (
    <Suspense fallback={null}>
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const quien = await exigirSoporte();
  const acciones = await ultimasAcciones();

  return (
    <>
      <Encabezado quien={quien} aca="/soporte/registro" />
      <Pantalla>
        <p className="text-[11px] leading-relaxed text-apagado">
          Todo lo que soporte hizo, con quién y por qué. No se edita ni se borra desde acá.
        </p>

        {acciones.length === 0 ? (
          <p className="mt-3 text-[13px] text-apagado">Todavía no hay nada registrado.</p>
        ) : (
          <ul className="mt-3 space-y-1.5">
            {acciones.map((a) => (
              <li key={a.id}>
                <Tarjeta className="px-3 py-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs">
                    <span className="font-semibold">{NOMBRES[a.accion] ?? a.accion}</span>
                    <span className="text-apagado">
                      {new Date(a.creadaEn).toLocaleString('es-AR', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-apagado">{a.actorEmail}</p>
                  <p className="mt-1 border-l-2 border-linea pl-2 text-[13px] leading-snug">
                    {a.motivo}
                  </p>
                </Tarjeta>
              </li>
            ))}
          </ul>
        )}
      </Pantalla>
    </>
  );
}

const NOMBRES: Record<string, string> = {
  abrir_obra: 'Abrió una obra',
  cambiar_plan: 'Cambió un plan',
};
