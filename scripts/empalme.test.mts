// Empalme IBKR → cálculo propio, y la rentabilidad del año que resulta.
// node --import ./scripts/alias.mjs scripts/empalme.test.mts   (con SUPABASE_URL y SUPABASE_KEY imprime además el dato real)
import assert from "node:assert";
import { empalmar, nivelesIbkr } from "../src/lib/providers/portafolioIbkr.ts";

const r = empalmar([{ t: 1, c: 1 }, { t: 2, c: 1.1 }], [{ t: 1, c: 2 }, { t: 2, c: 3 }, { t: 3, c: 3.3 }, { t: 4, c: 1.5 }]);
assert.deepEqual(r.map((p) => [p.t, Number(p.c.toFixed(6))]), [[1, 1], [2, 1.1], [3, 1.21], [4, 0.55]]);
assert.deepEqual(empalmar([], [{ t: 1, c: 2 }]), [{ t: 1, c: 2 }]);
console.log("empalme ok");

if (process.env.SUPABASE_URL) {
  const n = await nivelesIbkr();
  const en = (f: string) => n.filter((p) => p.t <= Date.parse(f + "T00:00:00Z")).at(-1)!.c;
  const base = en("2025-12-31");
  console.log("2025:", ((base / n[0].c - 1) * 100).toFixed(2));
  for (const f of ["2026-09-30", "2026-10-26", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-30", "2026-12-15", "2026-12-31"]) console.log(f, ((en(f) / base - 1) * 100).toFixed(2));
}
