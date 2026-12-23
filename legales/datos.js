/*
  Los datos de la sociedad y de los prestadores, en un solo lugar.

  NO se escriben adentro de los textos. En los .md aparecen como marcadores
  entre corchetes y se reemplazan al renderizar. Así se completan una vez y
  valen para los cuatro documentos, y el día que cambie el domicilio no hay que
  buscarlo en 678 líneas de markdown.

  Mismo patrón que en sumerios-web/src/features/legales/datos.js.
*/

export const DATOS = {
  // ---- Faltan: los completa Max con su contador y su equipo de legales ----
  'RAZON SOCIAL': '', // ← FALTA
  CUIT: '', // ← FALTA
  DOMICILIO: '', // ← FALTA
  JURISDICCION: '', // ← FALTA  (ej.: "la ciudad de Rosario, provincia de Santa Fe")
  'MAIL DE CONTACTO': '', // ← FALTA
  'FECHA DE PUBLICACION': '', // ← se completa el día que se publican
  'DONDE ESTEN PUBLICADOS': '', // ← FALTA  (la URL de la página de planes)

  /*
    Plazos de conservación. Propuestos, a confirmar con el equipo de legales.
    El razonamiento de cada uno está en legales/LEEME.md.
  */
  'PLAZO OBRA': 'doce (12) meses',
  'PLAZO MENSAJES': 'seis (6) meses',
  'PLAZO AUDITORIA': 'veinticuatro (24) meses',

  // ---- Prestadores: ya decididos, ver docs/PLAN.md ----
  'PROVEEDOR BASE': 'Neon, Inc.',
  'PAIS BASE': 'Estados Unidos',
  'PROVEEDOR APP': 'Vercel Inc.',
  'PAIS APP': 'Estados Unidos',
  'PROVEEDOR CUENTAS': 'Clerk, Inc.',
  'PAIS CUENTAS': 'Estados Unidos',
  'PROVEEDOR ARCHIVOS': 'Cloudflare, Inc.',
  'PAIS ARCHIVOS': 'Estados Unidos',
  'PROVEEDOR IA': 'Anthropic PBC',
  'PAIS IA': 'Estados Unidos',
  'PROVEEDOR VOZ': 'Groq, Inc.',
  'PAIS VOZ': 'Estados Unidos',
  'PROVEEDOR PAGOS': 'Mercado Pago',
};

/*
  El interruptor. En false, las páginas de legales no se enlazan desde ningún
  lado y el alta no pide aceptación. Se prende recién cuando los textos están
  revisados Y los datos de arriba completos.
*/
export const LEGALES_PUBLICADOS = false;

/** Los que faltan. Sirve para no publicar con un [MARCADOR] a la vista. */
export const faltantes = () =>
  Object.entries(DATOS)
    .filter(([, v]) => v === '')
    .map(([k]) => k);
