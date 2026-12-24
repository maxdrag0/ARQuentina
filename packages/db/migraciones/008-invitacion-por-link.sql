/*
  La invitación es un link, y el contacto pasa a ser opcional.

  ── Qué bloqueaba ─────────────────────────────────────────────────────────

  `invitaciones` traía `check (email is not null or telefono is not null)`.
  Tenía sentido con el plan original: la app le MANDABA la invitación a la
  persona, por mail o por WhatsApp, y sin un contacto no había a dónde
  mandarla.

  Eso no es lo que se construyó. Hoy la app arma un link con un token y lo
  manda quien invita, por donde quiera: WhatsApp, mail, el chat de la obra.
  El mail de la invitación quedó como una nota para acordarse a quién se le
  dio el link, y el formulario lo pide como opcional.

  Con la restricción puesta, invitar sin escribir un mail —el camino más
  corto y el que más se va a usar— reventaba contra Postgres y la pantalla
  mostraba un error de base de datos. Lo encontró probar-miembros.mjs en su
  primera corrida; nunca se había ejecutado.

  ── Por qué se afloja en vez de exigir el mail ────────────────────────────

  Porque exigirlo sería pedir un dato que no usamos para nada y que no
  verificamos. El que entra a la obra es el que tiene el token, no el que
  figure en esa columna: si el mail fuera obligatorio, la pantalla estaría
  sugiriendo un control que no existe.

  El día que el bot de WhatsApp mande las invitaciones, el que tiene que
  exigir un contacto es el código que manda —ahí sí hace falta saber a dónde—,
  no la tabla. Una invitación guardada sin contacto es un dato válido; una
  invitación que se intenta ENVIAR sin contacto es un error de otra capa.
*/

alter table invitaciones drop constraint if exists algun_contacto;

comment on column invitaciones.email is
  'A quién se le dio el link. Es una nota, no un filtro: entra el que tiene el token.';
comment on column invitaciones.telefono is
  'Igual que email. Lo va a usar el bot de WhatsApp cuando mande él las invitaciones.';
