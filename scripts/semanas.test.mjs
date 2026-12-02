import assert from "node:assert";
import { unirSemana } from "../src/lib/semanas.ts";
const lun = Date.UTC(2026, 10, 30, 14), mie = Date.UTC(2026, 11, 2, 15), antes = Date.UTC(2026, 10, 23, 14);
const r = unirSemana([{ t: antes, o: 1, h: 2, l: 1, c: 2 }, { t: lun, o: 147.3, h: 158, l: 146, c: 156.7, v: 5 }, { t: mie, o: 153.1, h: 154, l: 145, c: 149.4, v: 2 }]);
assert.equal(r.length, 2);
assert.deepEqual(r[1], { t: lun, o: 147.3, h: 158, l: 145, c: 149.4, v: 7 });
assert.equal(unirSemana([{ t: antes, c: 1 }, { t: lun, c: 2 }]).length, 2);
console.log("semanas ok");
