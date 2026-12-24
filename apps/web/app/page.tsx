import { Suspense } from 'react';
import Link from 'next/link';
import { SignInButton, SignUpButton } from '@clerk/nextjs';
import { BOTON, ROTULO } from '@/components/ui';
import { usuarioActual } from '@/lib/sesion';

/*
  La home pública.

  Está hecha con las piezas de la app de verdad —la tarjeta de obra, el libro
  de movimientos— armadas en HTML y no pegadas como capturas. Tres motivos:
  se leen nítidas en cualquier pantalla, se achican solas a 375 px, y cuando
  cambie la paleta cambian con ella en vez de quedar viejas sin que nadie se
  entere.

  Los números son los de los mockups, con una obra de Rosario. Son de mentira,
  pero están puestos como estarían de verdad: pesos en oro, dólares en verde,
  los dos del mismo tamaño y uno debajo del otro.
*/

export default function Home() {
  return (
    <>
      <Encabezado />
      <main>
        <Principio />
        <Desorden />
        <DosMonedas />
        <ComoSeCarga />
        <QuienVeQue />
        <Final />
      </main>
      <Pie />
    </>
  );
}

/* El ancho de todo: una columna, como la app. */
const COLUMNA = 'mx-auto w-full max-w-3xl px-4 sm:px-6';

function Encabezado() {
  return (
    <header className="sticky top-0 z-10 bg-tinta text-claro">
      <div className={`${COLUMNA} flex items-center justify-between gap-3 py-3`}>
        <span className="ancho-titulo text-[15px] font-bold">ARQuentina</span>
        {/*
          El botón depende de si hay sesión, que es dato del pedido. Va adentro
          de Suspense para que el resto de la página siga siendo estática y
          salga del borde sin esperar a nadie.
        */}
        <Suspense fallback={<span className="h-9 w-20" />}>
          <BotonDeEntrada />
        </Suspense>
      </div>
    </header>
  );
}

async function BotonDeEntrada() {
  const usuario = await usuarioActual();

  if (usuario) {
    return (
      <Link
        href="/obras"
        className="rounded-md bg-claro px-3 py-1.5 text-[13px] font-semibold text-tinta transition-colors hover:bg-white"
      >
        Mis obras
      </Link>
    );
  }

  return (
    <SignInButton forceRedirectUrl="/obras">
      <button className="rounded-md border border-apagado-claro px-3 py-1.5 text-[13px] font-semibold text-claro transition-colors hover:border-claro">
        Entrar
      </button>
    </SignInButton>
  );
}

function Principio() {
  return (
    <section className={`${COLUMNA} pb-10 pt-12 sm:pb-14 sm:pt-16`}>
      <p className={ROTULO}>Seguimiento de obra</p>

      <h1 className="ancho-titulo mt-2 max-w-xl text-[32px] font-semibold leading-[1.04] sm:text-[44px]">
        «¿En qué se fue la plata?»
        <br />
        Que se fije él mismo.
      </h1>

      <p className="mt-4 max-w-md text-[15px] leading-relaxed text-apagado">
        ARQuentina lleva la cuenta de una obra en pesos y en dólares, y le muestra lo mismo a todos:
        al arquitecto, a la constructora, al proveedor y al cliente. Desde el celular, parado en la
        obra.
      </p>

      <div className="mt-7 flex flex-col gap-2 sm:flex-row">
        {/* forceRedirectUrl y no la variable de entorno: adónde va alguien
            después de entrar es parte de la app, no de la configuración. */}
        <SignUpButton forceRedirectUrl="/obras">
          <button className={`${BOTON.grande} sm:w-auto sm:px-7`}>Crear mi primera obra</button>
        </SignUpButton>
        <SignInButton forceRedirectUrl="/obras">
          <button className={`${BOTON.secundario} min-h-11 w-full text-[15px] sm:w-auto sm:px-7`}>
            Ya tengo cuenta
          </button>
        </SignInButton>
      </div>

      <p className="mt-3 text-xs text-apagado">
        Dos obras gratis, para siempre. El primer mes, con todo.
      </p>

      <TarjetaDeObra />
    </section>
  );
}

/*
  La tarjeta de la lista de obras, igual que adentro: la raya de oro a la
  izquierda, las monedas apiladas, los montos con el eje ancho de la Archivo.
*/
function TarjetaDeObra() {
  return (
    <div className="mt-10 rounded-md border border-linea border-l-[3px] border-l-oro bg-papel px-4 py-3.5 shadow-[0_1px_2px_rgba(23,37,44,0.06)] sm:max-w-sm">
      <div className="flex items-start justify-between gap-2">
        <h2 className="ancho-titulo min-w-0 text-[17px] font-semibold">Casa Pérez</h2>
        <span className="shrink-0 rounded-xs border border-linea px-1.5 py-0.5 text-[10px] font-semibold text-apagado">
          Refacción
        </span>
      </div>
      <p className="mt-0.5 text-xs text-apagado">Güemes 1847 · Rosario</p>

      <dl className="mt-3">
        <div>
          <dt className={ROTULO}>ARS disponibles</dt>
          <dd className="ancho-cifra text-[21px] font-semibold tabular-nums text-oro">
            $18.654.600
          </dd>
        </div>
        <div className="mt-1.5 border-t border-linea-suave pt-1.5">
          <dt className={ROTULO}>USD disponibles</dt>
          <dd className="ancho-cifra text-[21px] font-semibold tabular-nums text-verde">
            US$10.000
          </dd>
        </div>
      </dl>

      <div className="mt-3 flex items-center justify-between gap-3 border-t border-linea-suave pt-2 text-xs">
        <span className="text-apagado">7 pendientes</span>
        <span className="shrink-0 font-semibold text-oro">Administrás</span>
      </div>
    </div>
  );
}

