// @ts-check
// Burst ray marching (SPEC section 5). One function used by previewBurst and step.
import { key, occupancy } from './board.js';
import { deriveStats, BOONS, BURDENS } from './pacts.js';
import { CONFIG } from './config.js';

const r3 = (v) => Math.round(v * 1000) / 1000;
const clamp = (v) => Math.min(8, Math.max(0, v));

function marchRay(occ, ox, oy, ang, range, pierce, bounces) {
  const STEP = CONFIG.weapon.rayStep;
  let dx = Math.cos(ang);
  let dy = Math.sin(ang);
  let px = ox;
  let py = oy;
  const pts = [[r3(ox), r3(oy)]];
  const hits = [];
  const seen = new Set();
  let bounced = 0;
  let ended = false;
  const steps = Math.round(range / STEP);
  for (let s = 0; s < steps; s++) {
    let nx = px + dx * STEP;
    let ny = py + dy * STEP;
    if (nx < 0 || nx >= 8 || ny < 0 || ny >= 8) {
      if (bounced < bounces) {
        bounced++;
        pts.push([r3(clamp(nx)), r3(clamp(ny))]);
        if (nx < 0) { nx = -nx; dx = -dx; } else if (nx >= 8) { nx = 16 - nx; dx = -dx; }
        if (ny < 0) { ny = -ny; dy = -dy; } else if (ny >= 8) { ny = 16 - ny; dy = -dy; }
        px = clamp(nx);
        py = clamp(ny);
        if (px >= 8) px = 7.999;
        if (py >= 8) py = 7.999;
        continue;
      }
      ended = true;
      break;
    }
    px = nx;
    py = ny;
    const piece = occ.get(key(Math.floor(px), Math.floor(py)));
    if (piece && !seen.has(piece.id)) {
      seen.add(piece.id);
      hits.push(piece.id);
      if (hits.length >= 1 + pierce) {
        ended = true;
        break;
      }
    }
  }
  pts.push([r3(px), r3(py)]);
  void ended;
  return { pts, hits };
}

// Returns { rays, damage:{id:n}, kills:[id], armored:[id], hitIds:[id] }.
export function computeBurst(run, angle) {
  const st = deriveStats(run);
  const pieces = run.board.pieces;
  const occ = occupancy(pieces);
  const n = st.shards;
  const spread = (st.spreadDeg * Math.PI) / 180;
  const ox = run.player.x + 0.5;
  const oy = run.player.y + 0.5;
  const rays = [];
  const counts = new Map();
  for (let i = 0; i < n; i++) {
    const off = n === 1 ? 0 : (i / (n - 1) - 0.5) * spread;
    const ray = marchRay(occ, ox, oy, angle + off, st.range, st.piercing ? BOONS.piercing.values.pierce : 0, st.ricochet ? BOONS.ricochet.values.bounces : 0);
    rays.push(ray);
    for (const id of ray.hits) counts.set(id, (counts.get(id) || 0) + 1);
  }
  const byId = new Map(pieces.map((p) => [p.id, p]));
  const damage = {};
  const kills = [];
  const armored = [];
  const shielded = [];
  const shieldUp = pieces.some((p) => p.type === 'bastion');
  const hitIds = [...counts.keys()].sort((a, b) => a - b);
  for (const id of hitIds) {
    const p = byId.get(id);
    // plated ignores the first shard(s) before Ember Core's bonus: a lone shard on plating does nothing
    let dmg = counts.get(id) * st.damagePerShard;
    if (st.plated && (p.type === 'rook' || p.type === 'queen')) {
      dmg -= BURDENS.plated.values.shards * st.damagePerShard;
      armored.push(id);
    }
    if (dmg > 0) dmg += st.emberCore;
    if (shieldUp && p.type === 'warden' && dmg > CONFIG.boss.shieldCap) {
      dmg = CONFIG.boss.shieldCap;
      shielded.push(id);
    }
    if (dmg > 0) {
      damage[id] = dmg;
      if (p.hp <= dmg) kills.push(id);
    }
  }
  return { rays, damage, kills, armored, shielded, hitIds };
}

export function previewBurst(run, angle) {
  const { rays, damage, kills } = computeBurst(run, angle);
  return { rays, damage, kills };
}
