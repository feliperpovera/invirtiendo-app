"""Une el tail de Cloudflare (CPU y tiempo de pared por petición) con las mediciones de curl, ruta por ruta.
Uso: python3 tabla.py tail.json medidas.tsv"""
import json, re, statistics as st, sys
from urllib.parse import urlsplit, parse_qsl, urlencode

def eventos(path):
    raw = open(path).read(); dec = json.JSONDecoder(); i = 0
    while i < len(raw):
        while i < len(raw) and raw[i].isspace(): i += 1
        if i >= len(raw): break
        o, i = dec.raw_decode(raw, i); yield o

def ruta(url):
    u = urlsplit(url); q = [(k, v) for k, v in parse_qsl(u.query) if k != "medir"]
    return u.path + ("?" + urlencode(q, safe=",^") if q else "")

cpu, pared, fallos = {}, {}, {}
for e in eventos(sys.argv[1]):
    url = ((e.get("event") or {}).get("request") or {}).get("url", "")
    if "medir=" not in url: continue
    r = ruta(url)
    cpu.setdefault(r, []).append(e["cpuTime"]); pared.setdefault(r, []).append(e["wallTime"])
    if e.get("outcome") != "ok" or e.get("exceptions"): fallos[r] = fallos.get(r, 0) + 1
curl, cod, tam = {}, {}, {}
for l in open(sys.argv[2]):
    r, c, t, b = l.rstrip("\n").split("\t"); r = ruta("https://x" + r)
    curl.setdefault(r, []).append(float(t) * 1000); cod.setdefault(r, set()).add(c); tam[r] = int(b)
print("ruta\tcpu_mediana_ms\tcpu_max_ms\tpared_mediana_ms\tcliente_mediana_ms\tbytes\tcodigos\tfallos")
for r in curl:
    c = cpu.get(r, [])
    print(f"{r}\t{st.median(c) if c else '-'}\t{max(c) if c else '-'}\t{st.median(pared[r]) if c else '-'}\t{round(st.median(curl[r]))}\t{tam[r]}\t{','.join(sorted(cod[r]))}\t{fallos.get(r, 0)}")
