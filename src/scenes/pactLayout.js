// Pure layout maths for the pact / sanctuary cards (no canvas), shared by pact.js and the layout test.
// Every boon/burden text block is word-wrapped to the card's inner width with the bitmap font's
// `measure`; the vertical space for each block is reserved from the longest real text, so nothing can
// ever run into the SELECT button.
import { wrapText } from '../gfx/font.js';
import { BOONS, BURDENS } from '../rules/pacts.js';

export const GAP = 4;
export const INSET = 4; // card edge -> content
export const ICON_COL = 16; // 12px icon + 4px gap before the name
export const LINE = 9;
export const CARD_H = 155;
export const BTN_H = 12;
export const BTN_Y = CARD_H - 16; // button top, card-relative
export const CONTENT_BOTTOM = BTN_Y - 3; // last text pixel must be above this

export function cardWidth(n) {
  return Math.min(112, Math.floor((384 - 8 - GAP * (n - 1)) / n));
}
export const innerWidth = (cardW) => cardW - INSET * 2;

const maxLines = (items, pick, w) => Math.max(1, ...Object.values(items).map((u) => wrapText(pick(u), w).length));

/** Reserved line counts (longest real text) for a given inner width. */
export function reserved(iw) {
  return {
    boonName: maxLines(BOONS, (u) => u.name, iw - ICON_COL),
    boonDesc: maxLines(BOONS, (u) => u.desc, iw),
    burdenName: maxLines(BURDENS, (u) => u.name, iw - ICON_COL),
    burdenDesc: maxLines(BURDENS, (u) => u.desc, iw),
  };
}

/** Card-relative y offsets for a card of inner width iw. `bottom` = last pixel row used (pact card). */
export function layout(iw) {
  const r = reserved(iw);
  const nameY = 14;
  const rarityY = Math.max(26, nameY + LINE * r.boonName);
  const descY = rarityY + 10;
  const ownedY = descY + LINE * r.boonDesc;
  const dividerY = ownedY + 10;
  const burdenY = dividerY + 6;
  const burdenDescY = burdenY + Math.max(12, LINE * r.burdenName - 2) + 2;
  const bottom = burdenDescY + LINE * (r.burdenDesc - 1) + 6;
  return { ...r, nameY, rarityY, descY, ownedY, dividerY, burdenY, burdenDescY, bottom };
}