/* Una franja oscura, para que la página no sea una sola tira gris. */
function Franja({ children }: { children: React.ReactNode }) {
  return <section className="bg-tinta py-12 text-claro sm:py-16">{children}</section>;
}

function Titulo({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <>
      <p className="ancho-rotulo text-[10px] font-semibold uppercase tracking-wide text-oro">
        {rotulo}
      </p>
      <h2 className="ancho-titulo mt-2 max-w-lg text-[24px] font-semibold leading-tight sm:text-[30px]">
        {children}
      </h2>
    </>
  );
}

/*
  La parte que nadie más hace bien. En una obra argentina los dólares se
  gastan pasándolos a pesos, y si el sistema convierte solo, el número que
  queda no es el que figura en el resumen del banco.
*/
const DESORDEN = [
  ['El grupo de WhatsApp', 'La factura está arriba de 200 mensajes y abajo de tres audios.'],
  ['El Excel', 'Lo tiene uno solo, en su compu, y la última versión nunca es la que te mandaron.'],
  ['Los dólares', 'Se cambiaron a 1.180. ¿O a 1.210? El que hizo el cambio se acuerda hasta marzo.'],
];

function Desorden() {
  return (
    <section className={`${COLUMNA} py-12 sm:py-16`}>
      <Titulo rotulo="Antes">Hoy la obra está en tres lugares a la vez.</Titulo>

      <dl className="mt-7 space-y-3">
        {DESORDEN.map(([donde, que]) => (
          <div key={donde} className="border-l-2 border-linea pl-4">
            <dt className="ancho-titulo text-[15px] font-semibold">{donde}</dt>
            <dd className="mt-0.5 text-[13px] leading-relaxed text-apagado">{que}</dd>
          </div>
        ))}
      </dl>

      <p className="mt-7 max-w-md text-sm leading-relaxed">
        Después llega la pregunta del cliente y hay que reconstruir tres meses de memoria. No es que
        falte orden: falta un solo lugar donde la plata quede anotada cuando se gasta.
      </p>
    </section>
  );
}

function DosMonedas() {
  return (
    <Franja>
      <div className={COLUMNA}>
        <Titulo rotulo="Pesos y dólares">
          Un cambio son dos movimientos, con la cotización que usaste.
        </Titulo>

        <p className="mt-4 max-w-md text-sm leading-relaxed text-apagado-claro">
          Las dos patas se guardan completas. La cotización sugiere el monto de la otra, no lo
          calcula: si lo calculara, el redondeo haría que el libro no cierre contra el resumen del
          banco. Cada obra elige sus monedas y no hay un total mezclado.
        </p>

        <Libro />
      </div>
    </Franja>
  );
}

const MOVIMIENTOS = [
  { que: 'Aporte del cliente', quien: '12 nov', monto: 'US$10.000', color: 'text-verde' },
  { que: 'Cambio a pesos', quien: 'a $1.150', monto: '−US$2.000', color: 'text-apagado-claro' },
  { que: 'Cambio a pesos', quien: 'a $1.150', monto: '+$2.300.000', color: 'text-apagado-claro' },
  { que: 'Corralón Güemes', quien: 'Hormigón · 18 nov', monto: '−$850.000', color: 'text-claro' },
];

