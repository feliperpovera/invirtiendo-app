"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { PriceHistory, Quote } from "@/lib/analysis/types";
import { termometro } from "@/lib/tecnico";
import { fmtBig, fmtMoney, fmtPct } from "@/lib/format";
import { Card, Delta, Eyebrow, Stat } from "./ui";
import { RangeBar } from "./charts";
import { PriceFairValueChart } from "./PriceFairValueChart";
import { MonthlyStrip } from "./MonthlyStrip";
import { TickerLogo } from "./TickerLogo";
import { TimeAgo } from "./ClientTime";
import { TermometroTecnico } from "./evaluation/TermometroTecnico";
import { FranjaRendimiento } from "./evaluation/FranjaRendimiento";

type Datos = { quote: Quote; history: PriceHistory; asOf: number };
type Mov = { fecha: string; ticker: string; tipo: "nueva" | "compra" | "venta"; cantidad: number | null; precio: number | null; monto: number | null; pnl: number | null };

const tono = (v: number) => (v >= 0 ? "var(--sig-strong)" : "var(--sig-avoid)");
const dia = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" });
const cant = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 4 });

/** Posición con el método de costo promedio: las compras promedian, las ventas bajan cantidad y no cambian el promedio. Sin comisiones. */
export function posicion(mov: Mov[]) {
  let q = 0, costo = 0;
  for (const m of [...mov].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    const n = Number(m.cantidad ?? 0), px = Number(m.precio ?? 0);
    if (m.tipo === "venta") {
      const prom = q ? costo / q : 0;
      q = Math.max(0, q - n);
      costo = q * prom;
    } else {
      q += n;
      costo += n * px;
    }
  }
  return { cantidad: q, promedio: q > 1e-9 ? costo / q : null };
}

