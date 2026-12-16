// Auditoría del portafolio principal: TWR propio (varias fórmulas) contra la serie oficial guardada de IBKR.
// Uso (con SUPABASE_URL y SUPABASE_KEY en el entorno): node --import ./scripts/alias.mjs scripts/auditar-portafolio.mts
import { yahooSerie } from "../src/lib/providers/yahoo.ts";
import { aDia } from "../src/lib/analysis/portafolio.ts";

const leer = async (r: string) => {
  const k = process.env.SUPABASE_KEY!;
  const x = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${r}`, { headers: { apikey: k, Authorization: `Bearer ${k}` } });
  if (!x.ok) throw new Error(`${r}: ${x.status}`);
  return x.json();
};
type M = { fecha: string; ticker: string; tipo: string; cantidad: number; precio: number; monto: number; comision: number };
const mov: M[] = await leer("portafolio_movimientos?cuenta=eq.principal&select=fecha,ticker,tipo,cantidad,precio,monto,comision&order=fecha.asc,id.asc");
const oficial: Array<{ fecha: string; nivel: number }> = await leer("portafolio_ibkr?select=fecha,nivel&order=fecha.asc&limit=5000");
const tk = [...new Set(mov.map((m) => m.ticker))];
const ser = await Promise.all(tk.map((t) => yahooSerie(t, "2y", "1d", 1)));
const cl = new Map(tk.map((t, k) => [t, new Map(ser[k].points.map((p) => [aDia(p.t), p.c]))]));
const dv = new Map(tk.map((t, k) => [t, new Map(ser[k].dividendos.map((x) => [aDia(x.t), x.monto]))]));
const dias = [...new Set(ser.flatMap((s) => s.points.map((p) => aDia(p.t))))].sort((a, b) => a - b);
const iso = (d: number) => new Date(d).toISOString().slice(0, 10);

function serie(ventasAparte: boolean, conComision: boolean) {
  const h = new Map<string, number>(), u = new Map<string, number>(), out = new Map<string, number>();
  const val = () => [...h].reduce((s, [t, q]) => s + q * (u.get(t) ?? 0), 0);
  let n = 1, j = 0, dinero = 0, divs = 0;
  for (const d of dias) {
    const antes = val();
    const div = [...h].reduce((s, [t, q]) => s + q * (dv.get(t)?.get(d) ?? 0), 0);
    let c = 0, v = 0, com = 0;
    while (j < mov.length && mov[j].fecha <= iso(d)) {
      const m = mov[j++], s = m.tipo === "venta" ? -1 : 1;
      h.set(m.ticker, Math.max(0, (h.get(m.ticker) ?? 0) + s * Number(m.cantidad)));
      if (s > 0) c += Number(m.monto); else v += Number(m.monto);
      com += Number(m.comision ?? 0);
      if (!u.has(m.ticker)) u.set(m.ticker, Number(m.precio));
    }
    if (!j) continue;
    for (const t of h.keys()) { const x = cl.get(t)!.get(d); if (x) u.set(t, x); }
    const f = conComision ? com : 0;
    n *= ventasAparte ? (val() + v + div - f) / (antes + c) : (val() + div - f) / (antes + c - v);
    dinero += v - c - com; divs += div;
    out.set(iso(d), n);
  }
  return { out, valor: val(), dinero, divs };
}

const a = serie(false, false), b = serie(true, false), c = serie(true, true);
const of = new Map(oficial.map((o) => [o.fecha, Number(o.nivel)]));
const ytd = (m: Map<string, number>, f: string) => {
  const ks = [...m.keys()].sort(), base = m.get(ks.filter((k) => k <= "2025-12-31").at(-1)!)!, k = ks.filter((x) => x <= f).at(-1)!;
  return ((m.get(k)! / base - 1) * 100).toFixed(2);
};
console.log("fecha        IBKR    actual  corregido  corregido+comisiones");
for (const f of ["2026-01-30", "2026-02-27", "2026-03-31", "2026-04-30", "2026-05-29", "2026-06-30", "2026-07-31", "2026-08-31", "2026-09-30", "2026-10-26", "2026-11-12", "2026-12-31"])
  console.log(f, f <= "2026-10-26" ? ytd(of, f).padStart(7) : "      —", ytd(a.out, f).padStart(8), ytd(b.out, f).padStart(9), ytd(c.out, f).padStart(12));
const com = mov.reduce((s, m) => s + Number(m.comision ?? 0), 0);
console.log(`valor hoy ${c.valor.toFixed(2)} | ganancia real (ventas − compras − comisiones + valor + dividendos) ${(c.valor + c.dinero + c.divs).toFixed(2)} | comisiones ${com.toFixed(2)} | dividendos ${c.divs.toFixed(2)} | último día ${[...c.out.keys()].at(-1)}`);
// Días en que más se separan IBKR y el corregido
const com2 = [...c.out.keys()].filter((k) => of.has(k)).sort();
const dif = com2.slice(1).map((k, i) => ({ k, d: (of.get(k)! / of.get(com2[i])! - c.out.get(k)! / c.out.get(com2[i])!) * 100 })).sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
console.log("mayores diferencias diarias IBKR − corregido (pp):", dif.slice(0, 12).map((x) => `${x.k} ${x.d.toFixed(2)}`).join(" | "));
