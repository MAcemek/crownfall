import test from 'node:test';
import assert from 'node:assert/strict';
import { measure, wrapText } from '../src/gfx/font.js';
import { BOONS, BURDENS } from '../src/rules/pacts.js';
import { cardWidth, innerWidth, layout, reserved, CONTENT_BOTTOM, ICON_COL } from '../src/scenes/pactLayout.js';

for (const n of [3, 4]) {
  test(`pact cards (${n}-card layout): every boon and burden wraps to the inner width and fits the reserved space`, () => {
    const iw = innerWidth(cardWidth(n));
    const r = reserved(iw);
    for (const [kind, table] of [['boon', BOONS], ['burden', BURDENS]]) {
      for (const u of Object.values(table)) {
        const d = wrapText(u.desc, iw);
        for (const l of d) assert.ok(measure(l) <= iw, `${u.id} desc line too wide: "${l}" (${measure(l)} > ${iw})`);
        assert.ok(d.length <= r[kind + 'Desc'], `${u.id} desc has ${d.length} lines, reserved ${r[kind + 'Desc']}`);
        const nm = wrapText(u.name, iw - ICON_COL);
        for (const l of nm) assert.ok(measure(l) <= iw - ICON_COL, `${u.id} name line too wide: "${l}"`);
        assert.ok(nm.length <= r[kind + 'Name'], `${u.id} name has ${nm.length} lines, reserved ${r[kind + 'Name']}`);
      }
    }
    const L = layout(iw);
    assert.ok(L.bottom <= CONTENT_BOTTOM, `reserved content ends at ${L.bottom}, must be <= ${CONTENT_BOTTOM}`);
  });
}
