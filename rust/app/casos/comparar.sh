#!/bin/zsh
# Compara la ruta TypeScript real contra el port en Rust con el mismo JSON de Yahoo. Sale con 1 si alguno difiere.
cd "$(dirname "$0")/../../.."
(cd rust/app && cargo build -q --bin caso) || exit 1
fallos=0
for f in rust/app/casos/*.json; do for m in "" solo; do
  find .cache -name "*.json" -delete 2>/dev/null; node --import ./scripts/alias.mjs rust/app/casos/ts.mts $f "$m" 2>/dev/null > /tmp/ra-ts.json
  rust/app/target/debug/caso $f "$m" > /tmp/ra-rs.json
  if python3 -c "import json,sys; sys.exit(0 if json.load(open('/tmp/ra-ts.json'))==json.load(open('/tmp/ra-rs.json')) else 1)"; then echo "IGUAL     ${f:t} ${m:-completo}"; else echo "DISTINTO  ${f:t} ${m:-completo}"; fallos=1; fi
done; done
exit $fallos
