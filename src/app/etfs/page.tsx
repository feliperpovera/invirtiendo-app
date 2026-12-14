import type { Metadata } from "next";
import { PosicionesGraficas } from "@/components/PosicionesGraficas";
import { leerMovimientos } from "@/lib/providers/portafolioPublico";
import { SearchBox } from "@/components/SearchBox";
import { Eyebrow } from "@/components/ui";

export const metadata: Metadata = { title: "ETFs", description: "Historial de precios de los ETFs más usados: índices, apalancados, sectores, dividendos y refugio." };

/** Cada grupo pide sus series aparte (pocos símbolos por petición: cabe en el límite de Cloudflare). */
const GRUPOS: Array<{ titulo: string; nota: string; tickers: string[] }> = [
  { titulo: "Índices de EE. UU.", nota: "S&P 500, Nasdaq-100, mercado total, Dow Jones y empresas pequeñas.", tickers: ["SPYM", "VOO", "SPY", "VTI", "QQQM", "QQQ", "DIA", "IWM"] },
  { titulo: "Apalancados", nota: "Mueven 2 o 3 veces el índice cada día; pierden más de lo esperado en mercados laterales.", tickers: ["SSO", "QLD", "UPRO", "TQQQ", "SOXL"] },
  { titulo: "Sectores", nota: "Semiconductores, tecnología, finanzas, salud y energía.", tickers: ["SMH", "SOXX", "XLK", "XLF", "XLV", "XLE"] },
  { titulo: "Dividendos", nota: "Empresas que reparten y suben su dividendo.", tickers: ["SCHD", "VYM", "VIG"] },
  { titulo: "Fuera de EE. UU., bonos y oro", nota: "Diversificación frente a las acciones de EE. UU.", tickers: ["VXUS", "VEA", "VWO", "BND", "TLT", "GLD"] },
];

export const dynamic = "force-dynamic";

export default async function EtfsPage() {
  const mov = (await leerMovimientos("principal")).map((m) => ({ fecha: m.fecha, ticker: m.ticker, tipo: m.tipo }));
  const nuestros = [...new Set(mov.map((m) => m.ticker))];
  return (
    <div className="space-y-8 pt-10">
      <div>
        <Eyebrow>ETFs Invirtiendo</Eyebrow>
        <h1 className="font-display text-4xl sm:text-5xl leading-none">Los ETFs, con nuestras compras a la vista.</h1>
        <p className="text-ink-soft mt-2 max-w-2xl text-sm">Toca cualquiera para ver su gráfica completa, sus rendimientos y la lectura técnica. Los puntos marcan dónde compramos y vendimos en el portafolio Invirtiendoo. ¿No está en la lista? Búscalo por su ticker.</p>
        <div className="mt-4 max-w-md">
          <SearchBox />
        </div>
      </div>
      {GRUPOS.map((g) => (
        <PosicionesGraficas key={g.titulo} tickers={g.tickers} movimientos={mov} titulo={g.titulo} nota={g.nota + (g.tickers.some((t) => nuestros.includes(t)) ? " Puntos: ● compra y ● venta nuestras." : "")} />
      ))}
      <p className="text-xs text-ink-soft border-t border-line pt-3">Precios de Yahoo Finance. Los ETFs no llevan valoración ni filtros de acciones. Contenido educativo; no es una recomendación.</p>
    </div>
  );
}
