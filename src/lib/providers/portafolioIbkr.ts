/** Portafolio principal calculado con las órdenes guardadas en Supabase y cierres de Yahoo (el nombre "Ibkr" es histórico). */
import { cached } from "./cache";
import { yahooSerie } from "./yahoo";
import { leerMovimientos, leerNivelesOficiales } from "./portafolioPublico";
import { aDia } from "@/lib/analysis/portafolio";
import type { PricePoint } from "@/lib/analysis/types";

/** Día hábil a medianoche UTC: así una fecha de IBKR y la barra diaria de Yahoo del mismo día coinciden. */
export const diaUTC = (fecha: string) => Date.parse(`${fecha}T00:00:00Z`);

/**
 * Rendimiento ponderado por tiempo (TWR): oficial de IBKR hasta su último dato y luego calculado con las órdenes guardadas (fecha, cantidad, precio)
 * y los cierres diarios de Yahoo: no depende de IBKR. Cada compra entra al precio pagado y cada venta sale
 * al precio vendido, así las ganancias o pérdidas realizadas quedan dentro de la curva.
 * Suma los dividendos brutos en su fecha ex-dividendo. ponytail: sin retención de impuestos ni efectivo sin invertir.
 */
export function nivelesIbkr(): Promise<PricePoint[]> {
  return cached("mov:niveles", 15 * 60 * 1000, async () => (await calcular()).niveles);
}

/** Peso de cada posición al último cierre, en %. */
export function pesosIbkr(): Promise<Array<{ ticker: string; peso: number }>> {
  return cached("mov:pesos", 15 * 60 * 1000, async () => (await calcular()).pesos);
}

/** Pesos con que abrió la última sesión (antes de sus compras y ventas, al cierre anterior). */
export async function pesosApertura() {
  return (await calcular()).apertura;
}

/** Dividendos brutos cobrados por año (dividendo por acción × acciones que se tenían al abrir el día ex-dividendo). */
export async function dividendosPorAnio() {
  return (await calcular()).dividendos;
}

/**
 * Manda el dato oficial de IBKR hasta su último día; desde ahí sigue el cálculo propio, encadenado al mismo nivel.
 * (El cálculo propio no ve el efectivo ni la hora de los depósitos: en oct 2026 iba ~2-3 puntos por encima de IBKR.)
 */
export function empalmar(oficial: PricePoint[], propio: PricePoint[]): PricePoint[] {
  const ult = oficial.at(-1);
  const ancla = ult && propio.filter((p) => p.t <= ult.t).at(-1);
  if (!ult || !ancla) return propio;
  return [...oficial, ...propio.filter((p) => p.t > ult.t).map((p) => ({ ...p, c: (ult.c * p.c) / ancla.c }))];
}

const calcular = () =>
  cached("mov:calc", 15 * 60 * 1000, async () => {
    const oficial = (await leerNivelesOficiales()).map((f) => ({ t: diaUTC(f.fecha), c: Number(f.nivel) })).filter((p) => p.c > 0);
    if (!oficial.length) throw new Error("Sin la serie oficial de IBKR"); // mejor sin dato que uno ~3 puntos inflado
    const mov = (await leerMovimientos("principal")).filter((m) => m.cantidad && m.precio).reverse(); // viejo → nuevo
    const tickers = [...new Set(mov.map((m) => m.ticker))];
    const series = await Promise.all(tickers.map((t) => yahooSerie(t, "2y", "1d", 15 * 60 * 1000).catch(() => null)));
    const cierres = new Map<string, Map<number, number>>();
    const dias = new Set<number>();
    tickers.forEach((t, k) => {
      const m = new Map<number, number>();
      for (const p of series[k]?.points ?? []) m.set(aDia(p.t), p.c), dias.add(aDia(p.t));
      cierres.set(t, m);
    });
    // Dividendo por acción de cada ticker en su día ex-dividendo
    const divs = new Map<number, Array<[string, number]>>();
    tickers.forEach((t, k) => {
      for (const x of series[k]?.dividendos ?? []) divs.set(aDia(x.t), [...(divs.get(aDia(x.t)) ?? []), [t, x.monto]]);
    });
    const dividendos: Record<number, number> = {};
    const ultimo = new Map<string, number>();
    const h = new Map<string, number>();
    const valor = () => [...h].reduce((s, [t, q]) => s + q * (ultimo.get(t) ?? 0), 0);
    let nivel = 1, j = 0;
    const niveles: PricePoint[] = [];
    const pesar = () => {
      const total = valor();
      return [...h].filter(([, q]) => q > 1e-6).map(([t, q]) => ({ ticker: t, peso: Math.round((q * (ultimo.get(t) ?? 0) * 10000) / total) / 100 })).sort((a, b) => b.peso - a.peso);
    };
    let apertura: ReturnType<typeof pesar> = [];
    for (const d of [...dias].sort((a, b) => a - b)) {
      const antes = valor();
      apertura = pesar();
      // Cobra el dividendo quien tenía la acción antes del día ex-dividendo: las cantidades con que abre el día.
      // Bruto: IBKR descuenta además la retención de impuestos, que aquí no se conoce.
      const div = (divs.get(d) ?? []).reduce((a, [t, monto]) => a + (h.get(t) ?? 0) * monto, 0);
      if (div) dividendos[new Date(d).getUTCFullYear()] = (dividendos[new Date(d).getUTCFullYear()] ?? 0) + div;
      let compras = 0, ventas = 0, comisiones = 0;
      while (j < mov.length && diaUTC(mov[j].fecha) <= d) {
        const m = mov[j++], q = Number(m.cantidad), px = Number(m.precio), s = m.tipo === "venta" ? -1 : 1;
        h.set(m.ticker, Math.max(0, (h.get(m.ticker) ?? 0) + s * q));
        const monto = Number(m.monto ?? q * px);
        if (s > 0) compras += monto;
        else ventas += monto;
        comisiones += Number(m.comision ?? 0);
        if (!ultimo.has(m.ticker)) ultimo.set(m.ticker, px);
      }
      if (!j) continue;
      for (const t of h.keys()) { const c = cierres.get(t)?.get(d); if (c) ultimo.set(t, c); }
      // Lo comprado entra al inicio del día y lo vendido sale al final, a su precio. Restar la venta de la base
      // (como antes) achicaba el denominador y exageraba el movimiento de esos días.
      const base = antes + compras;
      if (base > 0) nivel *= (valor() + ventas + div - comisiones) / base;
      niveles.push({ t: d, c: nivel });
    }
    return { niveles: empalmar(oficial, niveles), pesos: pesar(), apertura, dividendos };
  });
