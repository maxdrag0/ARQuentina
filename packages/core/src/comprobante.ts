/*
  Leer un comprobante de una foto.

  Un comprobante NO es una lista. Es una cosa sola con un total, y por eso no
  entra en la forma de `importar.ts`, que parte texto en items.

  Decisión de Max, y es la que hace que esto sea seguro: **un egreso por
  comprobante, con el total final que se pagó**, y los renglones guardados al
  lado como detalle.

  La otra forma —un egreso por renglón— traía un error atado. En una factura A
  los renglones van en neto y el total lleva IVA: la suma de los renglones es
  21% menor que lo que salió del bolsillo. Cargando renglones, el libro quedaba
  corto en cada compra, para siempre, y nadie se enteraba hasta no poder cerrar
  contra el banco.

  Tomando el total no hay nada que prorratear ni centavos que repartir. El
  número que se pagó es el número que se guarda.
*/

import { aCentavos, monedasDeLaObra, type Centavos, type MonedasDeObra } from './monedas';
import { asignarRubros } from './rubros';
import type { Rubro } from './obra';
import type { Aviso } from './importar';

/** Un renglón del comprobante. Se guarda como detalle, no se convierte en nada. */
export interface RenglonLeido {
  descripcion: string;
  /** Lo que dice el renglón, como número. null si no se pudo leer. */
  importe: number | null;
}

/** Lo que la IA dice haber visto en la foto. Nada de esto se da por cierto. */
export interface ComprobanteLeido {
  /** Dónde se compró, o qué se compró. «Ferretería San Martín». */
  comercio: string | null;
  /** El TOTAL FINAL pagado, con IVA incluido. Es el único número que importa. */
  total: number | null;
  /** El código de moneda, si se pudo saber. */
  moneda: string | null;
  /** En ISO, como la base la quiere. */
  fecha: string | null;
  /** El número de factura o ticket, si está. */
  numero: string | null;
  rubro: string | null;
  renglones: RenglonLeido[];
}

export interface EgresoPropuesto {
  concepto: string;
  /** En centavos enteros, como toda la plata del código. null si no se leyó. */
  total: Centavos | null;
  moneda: string;
  fecha: string;
  numero: string | null;
  rubro: Rubro | null;
  candidatos: Rubro[];
  dudoso: boolean;
  renglones: RenglonLeido[];
  avisos: Aviso[];
  /** Si falta algo sin lo cual no se puede guardar, esto es false. */
  listoParaGuardar: boolean;
}

/*
  Lo que se le pide a la IA. Pide el total aparte de los renglones justamente
  porque son cosas distintas: los renglones son el detalle y el total es la
  plata.
*/
export const esquemaDeComprobante = () =>
  ({
    type: 'object',
    additionalProperties: false,
    required: ['comercio', 'total', 'moneda', 'fecha', 'numero', 'rubro', 'renglones'],
    properties: {
      comercio: {
        type: ['string', 'null'],
        description: 'El nombre del comercio. null si no se lee.',
      },
      total: {
        type: ['number', 'null'],
        description:
          'El TOTAL FINAL pagado, con IVA incluido. NO la suma de los renglones, NO el neto. null si no se lee con seguridad.',
      },
      moneda: {
        type: ['string', 'null'],
        description: 'Código ISO: ARS, USD, EUR. null si el comprobante no lo dice.',
      },
      fecha: {
        type: ['string', 'null'],
        description: 'La fecha del comprobante en formato AAAA-MM-DD. null si no se lee.',
      },
      numero: {
        type: ['string', 'null'],
        description: 'El número de factura o ticket, tal como figura. null si no está.',
      },
      rubro: {
        type: ['string', 'null'],
        description: 'El rubro de obra al que corresponde la compra, o null.',
      },
      renglones: {
        type: 'array',
        description: 'Los renglones del comprobante, como detalle. Puede ir vacío.',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['descripcion', 'importe'],
          properties: {
            descripcion: { type: 'string', description: 'Qué dice el renglón.' },
            importe: {
              type: ['number', 'null'],
              description: 'El importe del renglón. null si no se lee.',
            },
          },
        },
      },
    },
  }) as const;

