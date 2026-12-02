import type { PricePoint } from "@/lib/analysis/types";

/** Lunes (UTC) de la semana de un instante. */
const lunes = (t: number) => { const d = new Date(t); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.getTime(); };

/**
 * Yahoo, con barras semanales, agrega el precio de hoy como un punto aparte dentro de la misma semana:
 * se une a su vela (apertura de la semana, máximo/mínimo de ambos, cierre de hoy).
 */
export function unirSemana(p: PricePoint[]): PricePoint[] {
  if (p.length < 2) return p;
  const a = p[p.length - 2], b = p[p.length - 1];
  if (lunes(a.t) !== lunes(b.t)) return p;
  const alto = Math.max(a.h ?? a.c, b.h ?? b.c), bajo = Math.min(a.l ?? a.c, b.l ?? b.c);
  return [...p.slice(0, -2), { ...a, c: b.c, h: alto, l: bajo, v: (a.v ?? 0) + (b.v ?? 0) }];
}
