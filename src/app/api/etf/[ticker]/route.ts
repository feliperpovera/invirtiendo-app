import { NextRequest } from "next/server";
import { yahooHistory, yahooQuote } from "@/lib/providers/yahoo";
import { normalizeSymbol } from "@/lib/evaluate";

/** Cotización + historial de precios (diario 2 años, semanal 5, mensual 10) de un ETF: sin valoración. */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ ticker: string }> }) {
  const symbol = normalizeSymbol((await ctx.params).ticker);
  if (!/^[A-Z^][A-Z0-9.\-=^]{0,11}$/.test(symbol)) return Response.json({ error: "símbolo" }, { status: 400 });
  try {
    const [quote, history] = await Promise.all([yahooQuote(symbol), yahooHistory(symbol)]);
    return Response.json({ quote, history, asOf: Date.now() }, { headers: { "Cache-Control": "s-maxage=600" } });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "error" }, { status: 502 });
  }
}