export function instruccionesDeComprobante(
  rubros: readonly Rubro[],
  monedas: MonedasDeObra,
): string {
  const lista = rubros.map((r) => `- ${r.nombre}`).join('\n');
  const suyas = monedasDeLaObra(monedas).join(' o ');

  return `Sos parte de una app para seguir obras de construcción en Argentina. Te llega la foto de un comprobante de compra —una factura, un ticket, un remito— sacada con un celular, a veces torcida, arrugada o con poca luz.

Tu trabajo es leer lo que dice. **No interpretar, no completar, no calcular.**

## El total es lo único que no se puede equivocar

Devolvé el **TOTAL FINAL PAGADO**, el número que la persona entregó.

- En una **factura A** los renglones van sin IVA y abajo dice «IVA 21%» y «TOTAL». El que va es el TOTAL, no la suma de los renglones, no el neto, no el subtotal.
- En un **ticket o factura B** el total ya incluye todo.
- Si el comprobante tiene varios números grandes, el total es el último, el de abajo, el que está junto a la palabra TOTAL.
- **Si no lo podés leer con seguridad, poné null.** Una persona lo escribe a mano en diez segundos. Un número inventado se convierte en un presupuesto que no cierra y nadie sabe por qué.
- **Nunca lo calcules sumando renglones.** Si el total no está, es null.

## El concepto

Una línea que diga qué fue la compra, en castellano, empezando en mayúscula.

- Si se lee el comercio: «Compra en Ferretería San Martín».
- Si no, pero se entiende qué se compró: «Compra de materiales de plomería».
- Si no se entiende nada: «Compra» y nada más.

No pongas el detalle acá. Para eso están los renglones.

## La fecha

En formato AAAA-MM-DD. En Argentina se escribe día/mes/año: «04/03/2026» es el 4 de marzo, no el 3 de abril. Si no se lee, null.

## La moneda

Esta obra lleva ${suyas}. Si el comprobante no dice nada, lo normal es que sea la de la obra: devolvé null y la app resuelve. Si dice explícitamente otra (US$, USD, dólares), devolvela.

## Los renglones

Copiá lo que dice cada uno, con su importe tal como figura. Es detalle para que la persona pueda revisar: **no se usa para calcular nada.** Si no se leen, devolvé la lista vacía.

## El rubro

Proponé uno de esta lista:

${lista}

Si no alcanza para saberlo, null. Es mejor que adivinar.

## Si la foto no es un comprobante

Si es una pared, un plano, una captura de pantalla o cualquier cosa que no sea un comprobante de compra, devolvé todo en null y los renglones vacíos. No inventes una compra para llenar la respuesta.`;
}

