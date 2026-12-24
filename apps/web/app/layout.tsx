import { ClerkProvider } from '@clerk/nextjs';
import { esES } from '@clerk/localizations';
import type { Metadata } from 'next';
import { Archivo } from 'next/font/google';
import './globals.css';

/*
  Archivo es la tipografía de los mockups. Se trae con el eje de ancho (`wdth`)
  además del de peso: los diseños lo usan para ensanchar títulos y montos, y sin
  ese eje la variación no se puede pedir desde el CSS.
*/
const archivo = Archivo({
  subsets: ['latin'],
  axes: ['wdth'],
  variable: '--font-archivo',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'ARQuentina',
  description: 'Seguimiento de obra, claro para todos los que trabajan en ella.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="es-AR" className={`${archivo.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col font-sans">
        {/* Clerk en castellano: las pantallas de entrar y registrarse son las
            primeras que ve alguien, y llegaban en inglés. */}
        <ClerkProvider localization={esES}>{children}</ClerkProvider>
      </body>
    </html>
  );
}
