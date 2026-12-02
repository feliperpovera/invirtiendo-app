// Corre la ruta TypeScript real (/api/vix) con Yahoo reemplazado por un archivo guardado.
// Uso: node --import ./scripts/alias.mjs rust/app/casos/ts.mts <chart.json> <"solo"|"">
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server.js";
const [archivo, modo] = process.argv.slice(2);
const cuerpo = readFileSync(archivo, "utf8");
globalThis.fetch = (async () => new Response(cuerpo, { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;
const { GET } = await import("../../../src/app/api/vix/route.ts");
const res = await GET(new NextRequest(`https://x/api/vix?v=2${modo ? "&solo=1" : ""}`));
process.stdout.write(JSON.stringify({ status: res.status, cache: res.headers.get("cache-control"), body: await res.json() }));
