# Publicar ARQuentina

Dos etapas. La primera deja la app andando hoy en una URL de Vercel, sin
tocar nada en Porkbun. La segunda le pone el dominio.

Están separadas a propósito: crear la instancia de producción de Clerk **no
se puede deshacer**, y recién ahí aparecen los DNS del login. Conviene llegar
a ese paso con la app ya probada.

---

## Etapa 1 — Andando en una URL de Vercel

### Paso 1 · El repositorio (lo hacés vos)

En [github.com/new](https://github.com/new):

| Campo | Qué poner |
|---|---|
| Repository name | `ARQuentina` |
| Visibilidad | **Private** |
| Add a README file | **destildado** |
| Add .gitignore | **None** |
| Choose a license | **None** |

Los tres últimos importan: si GitHub crea archivos, el repositorio arranca con
un historial propio y subir el nuestro pide resolver un conflicto antes de
empezar. Tiene que quedar vacío.

Después copiá la URL que te muestra, la que termina en `.git`, y pasámela.

### Paso 2 · Subir el código (lo hago yo)

Agrego el remoto y subo. Antes reviso el contenido de lo que va, no solo los
nombres de archivo, buscando cadenas de conexión y claves. Los `.env.local`
nunca estuvieron en el repositorio y el `.gitignore` los cubre.

### Paso 3 · El proyecto en Vercel (lo hacés vos)

En [vercel.com/new](https://vercel.com/new), importá el repositorio. Vercel
pide acceso a tu GitHub la primera vez; alcanza con dárselo a este
repositorio y no a todos.

Hay **un solo campo que no podés dejar como viene**:

> **Root Directory** → `apps/web`

Sin eso Vercel busca una app de Next.js en la raíz, encuentra el monorepo y
falla. El resto lo detecta solo: Next.js, `npm install` en la raíz por los
workspaces, y `next build` adentro de `apps/web`.

### Paso 4 · Las variables de entorno (lo hacés vos, en la misma pantalla)

Pegalas en **Environment Variables**, antes de darle Deploy.

| Nombre | De dónde sale | Si falta |
|---|---|---|
| `DATABASE_URL` | Neon → tu proyecto → Connect. La cadena *pooled* | No arranca |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk → API Keys. Empieza con `pk_test_` | No arranca |
| `CLERK_SECRET_KEY` | Clerk → API Keys. Empieza con `sk_test_` | No arranca |
| `GEMINI_API_KEY` | Google Cloud, con facturación activa | Anda todo menos pegar listas y leer facturas |

Son las mismas cuatro que ya tenés en los `.env.local` de esta máquina. Copialas
de ahí a Vercel directamente; **no me las pegues en el chat**.

`GEMINI_API_KEY` puede quedar vacía por ahora. La planilla de Excel no usa la
IA, así que cargar tareas y materiales en lote funciona igual.

### Paso 5 · Deploy

Tarda unos minutos. Al terminar te da una URL del estilo
`arquentina.vercel.app`. Ahí ya podés entrar, registrarte y crear una obra.

Clerk sigue en modo desarrollo y funciona bien en esa URL. Lo vas a notar en
dos cosas: la pantalla de login dice «Development mode», y el límite es de 100
usuarios. Para probar sobra.

---

## Etapa 2 — El dominio arquentina.com

Esta etapa son dos configuraciones distintas en Porkbun, por dos motivos
distintos. Conviene no mezclarlas.

### A · Que arquentina.com muestre la app

En Vercel: **Settings → Domains → Add**, escribí `arquentina.com`.

Vercel te muestra ahí los registros exactos que hay que cargar. **Copialos de
esa pantalla**, no de un tutorial ni de este archivo: desde 2025 los registros
son distintos para cada proyecto. La documentación de Vercel lo dice así:
«Projects can be assigned different addresses, so don't copy one from another
project.»

Van a ser dos, con esta forma:

| Tipo | Host | Apunta a |
|---|---|---|
| `A` | vacío (la raíz) | una IP que te da Vercel |
| `CNAME` | `www` | algo como `d1d4fc829fe7bc7c.vercel-dns-017.com` |

En Porkbun se cargan en **Details → DNS Records** del dominio. Si Porkbun ya
dejó puestos sus propios registros de parking, hay que borrarlos: un `CNAME` no
puede convivir con otro registro del mismo nombre.

Vercel va a ofrecerte agregar también `www.arquentina.com` y redirigir uno al
otro. Aceptalo: si no, quien escriba el que falta no llega a ningún lado.

El DNS puede tardar hasta 24 horas, aunque en Porkbun suele ser mucho menos.

### B · Que el login viva en arquentina.com

Hoy Clerk tiene **solo instancia de desarrollo**. Las pantallas de login salen
de un dominio `.accounts.dev` que no es tuyo. Para producción hace falta crear
la instancia de producción, y **eso no se puede deshacer**.

Cuando la creemos, Clerk devuelve sus propios registros, que también van en
Porkbun y son aparte de los de Vercel. Suelen ser tres o cuatro `CNAME`:

| Para qué | Host aproximado |
|---|---|
| La API del login | `clerk` |
| Las pantallas de cuenta | `accounts` |
| Firmar los mails que manda Clerk | `clk._domainkey` y `clk2._domainkey` |
| Que los rebotes vuelvan a Clerk | `clkmail` |

Los dos de `_domainkey` son los que hacen que los mails de invitación no caigan
en spam. No son opcionales en la práctica.

Los valores exactos los da Clerk al crear la instancia. Los cargo acá y te los
paso para que los pegues.

Además, en Vercel hay que cambiar las dos variables de Clerk por las de
producción: `pk_live_...` y `sk_live_...`.

---

## Lo que conviene saber antes

**El plan Hobby de Vercel es para proyectos sin fines comerciales.** Mientras
esto sea una prueba y no cobre nada, está bien. El día que entre la primera
suscripción hay que pasar a Pro. Ya estaba decidido así en
[PLANES-Y-COSTOS.md](PLANES-Y-COSTOS.md).

**La base es la misma.** Vercel va a usar la misma base de Neon que esta
máquina, así que las obras que creaste probando van a estar ahí. Si querés
separarlas, en Neon se crea una rama y se usa su cadena en Vercel.

**Cada push publica.** Una vez conectado el repositorio, cada cambio que suba a
`main` se publica solo, y cada rama da una URL de prueba aparte.
