/*
  Quién está mirando la pantalla.

  Clerk dice quién se autenticó; esto devuelve nuestra fila de usuario, que es
  la que tiene el teléfono, el plan y todo lo que la obra necesita.
*/

import { auth, currentUser } from '@clerk/nextjs/server';
import { sincronizarUsuario, type Usuario } from '@arquentina/db';

export async function usuarioActual(): Promise<Usuario | null> {
  const { userId } = await auth();
  if (!userId) return null;

  const deClerk = await currentUser();
  if (!deClerk) return null;

  const email = deClerk.primaryEmailAddress?.emailAddress;
  if (!email) return null;

  /*
    El nombre y el apellido son obligatorios en Clerk, pero una cuenta vieja o
    creada por la API puede no tenerlos. Si falta, antes que romper la pantalla
    se usa el email: se arregla solo cuando la persona complete su perfil.
  */
  const nombre = [deClerk.firstName, deClerk.lastName]
    .filter(Boolean)
    .join(' ')
    .trim();

  return sincronizarUsuario({
    clerkId: userId,
    nombre: nombre || email.split('@')[0] || 'Sin nombre',
    email,
  });
}
