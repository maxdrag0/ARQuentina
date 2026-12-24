import { Suspense } from 'react';
import { metricas } from '@arquentina/db';
import { Pantalla, ROTULO, Tarjeta } from '@/components/ui';
import { Encabezado, exigirSoporte } from './puerta';

export default function Pagina() {
  return (
    <Suspense fallback={null}>
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const quien = await exigirSoporte();
  const m = await metricas();

  return (
    <>
      <Encabezado quien={quien} aca="/soporte" />
      <Pantalla>
        <Grupo titulo="Cuentas">
          <Dato rotulo="Registradas" valor={m.usuarios} />
          <Dato rotulo="Nuevas en 30 días" valor={m.usuariosNuevosEn30Dias} />
          {/*
            Las que pagan de verdad: sin la cortesía y sin el mes de regalo.
            Si contaran, el número de conversión mentiría, y ese número es
            justo el que hace falta para poner el precio.
          */}
          <Dato rotulo="Pagan de verdad" valor={m.cuentasQuePagan} destacado />
          <Dato rotulo="De cortesía" valor={m.cuentasDeCortesia} />
        </Grupo>

        <Grupo titulo="Obras">
          <Dato rotulo="Activas" valor={m.obrasActivas} />
          <Dato rotulo="Archivadas" valor={m.obrasArchivadas} />
        </Grupo>

        <Grupo titulo="Para mirar">
          <Dato rotulo="Teléfonos sin verificar" valor={m.telefonosSinVerificar} />
        </Grupo>

        <p className="mt-6 text-[11px] leading-relaxed text-apagado">
          Este panel no muestra los montos de ninguna obra. Para abrir una hay que escribir el
          motivo, queda registrado y se le avisa a quien la administra.
        </p>
      </Pantalla>
    </>
  );
}

function Grupo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="mt-4 first:mt-0">
      <h2 className={ROTULO}>{titulo}</h2>
      <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">{children}</div>
    </section>
  );
}

function Dato({ rotulo, valor, destacado }: { rotulo: string; valor: number; destacado?: boolean }) {
  return (
    <Tarjeta className="px-3 py-2.5">
      <p className={ROTULO}>{rotulo}</p>
      <p
        className={`ancho-cifra mt-0.5 text-[24px] font-semibold tabular-nums ${
          destacado ? 'text-verde' : 'text-tinta'
        }`}
      >
        {valor}
      </p>
    </Tarjeta>
  );
}
