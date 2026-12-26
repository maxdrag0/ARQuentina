'use client';

import { UserButton } from '@clerk/nextjs';

/*
  El menú de la foto, arriba a la derecha.

  Vive en su propio archivo con 'use client' porque `UserButton` con hijos
  solo funciona en un componente de cliente: puesto en una página de
  servidor, Clerk los descarta y avisa por consola. Eso pasó: el renglón
  "Mi teléfono" no aparecía nunca, y la queja fue justamente que en el perfil
  no había dónde cargar el teléfono.

  Clerk maneja el nombre y el mail. El teléfono es nuestro porque lo
  verificamos por WhatsApp, así que es un renglón más del mismo menú, que es
  donde alguien lo va a buscar.
*/
export function MenuDeCuenta() {
  return (
    <UserButton>
      <UserButton.MenuItems>
        <UserButton.Link
          label="Mi teléfono"
          labelIcon={<span aria-hidden>☎</span>}
          href="/cuenta"
        />
      </UserButton.MenuItems>
    </UserButton>
  );
}
