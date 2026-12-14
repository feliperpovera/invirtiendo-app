"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { PriceHistory, Quote } from "@/lib/analysis/types";
import { fmtBig, fmtMoney } from "@/lib/format";
import { Card, Delta, Eyebrow, Stat } from "./ui";
import { RangeBar } from "./charts";
import { PriceFairValueChart } from "./PriceFairValueChart";
import { MonthlyStrip } from "./MonthlyStrip";
import { TickerLogo } from "./TickerLogo";
import { TimeAgo } from "./ClientTime";
import { TermometroTecnico } from "./evaluation/TermometroTecnico";
import { FranjaRendimiento } from "./evaluation/FranjaRendimiento";

type Datos = { quote: Quote; history: PriceHistory; asOf: number };

/** Página de un ETF: precio e historial (velas, rendimientos, técnico). Los ETFs no llevan valoración ni filtros Buffett. */
export function EtfView({ symbol }: { symbol: string }) {
  const [d, setD] = useState<Datos | null>(null);
  const [fallo, setFallo] = useState(false);
  useEffect(() => {
    let vivo = true;
    fetch(`/api/etf/${encodeURIComponent(symbol)}`)
      .then((r) => r.json())
      .then((j) => vivo && (j.history ? setD(j) : setFallo(true)))
      .catch(() => vivo && setFallo(true));
    return () => {
      vivo = false;
    };
  }, [symbol]);

  if (fallo) return <Card className="mt-10 max-w-2xl mx-auto"><Eyebrow>{symbol}</Eyebrow><p className="mt-2 text-ink-soft">No pude cargar el historial de precios de este ETF. Vuelve a intentarlo en un minuto.</p></Card>;
  if (!d) return <div className="skeleton w-full h-[40rem] rounded-2xl mt-6" role="status" aria-label="Cargando el ETF" />;
  const q = d.quote;
  const anio = d.history.dividends?.filter((x) => x.t > d.asOf - 365 * 864e5).reduce((a, x) => a + x.amount, 0) ?? 0;

  return (
    <div className="space-y-5 pt-6">
      <section className="grid grid-cols-1 gap-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Eyebrow>ETF{q.exchange ? ` · ${q.exchange}` : ""}</Eyebrow>
            <Link href="/etfs" className="pill bg-olive-tint text-olive-deep hover:underline">Ver todos los ETFs</Link>
          </div>
          <h1 className="font-display text-4xl sm:text-5xl mt-1 leading-[0.95] flex flex-wrap items-center gap-x-3">
            <TickerLogo symbol={symbol} size={56} />
            {symbol} <span className="text-ink-soft text-2xl align-middle">· {q.name ?? "ETF"}</span>
          </h1>
          <div className="mt-3 flex flex-wrap items-end gap-x-6 gap-y-2">
            <div className="w-full sm:w-auto">
              <p className="num font-display text-4xl leading-none">{fmtMoney(q.price)}</p>
              <p className="text-sm mt-1">
                <Delta v={q.changePct} /> <span className="text-ink-soft">· <TimeAgo ts={q.asOf} /></span>
              </p>
            </div>
            <div className="w-full sm:w-auto grid grid-cols-3 sm:flex sm:items-end gap-x-4 gap-y-3 sm:gap-6">
              <Stat label="Volumen" value={fmtBig(q.volume, 1, "")} />
              <Stat label="Dividendos 12 m" value={anio ? fmtMoney(anio) : "—"} sub={anio && q.price ? `${((anio / q.price) * 100).toFixed(2)}%` : undefined} />
            </div>
          </div>
        </div>
        <FranjaRendimiento symbol={symbol} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 max-w-2xl">
          <RangeBar label="Rango del día" low={q.low} high={q.high} price={q.price} />
          <RangeBar label="Rango 52 semanas" low={q.low52} high={q.high52} price={q.price} />
        </div>
        <div>
          <p className="text-[0.68rem] uppercase tracking-wider font-bold text-ink-soft mb-1.5">Últimos meses</p>
          <MonthlyStrip daily={d.history.daily} meses={5} />
        </div>
      </section>

      <Card>
        <Eyebrow className="mb-2">Historial de precios</Eyebrow>
        <PriceFairValueChart history={d.history} fv={null} current={q.price} asOf={d.asOf} height={320} />
      </Card>

      <TermometroTecnico daily={d.history.daily} />

      <p className="text-xs text-ink-soft border-t border-line pt-3">
        Los ETFs no pasan por la valoración ni por los filtros de acciones: aquí solo va su precio, su historial y la lectura técnica. Precios de Yahoo Finance, con hasta 15 minutos de retraso. Contenido educativo; no es una recomendación.
      </p>
    </div>
  );
}
