#!/bin/zsh
# Pide cada ruta /api 5 veces con una URL única (sin caché del borde) y anota tiempo total y bytes.
B=${1:-https://invirtiendoo.feliperesvera106.workers.dev}
RUTAS=(
  "/api/health"
  "/api/quote?symbols=NVDA,MSFT,QQQM"
  "/api/series?rango=SEM&symbols=NVDA,MSFT,QQQM"
  "/api/series?rango=1M&symbols=NVDA,MSFT,QQQM"
  "/api/rendimientos?symbols=NVDA,MSFT,QQQM"
  "/api/search?q=apple"
  "/api/movimientos"
  "/api/ranking"
  "/api/vix?v=2&solo=1"
  "/api/vix?v=2"
  "/api/fear-greed"
  "/api/valoracion-sp500"
  "/api/portafolio?rango=YTD"
  "/api/portafolio?rango=1D"
  "/api/portafolio?rango=YTD&cuenta=ga"
  "/api/stock/NVDA"
)
for r in $RUTAS; do
  for i in 1 2 3 4 5; do
    sep='?'; [[ $r == *\?* ]] && sep='&'
    curl -s -o /dev/null -w "$r\t%{http_code}\t%{time_total}\t%{size_download}\n" "$B$r${sep}medir=$RANDOM$i$(date +%s%N)"
  done
done
