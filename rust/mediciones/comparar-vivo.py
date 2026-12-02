"""Pide la misma ruta a la versión actual (Next) y a la de Rust al mismo tiempo y compara el JSON (ADR-003).
Uso: python3 comparar-vivo.py /api/vix "/api/vix?solo=1" ..."""
import json, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor

NEXT = "https://invirtiendoo.feliperesvera106.workers.dev"
RS = "https://invirtiendoo-rs.feliperesvera106.workers.dev"

def pedir(base, ruta):
    """Con curl (el Python del sistema no trae certificados raíz)."""
    sep = "&" if "?" in ruta else "?"
    out = subprocess.run(["curl", "-s", "-D", "-", f"{base}{ruta}{sep}comparar={time.time_ns()}"], capture_output=True, text=True, timeout=90).stdout
    cab, _, cuerpo = out.partition("\n\n")
    status = int(cab.split()[1]) if cab else 0
    cc = next((l.split(":", 1)[1].strip() for l in cab.split("\n") if l.lower().startswith("cache-control:")), None)
    try:
        return status, cc, json.loads(cuerpo)
    except ValueError:
        return status, cc, cuerpo[:80]

def igual(a, b, ruta=""):
    """Igualdad de ADR-003: sin orden de llaves, floats con tolerancia relativa 1e-9. Devuelve la primera ruta distinta."""
    if isinstance(a, dict) and isinstance(b, dict):
        if a.keys() != b.keys(): return f"{ruta} llaves {sorted(a.keys() ^ b.keys())}"
        for k in a:
            d = igual(a[k], b[k], f"{ruta}.{k}")
            if d: return d
        return None
    if isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b): return f"{ruta} largo {len(a)} vs {len(b)}"
        for i, (x, y) in enumerate(zip(a, b)):
            d = igual(x, y, f"{ruta}[{i}]")
            if d: return d
        return None
    if isinstance(a, (int, float)) and isinstance(b, (int, float)) and not isinstance(a, bool) and not isinstance(b, bool):
        return None if abs(a - b) <= 1e-9 * max(1.0, abs(a), abs(b)) else f"{ruta} {a} vs {b}"
    return None if a == b else f"{ruta} {a!r} vs {b!r}"

ignorar = {"now", "providers"}  # health: reloj y estado del isolate (ver DECISIONS/MAP)
fallos = 0
for ruta in sys.argv[1:]:
    with ThreadPoolExecutor(2) as ex:
        n, r = ex.map(lambda b: pedir(b, ruta), [NEXT, RS])
    a, b = n[2], r[2]
    if ruta.startswith("/api/health"):
        a = {k: v for k, v in a.items() if k not in ignorar}; b = {k: v for k, v in b.items() if k not in ignorar}
    d = igual(a, b) or (None if n[0] == r[0] else f"código {n[0]} vs {r[0]}")
    print(("IGUAL    " if not d else "DISTINTO ") + ruta, f"[{n[0]} {n[1]}] [{r[0]} {r[1]}]", d or "")
    fallos += bool(d)
sys.exit(1 if fallos else 0)