/** Página de un ETF con el estilo de las acciones: resumen en tarjetas, historial con nuestras compras y lectura técnica. Sin valoración. */
export function EtfView({ symbol }: { symbol: string }) {
  const [d, setD] = useState<Datos | null>(null);
  const [mov, setMov] = useState<Mov[]>([]);
  const [fallo, setFallo] = useState(false);
  useEffect(() => {
    let vivo = true;
    fetch(`/api/etf/${encodeURIComponent(symbol)}`)
      .then((r) => r.json())
      .then((j) => vivo && (j.history ? setD(j) : setFallo(true)))
      .catch(() => vivo && setFallo(true));
    fetch("/api/movimientos")
      .then((r) => r.json())
      .then((j: Mov[]) => vivo && Array.isArray(j) && setMov(j.filter((m) => m.ticker === symbol && m.cantidad && m.precio)))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [symbol]);
  const tm = useMemo(() => (d && d.history.daily.length > 60 ? termometro(d.history.daily) : null), [d]);

  if (fallo) return <Card className="mt-10 max-w-2xl mx-auto"><Eyebrow>{symbol}</Eyebrow><p className="mt-2 text-ink-soft">No pude cargar el historial de precios de este ETF. Vuelve a intentarlo en un minuto.</p></Card>;
  if (!d) return <div className="skeleton w-full h-[40rem] rounded-2xl mt-6" role="status" aria-label="Cargando el ETF" />;
  const q = d.quote;
  const anio = d.history.dividends?.filter((x) => x.t > d.asOf - 365 * 864e5).reduce((a, x) => a + x.amount, 0) ?? 0;
  const pos = posicion(mov);
  const compras = mov.filter((m) => m.tipo !== "venta").sort((a, b) => b.fecha.localeCompare(a.fecha));
  const gana = pos.promedio ? (q.price / pos.promedio - 1) * 100 : null;
  const precios = compras.map((m) => Number(m.precio));

  return (
    <div className="space-y-5 pt-6">
      <section className="grid grid-cols-1 gap-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Eyebrow>ETF{q.exchange ? ` · ${q.exchange}` : ""}</Eyebrow>
            <span className={`pill ${pos.cantidad > 0 ? "bg-olive-tint text-olive-deep" : "bg-terracotta-tint text-terracotta-deep"}`}>{pos.cantidad > 0 ? "En el portafolio" : "No lo tenemos"}</span>
            <Link href="/etfs" className="text-xs font-bold text-terracotta hover:underline">Todos los ETFs →</Link>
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

      {/* Resumen, como en las acciones: nuestra posición, dónde compramos y la lectura técnica */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <Eyebrow>Nuestra posición</Eyebrow>
          {pos.cantidad > 0 && pos.promedio ? (
            <>
              <p className="num font-display text-4xl mt-1 leading-none">{fmtMoney(pos.promedio)}</p>
              <p className="text-sm mt-1">
                Precio promedio · hoy <b className="num" style={{ color: tono(gana!) }}>{fmtPct(gana, 1, true)}</b>
              </p>
              <p className="text-xs text-ink-soft mt-1 num">
                {cant(pos.cantidad)} acciones · valen {fmtMoney(pos.cantidad * q.price)}
              </p>
              <p className="text-xs text-ink-soft mt-2 num">{compras.length} compra{compras.length === 1 ? "" : "s"}, entre {fmtMoney(Math.min(...precios))} y {fmtMoney(Math.max(...precios))}</p>
            </>
          ) : (
            <p className="text-sm text-ink-soft mt-2">{mov.length ? "Lo tuvimos y ya lo vendimos." : "No está en el portafolio Invirtiendoo."}</p>
          )}
        </Card>
        <Card>
          <Eyebrow>Dónde compramos</Eyebrow>
          {compras.length ? (
            <ul className="mt-2 divide-y divide-line-soft">
              {compras.slice(0, 6).map((m) => {
                const dif = (q.price / Number(m.precio) - 1) * 100;
                return (
                  <li key={m.fecha + m.precio} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                    <span className="min-w-0">
                      <b className="num">{fmtMoney(m.precio)}</b> <span className="num text-xs text-ink-soft">× {cant(Number(m.cantidad))}</span>
                      <span className="block text-[0.68rem] text-ink-soft">{dia(m.fecha)}</span>
                    </span>
                    <b className="num text-xs" style={{ color: tono(dif) }}>{fmtPct(dif, 1, true)} hoy</b>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-ink-soft mt-2">Sin compras registradas.</p>
          )}
          {compras.length > 6 && <p className="text-[0.68rem] text-ink-soft mt-1">Y {compras.length - 6} compras más, marcadas en la gráfica.</p>}
        </Card>
        <Card ink className="flex flex-col">
          <Eyebrow>Momento técnico</Eyebrow>
          <p className="font-display text-5xl mt-1 leading-none">
            {tm?.score ?? "—"}
            <span className="text-2xl muted">/100</span>
          </p>
          {tm?.score != null && (
            <span className="pill mt-3 self-start text-cream" style={{ background: tm.zona.color }}>
              {tm.zona.nombre}
            </span>
          )}
          <p className="text-sm mt-2 muted">{tm?.score != null ? tm.zona.accion : "Sin datos suficientes."}</p>
          <p className="text-xs mt-1 muted">Los ETFs no llevan Fair Value: la lectura es solo técnica.</p>
        </Card>
      </section>

      <Card>
        <div className="flex items-baseline justify-between gap-2 mb-2">
          <Eyebrow>Historial de precios{compras.length ? " · con nuestras compras" : ""}</Eyebrow>
        </div>
        <PriceFairValueChart
          history={d.history}
          fv={null}
          current={q.price}
          asOf={d.asOf}
          height={320}
          costo={pos.cantidad > 0 ? pos.promedio : null}
          ops={mov.map((m) => ({ t: Date.parse(`${m.fecha}T16:00:00Z`), precio: Number(m.precio), venta: m.tipo === "venta", texto: `${m.tipo === "venta" ? "Venta" : "Compra"} · ${dia(m.fecha)} · ${cant(Number(m.cantidad))} × ${fmtMoney(m.precio)}` }))}
        />
      </Card>

      <TermometroTecnico daily={d.history.daily} />

      <p className="text-xs text-ink-soft border-t border-line pt-3">
        Los ETFs no pasan por la valoración ni por los filtros de acciones: aquí va su precio, su historial, nuestras compras y la lectura técnica. El precio promedio no incluye comisiones. Precios de Yahoo Finance, con hasta 15 minutos de retraso. Contenido educativo; no es una recomendación.
      </p>
    </div>
  );
}
