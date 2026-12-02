#!/bin/zsh
# Mismas 3 rutas contra Next y contra Rust, intercaladas, 20 veces cada una.
for r in "/api/health" "/api/vix?v=2&solo=1" "/api/vix?v=2"; do
  for i in $(seq 1 20); do
    for B in https://invirtiendoo.feliperesvera106.workers.dev https://invirtiendoo-rs.feliperesvera106.workers.dev; do
      s='?'; [[ $r == *\?* ]] && s='&'
      curl -s -o /tmp/ma-body -w "${B#https://}$r\t%{http_code}\t%{time_total}\t%{size_download}\n" "$B$r${s}medir=$RANDOM$i$(date +%s%N)"
      grep -q '"error"' /tmp/ma-body && echo "ERROR ${B#https://}$r $(head -c 200 /tmp/ma-body)" >&2
    done
  done
done
