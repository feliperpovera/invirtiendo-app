# Decisiones del paso a Rust

## ADR-001: Alcance: datos y cálculos, no las pantallas
Status: accepted (2026-12-02)
Context: 10.300 líneas; 3.800 son pantallas React y ~5.500 son datos y cálculos (`src/lib`, `src/app/api`). El límite que aprieta es la CPU por petición del plan gratis de Cloudflare (10 ms); la línea base (rust/mediciones/antes-2026-12-02.tsv) muestra que casi todas las rutas `/api` lo pasan.
Decision: se portan `src/lib/**` y las rutas `src/app/api/**`. `custom-worker.ts` (caché del borde) también.
Consequences: las pantallas (`src/app/**/page.tsx`, `src/components/**`) siguen en React/Next.

## ADR-002: Las pantallas se quedan en React
Status: accepted (2026-12-02)
Context: rust-anything marca la UI como `keep`.
Decision: React sigue sirviendo las páginas y pide los datos a las rutas `/api`, que pasan a Rust. Su reemplazo se decide al final.
Consequences: el worker de Next sigue existiendo para las páginas.

## ADR-003: Igualdad de las respuestas
Status: accepted (2026-12-02)
Context: las rutas devuelven datos de mercado que cambian minuto a minuto.
Decision: cada ruta en Rust devuelve el mismo JSON que la actual pedida en el mismo momento: mismos campos, tipos y valores; se ignora el orden de las llaves y los floats se comparan con tolerancia relativa 1e-9. Mismo código HTTP y mismo `Cache-Control`.
Consequences: la comparación se hace pidiendo ambas versiones a la vez; los cálculos puros se prueban con `rust-anything record/diff/gate`.

## ADR-004: Cambio gradual con la versión actual detrás
Status: accepted (2026-12-02)
Context: la página no puede caerse.
Decision: un worker en Rust (workers-rs, WebAssembly) es la puerta de entrada; atiende las rutas ya portadas y pasa todo lo demás al worker actual de Next por service binding. Una ruta pasa a Rust solo con su verificación en verde; si falla, vuelve a la actual con un cambio de una línea.
Consequences: dos workers; el de Rust primero en su propia dirección workers.dev y luego en la principal.

## ADR-005: Qué se mide
Status: accepted (2026-12-02)
Context: el usuario pidió medir los cambios y sus mejoras.
Decision: por ruta, CPU por petición y tiempo de pared (wrangler tail), tiempo visto por el cliente y bytes (curl, 5 peticiones sin caché), más el tamaño del worker comprimido. Antes y después con `rust/mediciones/medir.sh` y `tabla.py`.
Consequences: el informe final es una tabla de antes y después ruta por ruta.
