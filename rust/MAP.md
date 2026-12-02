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
| 0 | Puerta de entrada en Rust (`rust/app`): pasa todo al worker de Next | — | hecha 2026-12-02: invirtiendoo-rs.feliperesvera106.workers.dev; la principal sigue en Next |
| 1 | `/api/health`, `/api/vix` (cliente de gráficos de Yahoo) | 0 | portada en invirtiendoo-rs: 6/6 casos iguales (`casos/comparar.sh`) y en vivo iguales; CPU de vix completo sin caché peor que Next, ver abajo |
| 2 | `/api/series`, `/api/quote`, `/api/rendimientos`, `/api/search` (cotizaciones Yahoo/Finnhub, caché) | 1 | open |
| 3 | `/api/movimientos`, `/api/ranking` (lectura Supabase) | 0 | open |
| 4 | `/api/fear-greed`, `/api/valoracion-sp500` | 1 | open |
| 5 | `/api/portafolio` (TWR, cuentas, `analysis/portafolio.ts`) | 2, 3 | open |
| 6 | `/api/stock/[ticker]` (`evaluate.ts`, `analysis/*`, SEC, Finnhub, plataformas) | 2 | open |
| 7 | Caché del borde (`custom-worker.ts`) dentro del worker Rust | 0 | open |
| 8 | `scripts/ranking.mjs` (GitHub Actions) llamando a la lógica Rust | 6 | open |

## Resultado unidad 1 (2 dic, 20 peticiones intercaladas por ruta, CPU)

Segunda medición, con Yahoo leído por `JSON.parse` de JavaScript y memoria de 1 h como en Next:

| Ruta | Next mediana | Rust mediana | Rust peor 30% |
|---|---|---|---|
| /api/health | 6,0 ms | 7,0 ms | hasta 21 ms |
| /api/vix?solo=1 | 5,0 ms | 2,0 ms | hasta 22 ms |
| /api/vix (20 años) | 13,0 ms | 2,5 ms | 31–62 ms (memoria vacía en un isolate nuevo) |

La primera medición (serde en WebAssembly) dio 28,5 ms de mediana en /api/vix; health dio 2,0 ms. La variación de health entre mediciones (2,0 → 7,0) muestra que 20 peticiones no bastan para afirmar diferencias pequeñas.
Tamaño comprimido: Next 1.141 KiB, Rust 208 KiB.

## Fuera de alcance
Pantallas React (`src/app/**/page.tsx`, `src/components/**`), por ADR-002.

## Preguntas abiertas
- ¿Por qué un isolate nuevo de Rust gasta 31–62 ms en /api/vix? Medir separado el arranque del WebAssembly y la lectura antes de mover tráfico real.
