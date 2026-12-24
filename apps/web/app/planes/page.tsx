import type { Metadata } from 'next';
import { SignUpButton } from '@clerk/nextjs';
import { DIAS_DE_ESPERA, DIAS_DE_PRUEBA, limites } from '@arquentina/core';
import { COLUMNA, Encabezado, Pie } from '@/components/publico';
import { BOTON, ROTULO } from '@/components/ui';

export const metadata: Metadata = {
  title: 'Planes · ARQuentina',
  description:
    'Dos obras gratis para siempre. Entrar a la obra de otro nunca cuesta nada y no hay publicidad.',
};

/*
  Los planes.

  Los números NO están escritos a mano acá: salen de `limites()`, que es la
  misma función con la que la app rechaza una obra de más. Una página de
  precios que repite los números a mano se desincroniza el día que alguien
  ajusta un límite, y entonces promete algo que el servidor no cumple.

  Y falta el precio a propósito. Se define al final, cuando esté todo probado,
  y hasta entonces un número puesto para llenar el espacio es una promesa que
  nadie decidió.
*/
const GRATIS = limites('gratis');
const PAGO = limites('pago');

const sinLimite = 'sin límite';
const cuantos = (n: number | null) => (n === null ? sinLimite : String(n));

/** Cada fila es una cosa, y abajo qué le toca a cada plan. */
const FILAS: { que: string; gratis: string; pago: string }[] = [
  {
    que: 'Obras donde sos el administrador',
    gratis: `${cuantos(GRATIS.maxObrasAdministradas)} a la vez`,
    pago: sinLimite,
  },
  { que: 'Obras donde te invitaron', gratis: sinLimite, pago: sinLimite },
  {
    que: 'Gente invitada por obra',
    gratis: cuantos(GRATIS.maxMiembrosPorObra),
    pago: sinLimite,
  },
  {
    que: 'Administradores por obra',
    gratis: cuantos(GRATIS.maxAdminsPorObra),
    pago: sinLimite,
  },
  { que: 'Movimientos, tareas y materiales', gratis: sinLimite, pago: sinLimite },
  {
    que: 'Listas que subís para que las lea la IA',
    gratis: `${cuantos(GRATIS.importacionesPorMes)} por mes`,
    pago: `${cuantos(PAGO.importacionesPorMes)} por mes`,
  },
  {
    que: 'Dictar un audio y que lo cargue solo',
    gratis: GRATIS.audio ? 'sí' : 'no',
    pago: PAGO.audio ? 'sí' : 'no',
  },
  {
    que: 'Bot de WhatsApp',
    gratis: GRATIS.botCompleto ? 'completo' : 'consultas',
    pago: 'completo',
  },
  { que: 'Cargar un movimiento sin señal', gratis: 'sí', pago: 'sí' },
  { que: 'Publicidad', gratis: 'no', pago: 'no' },
];

export default function Planes() {
  return (
    <>
      <Encabezado />
      <main>
        <section className={`${COLUMNA} pt-10 pb-8 sm:pt-16`}>
          <p className={ROTULO}>Planes</p>
          <h1 className="ancho-titulo mt-2 max-w-xl text-[32px] font-semibold leading-[1.04] sm:text-[42px]">
            Dos obras gratis,
            <br />
            para siempre.
          </h1>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-apagado">
            El límite son dos obras activas donde el administrador sos vos. Entrar a una obra que
            administra otro no tiene límite y no cuesta nada: podés estar en veinte.
          </p>

          <div className="mt-7">
            <SignUpButton forceRedirectUrl="/obras">
              <button className={`${BOTON.grande} sm:w-auto sm:px-7`}>Crear mi primera obra</button>
            </SignUpButton>
          </div>
          <p className="mt-3 text-xs text-apagado">
            El primer mes tenés todas las funciones. No hace falta poner una tarjeta.
          </p>
        </section>

        <Cuadro />
        <Prueba />
        <SiDejasDePagar />
        <ComoSePaga />
      </main>
      <Pie />
    </>
  );
}

