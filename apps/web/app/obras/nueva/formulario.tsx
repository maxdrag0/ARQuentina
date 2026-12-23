'use client';

import { useActionState, useState } from 'react';
import { MONEDAS, PAISES, monedaSugerida } from '@arquentina/core';
import { crear, type EstadoDelFormulario } from './acciones';

const TIPOS = [
  { valor: 'refaccion', texto: 'Refacción' },
  { valor: 'obra_nueva', texto: 'Obra nueva' },
  { valor: 'edificio', texto: 'Edificio' },
];

const etiqueta = 'block text-sm font-medium';
const campo =
  'mt-1.5 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2.5 ' +
  // 16 px en el celular: con menos, iOS hace zoom solo al tocar el campo.
  'text-base outline-none focus:border-neutral-900 sm:py-2 sm:text-sm ' +
  'dark:border-neutral-700 dark:focus:border-neutral-300';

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
          className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-200"
        >
          {estado.error}
        </p>
      )}

      <div>
        <label htmlFor="nombre" className={etiqueta}>Nombre de la obra</label>
        <input
          id="nombre" name="nombre" required autoFocus className={campo}
          placeholder="Casa Pérez"
        />
      </div>

      <fieldset>
        <legend className={etiqueta}>Qué es</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {TIPOS.map((t, i) => (
            <label
              key={t.valor}
              className="cursor-pointer rounded-md border border-neutral-300 px-3.5 py-2 text-sm has-[:checked]:border-neutral-900 has-[:checked]:bg-neutral-900 has-[:checked]:text-white dark:border-neutral-700 dark:has-[:checked]:border-white dark:has-[:checked]:bg-white dark:has-[:checked]:text-neutral-900"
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
          <label htmlFor="direccion" className={etiqueta}>Dirección</label>
          <input
            id="direccion" name="direccion" required className={campo}
            placeholder="Mitre 1234"
          />
        </div>
        <div>
          <label htmlFor="ciudad" className={etiqueta}>Ciudad</label>
          <input id="ciudad" name="ciudad" required className={campo} placeholder="Rosario" />
        </div>
        <div>
          <label htmlFor="pais" className={etiqueta}>País</label>
          <select
            id="pais" name="pais" value={pais} className={campo}
            onChange={(e) => cambiarPais(e.target.value)}
          >
            {PAISES.map((p) => (
              <option key={p.codigo} value={p.codigo}>{p.nombre}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="border-t border-neutral-200 pt-6 dark:border-neutral-800">
        <h2 className="font-medium">El presupuesto</h2>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
          Si todavía no lo sabés, dejalo vacío. Se puede cargar después.
        </p>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="monedaPrincipal" className={etiqueta}>Moneda principal</label>
            <select
              id="monedaPrincipal" name="monedaPrincipal" value={principal}
              className={campo} onChange={(e) => setPrincipal(e.target.value)}
            >
              {codigos.map((c) => (
                <option key={c} value={c}>{c} — {MONEDAS[c]!.nombre}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="presupuestoPrincipal" className={etiqueta}>
              Cuánto, en {principal}
            </label>
            <input
              id="presupuestoPrincipal" name="presupuestoPrincipal"
              inputMode="decimal" className={campo} placeholder="18.000.000"
            />
          </div>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="monedaSecundaria" className={etiqueta}>
              Segunda moneda <span className="font-normal text-neutral-500">(opcional)</span>
            </label>
            <select
              id="monedaSecundaria" name="monedaSecundaria" value={secundaria}
              className={campo} onChange={(e) => setSecundaria(e.target.value)}
            >
              <option value="">Ninguna</option>
              {codigos.filter((c) => c !== principal).map((c) => (
                <option key={c} value={c}>{c} — {MONEDAS[c]!.nombre}</option>
              ))}
            </select>
          </div>
          {secundaria && (
            <div>
              <label htmlFor="presupuestoSecundario" className={etiqueta}>
                Cuánto, en {secundaria}
              </label>
              <input
                id="presupuestoSecundario" name="presupuestoSecundario"
                inputMode="decimal" className={campo} placeholder="12.000"
              />
            </div>
          )}
        </div>

        {secundaria && (
          <p className="mt-3 text-sm text-neutral-600 dark:text-neutral-400">
            Cada moneda lleva su saldo por separado. No se suman ni se convierten:
            cuando gastes {secundaria} pasándolos a {principal}, cargás el cambio
            con la cotización que te dieron.
          </p>
        )}
      </div>

      <div className="flex items-center gap-3 border-t border-neutral-200 pt-6 dark:border-neutral-800">
        <button
          type="submit" disabled={enviando}
          className="rounded-md bg-neutral-900 px-5 py-3 text-sm font-medium text-white disabled:opacity-50 sm:py-2 dark:bg-white dark:text-neutral-900"
        >
          {enviando ? 'Creando…' : 'Crear la obra'}
        </button>
        <a href="/" className="text-sm text-neutral-600 dark:text-neutral-400">
          Cancelar
        </a>
      </div>
    </form>
  );
}
