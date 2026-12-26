/*
  Los pocos íconos que la app dibuja de verdad.

  Casi todo lo demás son signos tipográficos —`✕` para cerrar, `›` para
  seguir, `+` para agregar— y así está bien: la app es una planilla de obra y
  esos signos se leen igual en cualquier dispositivo, sin bajar nada.

  Estos dos son la excepción porque son lo primero que se toca al abrir una
  obra y ocupan media pantalla. Con un `±` y un `▣` de relleno parecían dos
  botones a los que les faltaba el ícono; dibujados, la pantalla deja de
  parecer una maqueta.

  Son trazos sobre `currentColor`, así que heredan el color de quien los
  pone, y de 1,6 px para que se vean a 20 px sin engordar.
*/

const trazo = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

/** Entra y sale plata: dos flechas en sentidos opuestos. */
export function IconoMovimiento({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden className={className} {...trazo}>
      <path d="M7 17V5" />
      <path d="M4 8l3-3 3 3" />
      <path d="M17 7v12" />
      <path d="M20 16l-3 3-3-3" />
    </svg>
  );
}

/** Una factura fotografiada: la cámara. */
export function IconoFoto({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden className={className} {...trazo}>
      <path d="M3 8.5A1.5 1.5 0 0 1 4.5 7h2.2l1.1-1.8A1 1 0 0 1 8.7 4.7h6.6a1 1 0 0 1 .9.5L17.3 7h2.2A1.5 1.5 0 0 1 21 8.5v9A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5z" />
      <circle cx="12" cy="12.6" r="3.4" />
    </svg>
  );
}

/* Un micrófono. Para contar lo que pasó en la obra hablando. */
export function IconoMicrofono({ className }: { className?: string }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0" />
      <path d="M12 18v4" />
    </svg>
  );
}