/*
  Pasa lo que la IA dijo haber visto a lo que va a ver la persona, con los
  avisos de qué hay que mirar antes de confirmar.

  No escribe nada. Nada entra a la obra sin que alguien diga que sí.

  `hoy` es opcional y sin valor por defecto: una función pura no lee el reloj
  en silencio. Sin él no se revisa que la fecha sea razonable, con él sí.
*/
export function revisarComprobante(
  leido: ComprobanteLeido,
  monedas: MonedasDeObra,
  rubros: readonly Rubro[],
  hoy?: Date,
): EgresoPropuesto {
  const avisos: Aviso[] = [];

  const concepto = (leido.comercio?.trim() || '').length > 0
    ? `Compra en ${leido.comercio!.trim()}`
    : 'Compra';

  // ── La moneda
  const permitidas = monedasDeLaObra(monedas);
  let moneda = leido.moneda?.trim().toUpperCase() || monedas.principal;
  if (!permitidas.includes(moneda)) {
    avisos.push({
      motivo: 'moneda_ajena',
      mensaje: `El comprobante parece estar en ${moneda} y esta obra lleva ${permitidas.join(' y ')}. Revisá el monto.`,
    });
    moneda = monedas.principal;
  }

  // ── El total
  let total: Centavos | null = null;
  if (leido.total === null || leido.total === undefined || !Number.isFinite(leido.total)) {
    avisos.push({
      motivo: 'sin_total',
      mensaje: 'No pudimos leer el total. Escribilo vos mirando el comprobante.',
    });
  } else if (leido.total <= 0) {
    avisos.push({
      motivo: 'total_invalido',
      mensaje: 'El total que leímos no es un monto válido. Escribilo vos.',
    });
  } else {
    total = aCentavos(leido.total, moneda);
  }

  /*
    Los renglones casi nunca suman el total, y eso es NORMAL: en una factura A
    van en neto y el total lleva IVA. Decirlo evita que la persona se quede
    mirando la diferencia sin entender, y evita que corrija el total "para que
    cierre", que sería meter el error a mano.
  */
  const sumaRenglones = leido.renglones
    .map((r) => r.importe)
    .filter((x): x is number => typeof x === 'number' && Number.isFinite(x))
    .reduce((a, b) => a + b, 0);

  if (total !== null && sumaRenglones > 0) {
    const suma = aCentavos(sumaRenglones, moneda);
    const diferencia = total - suma;
    if (diferencia > 0 && suma > 0) {
      const porcentaje = (diferencia / suma) * 100;
      avisos.push({
        motivo: 'renglones_no_suman',
        mensaje:
          porcentaje > 18 && porcentaje < 24
            ? 'Los renglones suman menos que el total: la diferencia es el IVA. Se carga el total, que es lo que pagaste.'
            : 'Los renglones no suman el total. Se carga el total, que es lo que pagaste.',
      });
    }
  }

  // ── La fecha
  let fecha = leido.fecha?.trim() ?? '';
  if (!esFechaDeVerdad(fecha)) {
    avisos.push({ motivo: 'sin_fecha', mensaje: 'No pudimos leer la fecha. Elegila vos.' });
    fecha = '';
  } else if (hoy) {
    /*
      Una fecha futura es un error de lectura, no una compra adelantada. Entre
      2026 y 2028 hay un trazo de diferencia en una foto movida, y un gasto con
      fecha de dentro de dos años se pierde al final de la lista para siempre.
    */
    const [a, m, d] = fecha.split('-').map(Number);
    const leida = new Date(a!, m! - 1, d!);
    const manana = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 1);
    if (leida >= manana) {
      avisos.push({
        motivo: 'fecha_futura',
        mensaje: `Leímos una fecha que todavía no llegó. Revisala.`,
      });
    }
  }

  // ── El rubro, con el mismo criterio que las listas
  const [conRubro] = asignarRubros(
    [{ descripcion: concepto, rubroSugerido: leido.rubro ?? null }],
    rubros,
  );

  if (conRubro!.dudoso) {
    avisos.push({
      motivo: 'rubro_dudoso',
      mensaje: `Puede ser ${conRubro!.candidatos.map((c) => c.nombre).join(' o ')}. Elegí cuál.`,
    });
  } else if (!conRubro!.rubro) {
    avisos.push({ motivo: 'sin_rubro', mensaje: 'No pudimos darle rubro. Elegí uno.' });
  }

  return {
    concepto,
    total,
    moneda,
    fecha,
    numero: leido.numero?.trim() || null,
    rubro: conRubro!.rubro,
    candidatos: conRubro!.candidatos,
    dudoso: conRubro!.dudoso,
    renglones: leido.renglones.filter((r) => (r.descripcion?.trim() ?? '').length > 0),
    avisos,
    // Sin total y sin fecha no hay egreso. El rubro puede faltar.
    listoParaGuardar: total !== null && fecha !== '',
  };
}

/*
  Que tenga forma de fecha no la hace una fecha.

  "2026-13-45" pasa cualquier chequeo de forma —son cuatro dígitos, dos y dos—
  y `new Date(2026, 12, 45)` no se queja: rueda al 14 de enero de 2027. Una
  foto movida donde el 1 se lee como 7 produce exactamente eso.

  Se construye la fecha y se verifica que las partes hayan sobrevivido. Si
  rodaron, el mes o el día no existían.
*/
function esFechaDeVerdad(texto: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;

  const [anio, mes, dia] = texto.split('-').map(Number);
  const d = new Date(anio!, mes! - 1, dia!);
  return (
    d.getFullYear() === anio && d.getMonth() === mes! - 1 && d.getDate() === dia
  );
}
