# Mapa del paso a Rust

Meta: las rutas `/api` y su lógica (`src/lib`) en Rust sobre Cloudflare Workers; las pantallas siguen en React. Decisiones: [DECISIONS.md](DECISIONS.md) (ADR-001 a 005). Medición base: [mediciones/antes-2026-12-02.tsv](mediciones/antes-2026-12-02.tsv).

## Línea base (2 dic 2026, mediana de 5 peticiones sin caché)

| Ruta | CPU ms | Pared ms |
|---|---|---|
| /api/health | 15,5 | 36 |
| /api/vix (20 años) | 28 | 281 |
| /api/quote | 34 | 440 |
| /api/portafolio YTD | 45 | 706 |
| /api/valoracion-sp500 | 76 | 258 |
| /api/stock/NVDA | 306 | 9.072 (4 de 5 con error) |

## Unidades, en orden

| # | Unidad | Depende de | Estado |
|---|---|---|---|
| 0 | Puerta de entrada en Rust (`rust/app`): pasa todo al worker de Next | — | open |
| 1 | `/api/health`, `/api/vix` (cliente de gráficos de Yahoo) | 0 | open |
| 2 | `/api/series`, `/api/quote`, `/api/rendimientos`, `/api/search` (cotizaciones Yahoo/Finnhub, caché) | 1 | open |
| 3 | `/api/movimientos`, `/api/ranking` (lectura Supabase) | 0 | open |
| 4 | `/api/fear-greed`, `/api/valoracion-sp500` | 1 | open |
| 5 | `/api/portafolio` (TWR, cuentas, `analysis/portafolio.ts`) | 2, 3 | open |
| 6 | `/api/stock/[ticker]` (`evaluate.ts`, `analysis/*`, SEC, Finnhub, plataformas) | 2 | open |
| 7 | Caché del borde (`custom-worker.ts`) dentro del worker Rust | 0 | open |
| 8 | `scripts/ranking.mjs` (GitHub Actions) llamando a la lógica Rust | 6 | open |

## Fuera de alcance
Pantallas React (`src/app/**/page.tsx`, `src/components/**`), por ADR-002.

## Preguntas abiertas
- Ninguna.
