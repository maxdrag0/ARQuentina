'use client';

import { useActionState, useState } from 'react';
import { MONEDAS, PAISES, monedaSugerida } from '@arquentina/core';
import { BOTON, CAMPO, ETIQUETA } from '@/components/ui';
import { crear, type EstadoDelFormulario } from './acciones';

const TIPOS = [
  { valor: 'refaccion', texto: 'Refacción' },
  { valor: 'obra_nueva', texto: 'Obra nueva' },
  { valor: 'edificio', texto: 'Edificio' },
];


export function Formulario({ paisInicial }: { paisInicial: string }) {
  const [estado, enviar, enviando] = useActionState<EstadoDelFormulario, FormData>(
    crear,
    {},
  );

  /*
    El país manda sobre la moneda: la sugiere al elegirlo, pero se puede
    cambiar. Una obra en Argentina llevada en dólares es rara pero existe.
  */
  const [pais, setPais] = useState(paisInicial);
  const [principal, setPrincipal] = useState(() => monedaSugerida(paisInicial));
  const [secundaria, setSecundaria] = useState('');

  const cambiarPais = (nuevo: string) => {
    setPais(nuevo);
    const sugerida = monedaSugerida(nuevo);
    setPrincipal(sugerida);
    if (secundaria === sugerida) setSecundaria('');
  };

  const codigos = Object.keys(MONEDAS);

  return (
    <form action={enviar} className="mt-8 space-y-6">
      {estado.error && (
        <p
          role="alert"
          className="rounded-md border border-ladrillo/25 bg-ladrillo/5 px-3 py-2 text-[13px] leading-snug text-ladrillo"
        >
          {estado.error}
        </p>
      )}

      <div>
        <label htmlFor="nombre" className={ETIQUETA}>Nombre de la obra</label>
        <input
          id="nombre" name="nombre" required maxLength={120} autoFocus className={CAMPO}
          placeholder="Casa Pérez"
        />
      </div>

      <fieldset>
        <legend className={ETIQUETA}>Qué es</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {TIPOS.map((t, i) => (
            <label
              key={t.valor}
              className="cursor-pointer rounded-md border border-linea bg-papel px-3 py-1.5 text-[13px] font-semibold text-apagado transition-colors has-[:checked]:border-tinta has-[:checked]:bg-tinta has-[:checked]:text-claro"
            >
              <input
                type="radio" name="tipo" value={t.valor}
                defaultChecked={i === 0} className="sr-only"
              />
              {t.texto}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="direccion" className={ETIQUETA}>Dirección</label>
          <input
            id="direccion" name="direccion" required maxLength={200} className={CAMPO}
            placeholder="Mitre 1234"
          />
        </div>
        <div>
          <label htmlFor="ciudad" className={ETIQUETA}>Ciudad</label>
          <input id="ciudad" name="ciudad" required maxLength={80} className={CAMPO} placeholder="Rosario" />
        </div>
        <div>
          <label htmlFor="pais" className={ETIQUETA}>País</label>
          <select
            id="pais" name="pais" value={pais} className={CAMPO}
            onChange={(e) => cambiarPais(e.target.value)}
          >
            {PAISES.map((p) => (
              <option key={p.codigo} value={p.codigo}>{p.nombre}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="border-t border-linea-suave pt-4">
        <h2 className="font-medium">El presupuesto</h2>
        <p className="mt-1 text-xs leading-relaxed text-apagado">
          Si todavía no lo sabés, dejalo vacío. Se puede cargar después.
        </p>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="monedaPrincipal" className={ETIQUETA}>Moneda principal</label>
            <select
              id="monedaPrincipal" name="monedaPrincipal" value={principal}
              className={CAMPO} onChange={(e) => setPrincipal(e.target.value)}
            >
              {codigos.map((c) => (
                <option key={c} value={c}>{c} — {MONEDAS[c]!.nombre}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="presupuestoPrincipal" className={ETIQUETA}>
              Cuánto, en {principal}
            </label>
            <input
              id="presupuestoPrincipal" name="presupuestoPrincipal"
              inputMode="decimal" className={CAMPO} placeholder="18.000.000"
            />
          </div>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="monedaSecundaria" className={ETIQUETA}>
              Segunda moneda <span className="font-normal text-apagado">(opcional)</span>
            </label>
            <select
              id="monedaSecundaria" name="monedaSecundaria" value={secundaria}
              className={CAMPO} onChange={(e) => setSecundaria(e.target.value)}
            >
              <option value="">Ninguna</option>
              {codigos.filter((c) => c !== principal).map((c) => (
                <option key={c} value={c}>{c} — {MONEDAS[c]!.nombre}</option>
              ))}
            </select>
          </div>
          {secundaria && (
            <div>
              <label htmlFor="presupuestoSecundario" className={ETIQUETA}>
                Cuánto, en {secundaria}
              </label>
              <input
                id="presupuestoSecundario" name="presupuestoSecundario"
                inputMode="decimal" className={CAMPO} placeholder="12.000"
              />
            </div>
          )}
        </div>

        {secundaria && (
          <p className="mt-2 text-xs leading-relaxed text-apagado">
            Cada moneda lleva su saldo por separado. No se suman ni se convierten:
            cuando gastes {secundaria} pasándolos a {principal}, cargás el cambio
            con la cotización que te dieron.
          </p>
        )}
      </div>

      {/*
        Los presupuestos del arquitecto, que no son el dinero disponible de
        arriba: son lo que cada rubro va a costar. Son privados de quien crea la
        obra, así que la pregunta va acá y no en la pantalla que ve todo el
        mundo. Tildado, al crear la obra se abre la pantalla para cargarlos.
      */}
      <div className="border-t border-linea-suave pt-4">
        <label className="flex min-h-11 cursor-pointer items-start gap-2.5">
          <input
            type="checkbox"
            name="cargarPresupuestos"
            value="si"
            className="mt-0.5 size-4 accent-oro"
          />
          <span>
            <span className="block text-[13px] font-semibold">Cargar mis presupuestos</span>
            <span className="mt-0.5 block text-xs leading-relaxed text-apagado">
              Plomería, electricidad, honorarios: lo que cuesta cada uno y lo que queda. Solo
              los ves vos, salvo que decidas mostrárselos a alguien.
            </span>
          </span>
        </label>
      </div>
      <div className="flex items-center gap-2 border-t border-linea-suave pt-4">
        <button
          type="submit" disabled={enviando}
          className={BOTON.principal}
        >
          {enviando ? 'Creando…' : 'Crear la obra'}
        </button>
        <a href="/obras" className={BOTON.secundario}>
          Cancelar
        </a>
      </div>
    </form>
  );
}