/*
  Qué le toca a cada uno.

  En el celular no es una tabla: son filas apiladas con las dos columnas
  adentro. Una tabla de tres columnas a 375 px obliga a scrollear para los
  costados, y lo primero que se pierde de vista es justamente de qué fila se
  está hablando.
*/
function Cuadro() {
  return (
    <section className={`${COLUMNA} pb-4`}>
      <div className="overflow-hidden rounded-md border border-linea">
        <div className="grid grid-cols-[1fr_auto_auto] gap-x-3 border-b border-linea bg-papel-oro px-3 py-2 sm:gap-x-6 sm:px-4">
          <span className={ROTULO}>&nbsp;</span>
          <span className={`${ROTULO} w-20 text-right sm:w-28`}>Gratis</span>
          <span className={`${ROTULO} w-20 text-right sm:w-28`}>Pago</span>
        </div>

        {FILAS.map((f, i) => (
          <div
            key={f.que}
            className={`grid grid-cols-[1fr_auto_auto] items-baseline gap-x-3 px-3 py-2.5 text-[13px] sm:gap-x-6 sm:px-4 ${
              i % 2 === 1 ? 'bg-papel' : ''
            }`}
          >
            <span className="font-semibold leading-snug">{f.que}</span>
            <span className="w-20 text-right leading-snug text-apagado sm:w-28">{f.gratis}</span>
            <span className="w-20 text-right leading-snug text-tinta sm:w-28">{f.pago}</span>
          </div>
        ))}
      </div>

      {/* Lo que no entra en una columna de 80 px va debajo del cuadro. A 375 px
          una celda de seis palabras se parte en seis renglones de una. */}
      <p className="mt-3 text-xs leading-relaxed text-apagado">
        En gratis el bot de WhatsApp contesta cuánto queda y qué falta hacer. En pago además carga
        movimientos y cierra tareas desde el chat.
      </p>
      <p className="mt-2 text-xs leading-relaxed text-apagado">
        El precio del plan pago todavía no está publicado. Se define cuando la app esté terminada y
        probada, y hasta entonces no hay nada que cobrar.
      </p>
    </section>
  );
}

function Prueba() {
  return (
    <section className={`${COLUMNA} py-10`}>
      <h2 className="ancho-titulo text-[22px] font-semibold leading-tight sm:text-[26px]">
        El primer mes va completo
      </h2>
      <p className="mt-3 max-w-md text-[15px] leading-relaxed text-apagado">
        Cualquier cuenta nueva arranca con {DIAS_DE_PRUEBA} días de plan pago, sin poner una
        tarjeta. Cuando se terminan, la cuenta queda en gratis: no se corta nada de golpe ni se
        cobra sin que lo hayas elegido.
      </p>
    </section>
  );
}

/*
  Lo que pasa cuando alguien deja de pagar, dicho antes de que pase.

  Es la pregunta que frena a cualquiera que lleve plata en una app, y la
  respuesta es buena: no se borra nada. Esconderla hasta la letra chica solo
  hace que se la imaginen peor de lo que es.
*/
function SiDejasDePagar() {
  const dos = limites('gratis').maxObrasAdministradas ?? 2;

  return (
    <section className={`${COLUMNA} py-10`}>
      <h2 className="ancho-titulo text-[22px] font-semibold leading-tight sm:text-[26px]">
        Si dejás de pagar no se borra nada
      </h2>
      <div className="mt-4 space-y-3 text-[15px] leading-relaxed text-apagado">
        <p>
          Quedan administrables las {dos} obras más viejas. Las demás se congelan: se siguen viendo
          enteras —presupuesto, movimientos, tareas, materiales— pero no se escribe nada en ellas.
        </p>
        <p>
          El dueño de la obra la sigue viendo igual. Que el estudio deje de pagarnos no es motivo
          para esconderle los números a su cliente.
        </p>
        <p>
          Volver a pagar descongela todo de una vez. Nada se reactiva solo: traer una obra de vuelta
          lo elegís vos, y ese lugar queda tomado {DIAS_DE_ESPERA} días para que no se puedan rotar
          diez obras por dos lugares.
        </p>
      </div>
    </section>
  );
}

function ComoSePaga() {
  return (
    <section className={`${COLUMNA} py-10 pb-16`}>
      <h2 className="ancho-titulo text-[22px] font-semibold leading-tight sm:text-[26px]">
        Se paga por la web
      </h2>
      <p className="mt-3 max-w-md text-[15px] leading-relaxed text-apagado">
        Con Mercado Pago, desde acá. Adentro de la app no hay botón de comprar: cuando chocás con un
        límite, la app te lo dice y el link te llega por mail.
      </p>

      <div className="mt-7">
        <SignUpButton forceRedirectUrl="/obras">
          <button className={`${BOTON.grande} sm:w-auto sm:px-7`}>Crear mi primera obra</button>
        </SignUpButton>
      </div>
    </section>
  );
}
