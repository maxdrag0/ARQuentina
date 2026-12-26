/*
  Dos bombas: una honesta y una que miente.

  La honesta declara en el índice del zip lo que realmente pesa. La mentirosa
  declara 1 KB y trae 400 MB, que es justo lo que evadiría un tope que solo
  mire lo declarado.
*/
import { zipSync } from 'fflate';
import { leerHojas } from './src/xlsx.ts';

const MB = 1024 * 1024;
const rss = () => process.memoryUsage().rss / MB;

let relleno = new Uint8Array(400 * MB);
const honesta = zipSync({ '[Content_Types].xml': new Uint8Array(0), 'relleno.bin': relleno });
relleno = null;
global.gc(); global.gc();

/* Pisar los campos de "tamaño descomprimido" del encabezado local y del índice. */
function mentir(zip) {
  const b = Uint8Array.from(zip);
  const v = new DataView(b.buffer);
  let tocados = 0;
  for (let i = 0; i < b.length - 30; i++) {
    const firma = v.getUint32(i, true);
    if (firma === 0x04034b50) { v.setUint32(i + 22, 1024, true); tocados++; }  // local
    if (firma === 0x02014b50) { v.setUint32(i + 24, 1024, true); tocados++; }  // índice
  }
  return { bytes: b, tocados };
}

const probar = (nombre, bytes) => {
  global.gc(); global.gc();
  const base = rss();
  let motivo = '(NINGUNO: pasó)';
  try { leerHojas(bytes); } catch (e) { motivo = e.motivo ?? e.message; }
  const subio = rss() - base;
  const bien = subio < 50;
  console.log(`${bien ? ' ok ' : 'MAL '} ${nombre.padEnd(34)} error: ${String(motivo).padEnd(12)} rss +${subio.toFixed(0)} MB`);
  return bien;
};

console.log(`La bomba comprimida pesa ${(honesta.length / MB).toFixed(2)} MB y al abrirla, 400 MB. El tope son 20 MB.\n`);

const { bytes: mentirosa, tocados } = mentir(honesta);
let ok = 0, total = 0;
for (const [n, b] of [['bomba honesta', honesta], [`bomba que miente (${tocados} campos)`, mentirosa]]) {
  total++; if (probar(n, b)) ok++;
}
console.log(`\n${ok} de ${total}`);
process.exit(ok === total ? 0 : 1);