function Libro() {
  return (
    <div className="mt-8 overflow-hidden rounded-md border border-[#2b3b42] bg-[#1d2d34]">
      <table className="w-full text-left">
        <caption className="sr-only">Cuatro movimientos de una obra con dos monedas</caption>
        <tbody>
          {MOVIMIENTOS.map((m, i) => (
            <tr key={i} className={i > 0 ? 'border-t border-[#2b3b42]' : ''}>
              <th scope="row" className="px-3 py-2.5 text-[13px] font-semibold sm:px-4">
                {m.que}
                <span className="mt-0.5 block text-[11px] font-normal text-apagado-claro">
                  {m.quien}
                </span>
              </th>
              <td
                className={`ancho-cifra whitespace-nowrap px-3 py-2.5 text-right text-[15px] font-semibold tabular-nums sm:px-4 ${m.color}`}
              >
                {m.monto}
              </td>
            </tr>
          ))}
          <tr className="border-t-2 border-oro-vivo bg-[#17252c]">
            <th scope="row" className="px-3 py-3 text-[13px] font-semibold sm:px-4">
              Queda
            </th>
            <td className="px-3 py-3 text-right sm:px-4">
              {/* Apilados y no en fila: a 375 px dos cifras al lado se salen. */}
              <span className="ancho-cifra block text-[17px] font-semibold tabular-nums text-oro-vivo">
                $1.450.000
              </span>
              <span className="ancho-cifra mt-0.5 block text-[17px] font-semibold tabular-nums text-verde">
                US$8.000
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/* Son tres alternativas, no tres pasos: ninguna lleva a la siguiente. */
const FORMAS = [
  {
    como: 'Pegás la lista',
    texto:
      'Como te la pasaron: de un mail, de un mensaje, desordenada y sin rubros. La IA la ordena y vos confirmás antes de que entre.',
  },
  {
    como: 'Subís una planilla',
    texto:
      'Bajás la planilla base, la llenás o se la mandás al contratista para que la complete, y la subís. Esto no usa la IA, así que entra al instante.',
  },
  {
    como: 'Le sacás una foto a la factura',
    texto:
      'Sale un egreso con el total final que se pagó, no un renglón por ítem. Lo revisás y lo confirmás.',
  },
];

function ComoSeCarga() {
  return (
    <section className={`${COLUMNA} py-12 sm:py-16`}>
      <Titulo rotulo="Cargar sin tipear">Cuarenta materiales no se cargan de a uno.</Titulo>

      <p className="mt-4 max-w-md text-sm leading-relaxed text-apagado">
        Nada entra a la obra sin que alguien lo mire. Las tres formas terminan en la misma pantalla
        de confirmación, donde corregís rubros y sacás renglones.
      </p>

      <dl className="mt-8 space-y-2.5 sm:grid sm:grid-cols-3 sm:gap-2.5 sm:space-y-0">
        {FORMAS.map((f) => (
          <div key={f.como} className="rounded-md border border-linea bg-papel px-4 py-3.5">
            <dt className="ancho-titulo text-[15px] font-semibold">{f.como}</dt>
            <dd className="mt-1.5 text-[13px] leading-relaxed text-apagado">{f.texto}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function QuienVeQue() {
  return (
    <Franja>
      <div className={COLUMNA}>
        <Titulo rotulo="Quién ve qué">Todos ven todo. Escribe el administrador.</Titulo>

        <div className="mt-6 max-w-md space-y-4 text-sm leading-relaxed text-apagado-claro">
          <p>
            Un proveedor y un cliente ven la obra entera: los saldos, en qué se gastó, qué falta
            hacer y qué hay que comprar. Lo que cambia es quién puede tocarla, no quién puede
            mirarla. Dar una tarea por terminada también es del administrador.
          </p>
          <p>
            <strong className="font-semibold text-claro">
              El cliente entra por un link al mail
            </strong>
            , sin instalar nada y sin contraseña. Es la parte que más preguntan los arquitectos: no
            hay que explicarle a nadie cómo bajar una app.
          </p>
          <p>
            <strong className="font-semibold text-claro">Un movimiento no se borra: se anula</strong>
            , y queda a la vista quién lo anuló y por qué. El saldo vuelve en el momento. Un libro
            donde algo puede desaparecer sin rastro no sirve para discutir una cuenta.
          </p>
        </div>
      </div>
    </Franja>
  );
}

function Final() {
  return (
    <section className={`${COLUMNA} py-14 sm:py-20`}>
      <h2 className="ancho-titulo max-w-lg text-[26px] font-semibold leading-tight sm:text-[32px]">
        Dos obras, gratis.
      </h2>
      <p className="mt-3 max-w-md text-[15px] leading-relaxed text-apagado">
        El límite son dos obras activas donde sos vos el administrador. Entrar a una obra que
        administra otro no tiene límite ni cuesta nada. Al registrarte arrancás con un mes con
        todas las funciones.
      </p>
      <div className="mt-7 flex flex-col gap-2 sm:flex-row">
        {/* forceRedirectUrl y no la variable de entorno: adónde va alguien
            después de entrar es parte de la app, no de la configuración. */}
        <SignUpButton forceRedirectUrl="/obras">
          <button className={`${BOTON.grande} sm:w-auto sm:px-7`}>Crear mi primera obra</button>
        </SignUpButton>
        <SignInButton forceRedirectUrl="/obras">
          <button className={`${BOTON.secundario} min-h-11 w-full text-[15px] sm:w-auto sm:px-7`}>
            Ya tengo cuenta
          </button>
        </SignInButton>
      </div>
    </section>
  );
}

function Pie() {
  return (
    <footer className="border-t border-linea">
      <div
        className={`${COLUMNA} flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-6 text-xs text-apagado`}
      >
        <span>ARQuentina · Hecho en Rosario</span>
        <span>Los montos se muestran con el país de cada obra.</span>
      </div>
    </footer>
  );
}
