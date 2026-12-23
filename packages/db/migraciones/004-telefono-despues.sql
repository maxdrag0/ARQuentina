/*
  El teléfono se carga después del registro, no durante.

  Por qué: Clerk verifica teléfonos por SMS, y el SMS a Argentina está
  bloqueado en su lista de países —solo trae habilitados Estados Unidos y
  Canadá, y habilitar el resto hay que pedírselo a ellos—. Max decidió el 23
  de diciembre de 2026 no mandar SMS nunca.

  Pero hay una razón mejor que la del bloqueo. El teléfono existe en ARQuentina
  para una sola cosa: que el bot sepa quién le escribe. Un SMS prueba que
  alguien tiene el chip. Un mensaje de WhatsApp prueba que controla la cuenta
  de WhatsApp, que es con lo que el bot habla de verdad. Verificar en un canal
  para después confiar en otro es más débil, no más fuerte.

  Entonces: Clerk se queda con el email, la contraseña y el nombre. El teléfono
  lo pedimos nosotros después y lo verifica el bot.
*/

-- Una cuenta recién creada todavía no tiene teléfono.
alter table usuarios alter column telefono drop not null;

/*
  `unique` sobre una columna que admite nulos deja pasar todos los nulos que
  haga falta, así que la regla de "un teléfono es una persona" sigue en pie
  para los que sí lo tienen.
*/

-- Cuándo se verificó. Los legales prometen 24 meses de registro de operaciones.
alter table usuarios add column if not exists telefono_ok_en timestamptz;

/*
  Un teléfono verificado que no existe es un absurdo, y sería un absurdo
  peligroso: el bot mira `telefono_ok` para decidir a quién le cree.
*/
alter table usuarios drop constraint if exists telefono_verificado_existe;
alter table usuarios add constraint telefono_verificado_existe
  check (
    (telefono is not null and telefono_ok_en is not null)
    or telefono_ok = false
  );

-- Y la fecha solo tiene sentido si está verificado.
alter table usuarios drop constraint if exists fecha_solo_si_verificado;
alter table usuarios add constraint fecha_solo_si_verificado
  check (telefono_ok = true or telefono_ok_en is null);

comment on column usuarios.telefono is
  'E.164. Nulo hasta que la persona lo carga. Único entre los que lo tienen.';
comment on column usuarios.telefono_ok is
  'Verificado por WhatsApp, nunca por SMS. El bot ignora a quien lo tenga en false.';
