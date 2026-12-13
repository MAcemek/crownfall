// The game scene: holds the run, animates rule events on a view model, draws board + HUD.
// All input gating and event playback go through the turn manager (SPEC section 18).
import * as R from '../rules/index.js';
import { C, W } from '../gfx/palette.js';
import { drawText, measure, wrapText } from '../gfx/font.js';
import {
  drawSprite, drawSpriteOutline, drawMini, drawIcon, drawBoonIcon, drawCrownSprite, POSE,
} from '../gfx/sprites.js';
import {
  TS, BX, BY, BOARD, boardLayer, drawBackground, drawVignette, Motes, hatchTile, fillTile,
  drawBrackets, dottedLine, panel, bar, divider, onBoard, dim, lightDisc, drawTileX,
} from '../gfx/draw.js';
import { Particles } from '../gfx/particles.js';
import { shake } from '../gfx/shake.js';
import { FX, speedOf, hopMs } from '../gfx/fxConfig.js';
import { Tweens, ease } from '../core/tween.js';
import { input } from '../core/input.js';
import { saveRun, clearRun } from '../core/save.js';
import { createTurnManager, STATES } from '../core/turnManager.js';
import { actionOf, dirVec, codeLabel } from '../core/keys.js';
import {
  RARITY, boonDef, rarityOf, categoryOf, scoreRun, soonThreats, finishRun, isPractice,
  modeOf, bossOf, BOSS_NAME, freshRunLike,
} from '../core/compat.js';
import { TutorialGuide } from './tutorial.js';

const TAU = Math.PI * 2;
const STEP = TAU / 16;
const key = (x, y) => `${x},${y}`;
const RARITY_COL = { common: C.FOG, rare: C.BONE, legendary: C.GOLD };
const ENEMY_EVENTS = new Set(['hazardStrike', 'hazardWarn', 'enemyAttack', 'playerHurt', 'enemyMove', 'promote', 'spawn', 'incoming']);
const BOSS_TYPES = new Set(['regent', 'warden']);
const needsChoice = (phase) => phase === 'pact' || phase === 'sanctuary' || phase === 'crossroads';

function safe(fn, dflt) {
  try {
    return fn();
  } catch (e) {
    return dflt;
  }
}

/** Split a step's events into player events and enemy-phase events at the enemyPhase marker. */
export function splitEvents(events) {
  let idx = events.findIndex((e) => e.t === 'enemyPhase');
  if (idx >= 0) return { player: events.slice(0, idx), enemy: events.slice(idx + 1).filter((e) => e.t !== 'enemyPhase'), hasEnemy: true };
  if (events.some((e) => e.t === 'floorClear' || e.t === 'victory')) return { player: events, enemy: [], hasEnemy: false };
  idx = events.findIndex((e) => ENEMY_EVENTS.has(e.t));
  if (idx >= 0) return { player: events.slice(0, idx), enemy: events.slice(idx), hasEnemy: true };
  return { player: events, enemy: [], hasEnemy: true }; // enemy phase ran but nothing visible happened
}

export class GameScene {
  constructor(app, run, opts = {}) {
    this.app = app;
    this.run = run;
    this.time = 0;
    this.tw = new Tweens();
    this.fx = new Particles();
    this.motes = new Motes();
    this.anim = null;
    this.pending = null;
    this.hover = null;
    this.lastAngle = -Math.PI / 2;
    this.aim = null;
    this.veil = 0;
    this.hurtFlash = 0;
    this.noEmbers = 0;
    this.emberPulse = null;
    this.pop = 0;
    this.invalidFx = null;
    this.pShake = 0;
    this.touch = null;
    this.tipTile = null;
    this.tipIcon = null;
    this.threatToggle = false;
    this.iconRects = [];
    this.death = null;
    this.practice = !!opts.practice;
    this.mode = modeOf(run);
    this.guide = this.mode === 'tutorial' ? new TutorialGuide(this) : null;
    this.recordCtx = { done: false, practice: this.practice, dailyDate: run.dailyDate };
    this.phases = new Map();
    this.pvCache = new Map();
    this.pactOpen = false;
    this.debug = !!opts.debug;
    const initial = needsChoice(run.phase) ? STATES.UPGRADE_SELECTION : run.phase === 'floor' ? STATES.PLAYER_TURN : STATES.GAME_OVER;
    this.tm = createTurnManager({ debug: this.debug, initial });
    this.vm = this.buildVM(run);
    this.refresh();
  }

  get keys() {
    return this.app.settings.keys;
  }

  get sp() {
    return speedOf(this.app.settings);
  }

  get reduced() {
    return !!this.app.settings.reducedEffects;
  }

  /** Scale a duration by the animation speed setting. */
  T(ms) {
    return ms * this.sp;
  }

  // ------------------------------------------------------------ lifecycle
  /** The floor banner text: the boss floor names the boss (regent or warden). */
  floorTitle(run) {
    const name = run.floor === 13 ? BOSS_NAME[bossOf(run)] : run.board.formation;
    return `FLOOR ${run.floor} - ${name}`;
  }

  /** The tutorial never touches the single save slot (a real run may be waiting in it). */
  persist(run) {
    if (this.mode !== 'tutorial') saveRun(run);
  }

  enter() {
    this.app.music.play(this.run.floor === 13 ? 'regent' : 'court');
    if (this.run.phase === 'pact' || this.run.phase === 'sanctuary') {
      this.openPact();
    } else if (this.run.phase === 'crossroads') {
      this.openCrossroads();
    } else if (this.run.phase === 'floor') {
      this.persist(this.run); // a fresh run is continuable from turn 0
      if (this.guide) this.guide.adjust(this.run);
      else this.banner(this.floorTitle(this.run));
      this.introFade();
    }
  }

  resume() {
    this.app.music.play(this.run.floor === 13 ? 'regent' : 'court');
  }

  // ------------------------------------------------------------ view model
  phaseOf(id) {
    let p = this.phases.get(id);
    if (p === undefined) {
      p = (id * 0.6180339887) % 1;
      this.phases.set(id, p);
    }
    return p;
  }

  makeEnt(p, alpha = 1) {
    return {
      id: p.id, type: p.type, x: p.x, y: p.y, hp: p.hp, maxHp: p.maxHp, cd: p.cd, cdMax: p.cdMax,
      hz: 0, sx: 1, sy: 1, lx: 0, ly: 0, lean: 0, flash: 0, flashColor: C.WHITE, alpha, phase: this.phaseOf(p.id),
    };
  }

  buildVM(run) {
    const ents = new Map();
    for (const p of run.board.pieces) ents.set(p.id, this.makeEnt(p));
    const old = this.vm && this.vm.player;
    return {
      ents,
      player: {
        id: 'player', type: 'player', x: run.player.x, y: run.player.y, hz: 0, sx: 1, sy: 1, lx: 0, ly: 0, lean: 0,
        flash: 0, flashColor: C.WHITE, alpha: 1, phase: 0.35, hidden: false,
        face: old ? old.face : 1, pose: POSE.idle0, poseTimer: 0,
      },
      hud: { hp: run.player.hp, embers: run.player.embers, ward: run.player.ward },
      warns: run.board.hazards.filter((h) => h.armed).map((h) => ({ axis: h.axis, index: h.index })),
      incomings: [run.board.incoming, ...(run.board.incomingMore || [])].filter(Boolean).map((g) => ({ ...g })),
      incoming: run.board.incoming ? { ...run.board.incoming } : null,
    };
  }

  introFade() {
    let i = 0;
    for (const e of this.vm.ents.values()) {
      e.alpha = 0;
      this.tw.to(e, { alpha: 1 }, 320, ease.outQuad, { delay: 80 + i++ * 45 });
    }
  }

  refresh() {
    const run = this.run;
    this.pvCache.clear();
    this.moveHurt = new Map();
    if (run.phase !== 'floor') {
      this.threatNow = {};
      this.threatAll = {};
      this.threatSoon = null;
      this.legal = new Map();
      return;
    }
    this.threatNow = safe(() => R.threats(run).tiles, {});
    this.threatAll = safe(() => R.threats(run, { all: true }).tiles, {});
    this.threatSoon = soonThreats(run);
    this.legal = new Map();
    for (const m of safe(() => R.legalMoves(run), [])) this.legal.set(key(m.x, m.y), m);
  }

  get fog() {
    return this.run.burdens.includes('fog');
  }

  setPose(P, pose, ms) {
    P.pose = pose;
    P.poseTimer = ms;
  }

  // ------------------------------------------------------------ acting
  /** Queue at most one intent while the court is animating; drop everything else. */
  later(fn) {
    const s = this.tm.state;
    if (s === STATES.PLAYER_ANIMATION || s === STATES.ENEMY_TURN || s === STATES.ENEMY_ANIMATION || s === STATES.RESOLVING_COMBAT) this.pending = fn;
  }

  act(action) {
    if (!this.tm.canInput() || this.run.phase !== 'floor') return false;
    if (!safe(() => R.canAct(this.run, action), false)) {
      this.deny(action);
      return false;
    }
    this.aim = null;
    this.tipTile = null;
    this.begin(R.step(this.run, action), 'player');
    return true;
  }

  deny(action) {
    if (action.type === 'burst' && this.run.player.embers < 1) this.emptyFeedback();
    else this.app.audio.sfx('deny');
  }

  emptyFeedback() {
    this.noEmbers = 900;
    this.app.audio.sfx('emptyClick');
  }

  /** Red X on a tile (or the King's tile edge) + a 2px King shake. Consumes nothing. */
  invalidMove(tx, ty, dir) {
    this.invalidFx = { tx, ty, dir, t: 0 };
    this.pShake = 220;
    this.app.audio.sfx('invalid');
  }

  begin(res, mode) {
    // persist at action time (not after the animation) so quitting mid-animation can never undo the result
    if (res.run.phase === 'dead' || res.run.phase === 'won') finishRun(this.app, res.run, clearRun, this.recordCtx);
    else this.persist(res.run);
    if (this.guide) this.guide.queue(res.events);
    this.hover = null;
    this.pending = null;
    const sp = splitEvents(res.events);
    if (mode === 'player') {
      this.tm.to(STATES.PLAYER_ANIMATION);
      this.anim = { mode, stage: 'player', queue: sp.player.slice(), enemy: sp.enemy, hasEnemy: sp.hasEnemy, wait: 0, next: res.run };
    } else {
      this.anim = { mode, stage: 'player', queue: res.events.slice(), enemy: [], hasEnemy: false, wait: 0, next: res.run };
    }
  }

  runAnim(dt) {
    const a = this.anim;
    if (!a) return;
    a.wait -= dt;
    if (a.wait < -60) a.wait = -60;
    while (a.wait <= 0 && a.queue.length) {
      const ev = a.queue.shift();
      a.wait += this.playEvent(ev, a) || 0;
    }
    if (a.queue.length || a.wait > 0 || this.tw.active > 0) return;
    if (a.mode === 'player' && a.stage === 'player' && a.hasEnemy) {
      this.tm.to(STATES.ENEMY_TURN);
      a.stage = 'beat';
      a.wait = this.T(FX.enemyBeat);
      return;
    }
    if (a.stage === 'beat') {
      this.tm.to(STATES.ENEMY_ANIMATION);
      a.stage = 'enemy';
      a.queue = a.enemy.slice();
      return;
    }
    this.resolve();
  }

  /** RESOLVING_COMBAT: snap to the authoritative run and route onwards. */
  resolve() {
    const a = this.anim;
    const next = a.next;
    this.anim = null;
    if (a.mode === 'player') this.tm.to(STATES.RESOLVING_COMBAT);
    this.run = next;
    this.vm = this.buildVM(next);
    this.refresh();
    this.pvCache.clear();
    if (this.guide) this.guide.commit(next);
    if (next.phase === 'dead' || next.phase === 'won') {
      if (a.mode === 'player') this.tm.to(STATES.GAME_OVER);
      this.endRun(next);
      return;
    }
    this.app.music.play(next.floor === 13 ? 'regent' : 'court');
    if (next.phase === 'pact' || next.phase === 'sanctuary') {
      if (a.mode === 'player') this.tm.to(STATES.UPGRADE_SELECTION);
      this.openPact();
      return;
    }
    if (next.phase === 'crossroads') {
      if (a.mode === 'player') this.tm.to(STATES.UPGRADE_SELECTION);
      this.openCrossroads();
      return;
    }
    this.tm.to(STATES.PLAYER_TURN);
    if (this.pending) {
      const f = this.pending;
      this.pending = null;
      f();
    }
  }

  openPact() {
    if (this.pactOpen) return;
    this.pactOpen = true;
    this.pending = null;
    this.app.push(
      this.app.make.pact(this.app, {
        run: this.run,
        onPause: () => this.openPause(),
        onReroll: (action) => {
          const res = R.step(this.run, action);
          this.run = res.run;
          this.persist(this.run);
          return this.run;
        },
        onPick: (action) => {
          this.pactOpen = false;
          this.begin(R.step(this.run, action), 'upgrade');
        },
      })
    );
  }

  /** The crossroads scene (SPEC section 20): same hand-off as the pact; the choice is saved before the result text plays. */
  openCrossroads() {
    if (this.pactOpen) return;
    this.pactOpen = true;
    this.pending = null;
    this.app.push(
      this.app.make.crossroads(this.app, {
        run: this.run,
        onPause: () => this.openPause(),
        onPick: (action) => {
          const res = R.step(this.run, action);
          if (res && res.events && res.events.length) this.persist(res.run);
          return res;
        },
        onDone: (res) => {
          this.pactOpen = false;
          this.begin(res, 'upgrade');
        },
      })
    );
  }

  openPause() {
    if (this.tm.paused) return;
    this.tm.pause();
    this.aim = null;
    this.app.push(
      this.app.make.pause(this.app, {
        onResume: () => this.tm.resume(),
        onRestart: () => this.restart(),
        run: this.run,
      })
    );
  }

  /** Pause > RESTART: record this run as a death (meta + score), then a fresh run. */
  restart() {
    const app = this.app;
    finishRun(app, { ...this.run, phase: 'dead' }, clearRun, this.recordCtx);
    // restarting keeps the mode: tutorial restarts the tutorial, a daily restarts the day's course (practice now)
    const run = freshRunLike(this.run, app.meta);
    app.setRoot(app.make.game(app, { run }));
  }

  endRun(run) {
    const result = finishRun(this.app, run, clearRun, this.recordCtx);
    if (this.guide) {
      this.guide.finish(run.phase === 'won' ? 'won' : 'dead');
      if (run.phase === 'won') {
        this.app.settings.tutorialSeen = true;
        this.app.applySettings();
      }
      return;
    }
    this.app.setRoot(this.app.make.end(this.app, { run, ...result }));
  }

  /** Leave the tutorial (completed or skipped): remember it was seen, back to the title. */
  leaveTutorial() {
    this.app.settings.tutorialSeen = true;
    this.app.applySettings();
    this.app.setRoot(this.app.make.title(this.app));
  }

  // ------------------------------------------------------------ aim mode
  aimTowards(x, y) {
    const P = this.vm.player;
    const px = BX + (P.x + 0.5) * TS;
    const py = BY + (P.y + 0.5) * TS;
    if (Math.hypot(x - px, y - py) < 3) return this.lastAngle;
    this.lastAngle = Math.atan2(y - py, x - px);
    return this.lastAngle;
  }

  startAim(src) {
    if (!this.tm.canInput() || this.run.phase !== 'floor') return false;
    if (this.vm.hud.embers < 1) {
      this.emptyFeedback();
      return false;
    }
    const m = input.mouse;
    let angle = this.lastAngle;
    if (src === 'mouse' && m.inside) angle = this.aimTowards(m.x, m.y);
    this.aim = { angle, src };
    this.face(angle);
    this.app.audio.sfx('aimOn');
    return true;
  }

  cancelAim(quiet) {
    if (!this.aim) return;
    this.aim = null;
    if (!quiet) this.app.audio.sfx('aimCancel');
  }

  face(angle) {
    const c = Math.cos(angle);
    if (Math.abs(c) > 0.2) this.vm.player.face = c > 0 ? 1 : -1;
  }

  fire(angle) {
    const a = angle === undefined ? (this.aim ? this.aim.angle : this.lastAngle) : angle;
    this.lastAngle = a;
    this.face(a);
    this.act({ type: 'burst', angle: a });
  }

  rotateAim(action) {
    const aim = this.aim;
    if (!aim) return;
    const cur = Math.round(aim.angle / STEP) * STEP;
    let a = cur;
    if (action === 'up' || action === 'left') a = cur - STEP;
    else if (action === 'down' || action === 'right') a = cur + STEP;
    else {
      const v = dirVec(action);
      a = Math.atan2(v[1], v[0]);
    }
    aim.angle = Math.atan2(Math.sin(a), Math.cos(a));
    aim.src = 'key';
    this.lastAngle = aim.angle;
    this.face(aim.angle);
    this.app.audio.sfx('uiMove');
  }

  // ------------------------------------------------------------ input
  heldDir() {
    for (const k of input.keys) {
      const a = actionOf(k, this.keys);
      const v = a && dirVec(a);
      if (v) return v;
    }
    return null;
  }

  doDir(dx, dy, shift) {
    if (!this.tm.canInput() || this.run.phase !== 'floor') return;
    if (shift) {
      this.fire(Math.atan2(dy, dx));
      return;
    }
    const p = this.run.player;
    const tx = p.x + dx;
    const ty = p.y + dy;
    if (this.legal.has(key(tx, ty))) {
      if (dx) this.vm.player.face = dx > 0 ? 1 : -1;
      this.act({ type: 'move', x: tx, y: ty });
    } else this.invalidMove(tx, ty, [dx, dy]);
  }

  /** Tutorial end card: Enter / Space / click leaves (or retries after a fall). Returns true when it consumed the input. */
  guideFinal(e) {
    const g = this.guide;
    if (!g || !g.final) return false;
    if (g.t < 500) return true;
    if (e && !(e.code === 'Enter' || e.code === 'Space' || e.code === 'NumpadEnter' || e.code === 'Escape')) return true;
    if (g.final === 'won') this.leaveTutorial();
    else this.app.setRoot(this.app.make.game(this.app, { run: freshRunLike(this.run, this.app.meta) }));
    return true;
  }

  key(e) {
    if (this.guideFinal(e)) return;
    const c = e.code;
    const act = actionOf(c, this.keys);
    if (act === 'pause' || c === 'Escape') {
      if (e.repeat) return;
      if (this.aim) this.cancelAim();
      else this.openPause();
      return;
    }
    if (this.tm.state === STATES.PAUSED || this.run.phase !== 'floor') return;
    const v = act && dirVec(act);
    if (this.aim && this.tm.canInput()) {
      if (v) {
        this.rotateAim(act);
        return;
      }
      if (e.repeat) return;
      if (act === 'fire') this.fire();
      else if (act === 'aim') this.cancelAim();
      else if (act === 'kindle') {
        this.cancelAim(true);
        this.act({ type: 'kindle' });
      }
      return;
    }
    if (e.repeat) return;
    if (!this.tm.canInput()) {
      // drop everything except one buffered intent
      if (act === 'kindle') this.later(() => this.act({ type: 'kindle' }));
      else if (v) this.later(() => this.doDir(v[0], v[1], e.shiftKey));
      return;
    }
    if (act === 'kindle') this.act({ type: 'kindle' });
    else if (act === 'aim') this.startAim('mouse');
    else if (act === 'fire') this.quickFire();
    else if (v) this.doDir(v[0], v[1], e.shiftKey);
    else if (this.debug && c === 'KeyH') {
      const t = this.run.board.pieces.find((p) => p.type === 'regent' || p.type === 'warden' || p.type === 'king');
      if (t) {
        const w = t.type === 'warden';
        t.hp = t.hp > (w ? 18 : 15) ? (w ? 18 : 15) : t.hp > (w ? 8 : 6) ? (w ? 8 : 6) : 1;
        this.vm = this.buildVM(this.run);
        this.refresh();
      }
    } else if (this.debug && c === 'KeyK' && typeof R.debugKillKing === 'function') {
      const res = R.debugKillKing(this.run);
      this.begin(res && res.run ? res : { run: res, events: [] }, 'player');
    }
  }

  /** Quick-fire: Space / right click at the cursor, no aim mode. */
  quickFire() {
    if (!this.tm.canInput()) return;
    if (this.vm.hud.embers < 1) {
      this.emptyFeedback();
      return;
    }
    const m = input.mouse;
    this.fire(m.inside ? this.aimTowards(m.x, m.y) : this.lastAngle);
  }

  // ---- action bar (also the touch controls)
  barButtons() {
    const aiming = !!this.aim;
    const st = safe(() => R.deriveStats(this.run), { maxEmbers: 3, kindleAmount: 2 });
    const emb = this.vm.hud.embers;
    const gain = Math.max(0, Math.min(st.kindleAmount, st.maxEmbers - emb));
    const k = this.keys;
    const list = [];
    if (aiming) list.push({ id: 'fire', label: 'FIRE', key: codeLabel(k.fire), enabled: true, accent: C.EMBER });
    else list.push({ id: 'aim', label: 'BURST', key: codeLabel(k.aim), enabled: emb > 0, sub: `${emb}` });
    list.push({ id: 'kindle', label: 'KINDLE', sub: `+${gain}`, key: codeLabel(k.kindle), enabled: true });
    if (aiming) list.push({ id: 'cancel', label: 'CANCEL', key: 'ESC', enabled: true, accent: C.BLOOD });
    list.push({ id: 'threats', label: 'THREATS', key: codeLabel(k.threats), enabled: true, on: this.threatToggle });
    list.push({ id: 'menu', label: 'MENU', key: 'ESC', enabled: true });
    const n = list.length;
    const gap = 4;
    const total = 352;
    const w = Math.floor((total - gap * (n - 1)) / n);
    const x0 = Math.round((W - (w * n + gap * (n - 1))) / 2);
    list.forEach((b, i) => {
      b.x = x0 + i * (w + gap);
      b.y = 199;
      b.w = w;
      b.h = 16;
    });
    return list;
  }

  barHit(x, y) {
    for (const b of this.barButtons()) if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) return b;
    return null;
  }

  pressBar(b) {
    this.app.audio.sfx('uiMove');
    if (b.id === 'menu') {
      if (this.aim) this.cancelAim(true);
      this.openPause();
      return;
    }
    if (b.id === 'threats') {
      this.threatToggle = !this.threatToggle;
      return;
    }
    if (!this.tm.canInput() || this.run.phase !== 'floor') return;
    if (b.id === 'aim') this.startAim(input.lastType === 'mouse' ? 'mouse' : 'touch');
    else if (b.id === 'fire') this.fire();
    else if (b.id === 'cancel') this.cancelAim();
    else if (b.id === 'kindle') {
      this.cancelAim(true);
      this.act({ type: 'kindle' });
    }
  }

  tileAt(x, y) {
    if (!onBoard(x, y)) return null;
    return { x: Math.floor((x - BX) / TS), y: Math.floor((y - BY) / TS) };
  }

  clickTile(t) {
    const p = this.run.player;
    if (t.x === p.x && t.y === p.y) this.act({ type: 'kindle' });
    else if (this.legal.has(key(t.x, t.y))) {
      const dx = t.x - p.x;
      if (dx) this.vm.player.face = dx > 0 ? 1 : -1;
      this.act({ type: 'move', x: t.x, y: t.y });
    } else this.invalidMove(t.x, t.y, null);
  }

  pieceAt(t) {
    for (const e of this.vm.ents.values()) if (e.x === t.x && e.y === t.y) return e;
    return this.vm.incomings.find((g) => g.x === t.x && g.y === t.y) || null;
  }

  pointer(mx, my, button, info = { type: 'mouse' }) {
    const touch = info.type !== 'mouse';
    this.tipTile = null;
    this.tipIcon = null;
    if (this.guideFinal(null)) return;
    if (this.tm.state === STATES.PAUSED) return;
    if (this.guide && (button === 0 || touch) && this.guide.skipHit(mx, my)) {
      this.app.audio.sfx('uiSelect');
      this.leaveTutorial();
      return;
    }
    if (button === 0 || touch) {
      const b = this.barHit(mx, my);
      if (b) {
        this.pressBar(b);
        return;
      }
      if (touch) {
        const ic = this.iconRects.find((r) => mx >= r.x && mx < r.x + 12 && my >= r.y && my < r.y + 12);
        if (ic) {
          this.tipIcon = ic;
          return;
        }
      }
    }
    if (this.run.phase !== 'floor') return;
    if (touch) {
      if (!this.tm.canInput()) return;
      this.touch = { x: mx, y: my, sx: mx, sy: my, t: 0, moved: false, lp: false, aiming: !!this.aim };
      if (this.aim && onBoard(mx, my)) {
        this.aim.angle = this.aimTowards(mx, my);
        this.aim.src = 'touch';
        this.face(this.aim.angle);
      }
      return;
    }
    if (button === 2) {
      if (this.aim) this.cancelAim();
      else this.quickFire();
      return;
    }
    if (button !== 0) return;
    if (!this.tm.canInput()) return;
    if (this.aim) {
      this.fire(this.aimTowards(mx, my));
      return;
    }
    const t = this.tileAt(mx, my);
    if (t) this.clickTile(t);
  }

  pointermove(mx, my, info) {
    const tc = this.touch;
    if (info && info.type !== 'mouse' && tc) {
      if (Math.hypot(mx - tc.sx, my - tc.sy) > 4) tc.moved = true;
      tc.x = mx;
      tc.y = my;
      if (this.aim && tc.moved) {
        this.aim.angle = this.aimTowards(mx, my);
        this.aim.src = 'touch';
        this.face(this.aim.angle);
      }
    } else if (this.aim && this.aim.src !== 'touch') this.aim.src = 'mouse';
  }

  pointerup(mx, my, button, info) {
    const tc = this.touch;
    if (!info || info.type === 'mouse' || !tc) return;
    this.touch = null;
    if (info.cancel || tc.lp || !this.tm.canInput()) return;
    const t = this.tileAt(tc.sx, tc.sy);
    if (this.aim) {
      if (!tc.moved && t && tc.t < 380) this.fire(this.aimTowards(tc.sx, tc.sy)); // tap the board to fire
      return;
    }
    if (!tc.moved && t) this.clickTile(t);
  }

  // ------------------------------------------------------------ animation helpers
  entCenter(e) {
    return { x: BX + e.x * TS + 10 + e.lx, y: BY + e.y * TS + 8 + e.ly - e.hz };
  }

  hop(e, from, to, dur, h, onFrame) {
    e.x = from.x;
    e.y = from.y;
    this.tw.add({
      dur: Math.max(1, dur),
      update: (k) => {
        e.x = from.x + (to.x - from.x) * k;
        e.y = from.y + (to.y - from.y) * k;
        const air = Math.sin(k * Math.PI);
        const land = k > 0.72 ? Math.sin(((k - 0.72) / 0.28) * Math.PI) : 0;
        e.hz = air * h;
        e.sy = 1 + 0.14 * air - 0.2 * land;
        e.sx = 1 - 0.08 * air + 0.2 * land;
        if (onFrame) onFrame(k);
      },
      done: () => {
        e.x = to.x;
        e.y = to.y;
        e.hz = 0;
        e.sx = 1;
        e.sy = 1;
        if (onFrame) onFrame(1);
      },
    });
  }

  lunge(e, to, dur, onPeak) {
    const dx = (to.x - e.x) * TS * 0.6;
    const dy = (to.y - e.y) * TS * 0.6;
    const len = Math.hypot(dx, dy) || 1;
    const cap = Math.min(1, 44 / len);
    let fired = false;
    this.tw.add({
      dur: Math.max(1, dur),
      update: (k) => {
        const f = k < 0.4 ? ease.outCubic(k / 0.4) : 1 - ease.inOutQuad((k - 0.4) / 0.6);
        e.lx = dx * cap * f;
        e.ly = dy * cap * f;
        if (!fired && k >= 0.4) {
          fired = true;
          if (onPeak) onPeak();
        }
      },
      done: () => {
        e.lx = 0;
        e.ly = 0;
      },
    });
  }

  flash(e, color, ms) {
    e.flash = ms;
    e.flashColor = color;
  }

  sparks(x, y, n, color, speed, life) {
    this.fx.sparks(x, y, this.reduced ? Math.ceil(n * 0.4) : n, color, speed, life);
  }

  banner(text, sub) {
    this.fx.add({
      life: 1900,
      draw: (ctx, k) => {
        const env = Math.min(1, k * 8, (1 - k) * 4);
        ctx.globalAlpha = 0.75 * env;
        ctx.fillStyle = C.INK;
        ctx.fillRect(0, 88, W, sub ? 34 : 26);
        ctx.globalAlpha = env;
        ctx.fillStyle = C.ASH;
        ctx.fillRect(0, 88, W, 1);
        ctx.fillRect(0, (sub ? 121 : 113), W, 1);
        const slide = Math.round((1 - Math.min(1, k * 6)) * 12);
        drawText(ctx, text, 192 + slide, 94, C.BONE, { align: 'center', scale: 2, shadow: true });
        if (sub) drawText(ctx, sub, 192 - slide, 111, C.FOG, { align: 'center', shadow: true });
        ctx.globalAlpha = 1;
      },
    });
  }

  /** Returns the ms the event should block for (the longest ray at shardSpeed). */
  burstFx(ev) {
    const p = this.vm.player;
    const cx = BX + (p.x + 0.5) * TS;
    const cy = BY + (p.y + 0.5) * TS;
    const ax = Math.cos(ev.angle);
    const ay = Math.sin(ev.angle);
    this.fx.add({
      life: 170,
      draw: (ctx, k) => {
        const r = 3 + k * 9;
        const fx = Math.round(cx + ax * 8);
        const fy = Math.round(cy + ay * 8);
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = k < 0.35 ? C.WHITE : C.EMBER;
        ctx.fillRect(fx - 1, fy - 1, 3, 3);
        ctx.fillStyle = C.EMBER;
        ctx.fillRect(Math.round(fx - r), fy, Math.round(r * 2) + 1, 1);
        ctx.fillRect(fx, Math.round(fy - r), 1, Math.round(r * 2) + 1);
        ctx.globalAlpha = 1;
      },
    });
    let longest = 0;
    for (const ray of ev.rays) {
      const pts = ray.pts.map(([x, y]) => [BX + x * TS, BY + y * TS]);
      if (pts.length < 2) continue;
      const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const total = cum[cum.length - 1];
      const travel = Math.max(40, (total / TS / FX.shardSpeed) * 1000);
      longest = Math.max(longest, travel);
      const life = this.sp === 0 ? 60 : travel * Math.max(0.5, this.sp) + 70;
      const at = (d) => {
        d = Math.max(0, Math.min(total, d));
        let i = 1;
        while (i < cum.length - 1 && cum[i] < d) i++;
        const seg = cum[i] - cum[i - 1] || 1;
        const f = (d - cum[i - 1]) / seg;
        return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f];
      };
      let sparked = false;
      this.fx.add({
        life,
        draw: (ctx, k) => {
          const trav = Math.min(1, (k * life) / Math.max(1, life - 70));
          const head = trav * total;
          const tail = Math.max(0, head - FX.shardTail);
          const fade = k > 0.85 ? (1 - k) / 0.15 : 1;
          for (let d = tail; d <= head; d += 2) {
            const [x, y] = at(d);
            const f = (d - tail) / Math.max(1, head - tail);
            ctx.globalAlpha = (0.25 + 0.75 * f) * fade;
            ctx.fillStyle = f > 0.85 ? C.WHITE : C.EMBER;
            ctx.fillRect(Math.round(x), Math.round(y), f > 0.6 ? 2 : 1, f > 0.6 ? 2 : 1);
          }
          ctx.globalAlpha = 1;
          if (!sparked && trav >= 1) {
            sparked = true;
            const [x, y] = at(total);
            this.sparks(x, y, 4, C.EMBER, 40, 260);
          }
        },
      });
    }
    return Math.max(FX.burstWait, longest * 0.7);
  }

  kindleFx() {
    const p = this.vm.player;
    this.fx.add({
      life: FX.kindleDur,
      draw: (ctx, k) => {
        const cx = BX + (p.x + 0.5) * TS;
        const cy = BY + (p.y + 0.5) * TS - 2;
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * TAU + k * Math.PI * 3;
          const rad = 18 * (1 - k) + 3;
          const x = cx + Math.cos(a) * rad;
          const y = cy + Math.sin(a) * rad * 0.6 - k * 8;
          ctx.globalAlpha = Math.min(1, (1 - k) * 2);
          ctx.fillStyle = i % 3 === 0 ? C.WHITE : i % 2 ? C.EMBER : C.EMBER_DARK;
          ctx.fillRect(Math.round(x), Math.round(y), 1 + (i % 4 === 0 ? 1 : 0), 1 + (i % 4 === 0 ? 1 : 0));
        }
        ctx.globalAlpha = 1;
      },
    });
  }

  ringFx(cx, cy, color, life = 320, r0 = 6, r1 = 16) {
    this.fx.add({
      life,
      draw: (ctx, k) => {
        const r = r0 + (r1 - r0) * ease.outQuad(k);
        ctx.globalAlpha = (1 - k) * 0.9;
        ctx.fillStyle = color;
        for (let a = 0; a < 28; a++) {
          const t = (a / 28) * TAU;
          ctx.fillRect(Math.round(cx + Math.cos(t) * r), Math.round(cy + Math.sin(t) * r * 0.8), 1, 1);
        }
        ctx.globalAlpha = 1;
      },
    });
  }

  boltFx(axis, index) {
    const pts = [];
    if (axis === 'row') {
      const y = BY + index * TS + 10;
      for (let x = BX - 4; x <= BX + BOARD + 4; x += 7) pts.push([x, y + Math.round((Math.random() - 0.5) * 8)]);
    } else {
      const x = BX + index * TS + 10;
      for (let y = BY - 14; y <= BY + BOARD + 4; y += 7) pts.push([x + Math.round((Math.random() - 0.5) * 8), y]);
    }
    this.fx.add({
      life: 320,
      draw: (ctx, k) => {
        const on = k < 0.2 || (k < 0.7 && Math.random() < 0.7);
        ctx.globalAlpha = (1 - k) * 0.5;
        ctx.fillStyle = C.BLOOD;
        if (axis === 'row') ctx.fillRect(BX, BY + index * TS, BOARD, TS);
        else ctx.fillRect(BX + index * TS, BY, TS, BOARD);
        if (!on) {
          ctx.globalAlpha = 1;
          return;
        }
        for (const [w, col, al] of [[5, C.BLOOD, 0.35], [3, C.BONE, 0.9], [1, C.WHITE, 1]]) {
          ctx.globalAlpha = al * (1 - k * 0.5);
          ctx.fillStyle = col;
          for (let i = 1; i < pts.length; i++) {
            const [x0, y0] = pts[i - 1];
            const [x1, y1] = pts[i];
            const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
            for (let s = 0; s <= n; s++) {
              const f = s / n;
              ctx.fillRect(Math.round(x0 + (x1 - x0) * f - (w >> 1)), Math.round(y0 + (y1 - y0) * f - (w >> 1)), w, w);
            }
          }
        }
        ctx.globalAlpha = 1;
      },
    });
  }

  /** The King's death: hurt, crown topples and rolls, body cracks, then crumbles. */
  startDeath(total) {
    const P = this.vm.player;
    this.death = { t: 0, k: 1200 / total, crown: null, crumbled: false, total };
    this.setPose(P, POSE.hurt, 99999);
  }

  updateDeath(dt) {
    const d = this.death;
    if (!d) return;
    d.t += dt * d.k;
    const P = this.vm.player;
    const ground = BY + P.y * TS + 15 - 3;
    if (d.t >= 250 && !d.crown) {
      const dir = P.face > 0 ? -1 : 1;
      d.crown = { x: BX + (P.x + 0.5) * TS, y: BY + P.y * TS - 4, vx: 34 * dir, vy: -70, rot: 0, rest: false };
      this.app.audio.sfx('kingDeath');
      this.sparks(d.crown.x, d.crown.y + 4, 8, C.GOLD, 50, 420);
    }
    const c = d.crown;
    if (c && !c.rest) {
      const s = (dt * d.k) / 1000;
      c.vy += 420 * s;
      c.x += c.vx * s;
      c.y += c.vy * s;
      c.rot += (c.vx / 6) * s;
      if (c.y > ground) {
        c.y = ground;
        if (Math.abs(c.vy) > 40) {
          c.vy = -c.vy * 0.42;
          c.vx *= 0.75;
          this.sparks(c.x, c.y, 3, C.GOLD, 30, 200);
        } else {
          c.vy = 0;
          c.vx *= 1 - 3.2 * s; // rolling to a stop
          if (Math.abs(c.vx) < 2) c.rest = true;
        }
      }
    }
    if (d.t >= 900 && !d.crumbled) {
      d.crumbled = true;
      P.hidden = true;
      this.fx.crumble('player', BX + P.x * TS + 10, BY + P.y * TS + 15, { frame: POSE.nocrown, delayScale: 3 });
      this.sparks(BX + P.x * TS + 10, BY + P.y * TS + 8, 10, C.BONE, 60, 500);
    }
  }

  // ------------------------------------------------------------ events
  playEvent(ev, a) {
    const T = (ms) => this.T(ms);
    const vm = this.vm;
    const ents = vm.ents;
    const P = vm.player;
    const au = this.app.audio;
    switch (ev.t) {
      case 'playerMove': {
        au.sfx('step');
        const dx = ev.to.x - ev.from.x;
        if (dx) P.face = dx > 0 ? 1 : -1;
        const d = hopMs(Math.hypot(dx, ev.to.y - ev.from.y), FX.playerHopSpeed);
        this.hop(P, ev.from, ev.to, T(d), 5, (k) => {
          P.pose = k < 1 ? (k < 0.5 ? POSE.walkA : POSE.walkB) : POSE.idle0;
          P.poseTimer = k < 1 ? 999 : 0;
        });
        return T(d);
      }
      case 'strike': {
        au.sfx('strike');
        const dx = ev.to.x - P.x;
        if (dx) P.face = dx > 0 ? 1 : -1;
        this.lunge(P, ev.to, T(FX.strikeDur));
        return T(FX.strikeWait);
      }
      case 'burst': {
        this.face(ev.angle);
        const wait = this.burstFx(ev);
        au.sfx('burst');
        shake.add(2, 140);
        this.setPose(P, POSE.recoil, FX.recoil);
        if (!this.reduced) this.pop = 1;
        vm.hud.embers = Math.max(0, vm.hud.embers - 1);
        return T(wait);
      }
      case 'damage': {
        const e = ents.get(ev.id);
        if (e) {
          e.hp = ev.hp;
          this.flash(e, C.WHITE, 140);
          const c = this.entCenter(e);
          this.fx.text('-' + ev.amount, c.x, c.y - 10, C.WHITE);
          this.sparks(c.x, c.y, 6, C.EMBER, 55, 300);
        }
        au.sfx('hit');
        return T(40);
      }
      case 'armor': {
        const e = ents.get(ev.id);
        if (e) {
          const c = this.entCenter(e);
          this.fx.text('ARMOR', c.x, c.y - 10, C.FOG);
          this.ringFx(c.x, c.y, C.FOG, 240, 4, 10);
        }
        au.sfx('ward');
        return T(30);
      }
      case 'stun': {
        const e = ents.get(ev.id);
        if (e) {
          e.cd = ev.cd;
          const c = this.entCenter(e);
          this.fx.text('SLOWED', c.x, c.y - 10, C.EMBER);
        }
        return T(20);
      }
      case 'shielded': {
        // a blow glanced off the Warden's bastion shield: metallic clang + sparks + a flash of plate
        const e = ents.get(ev.id);
        const c = e ? this.entCenter(e) : { x: BX + 4 * TS, y: BY + 10 };
        au.sfx('clang');
        this.sparks(c.x, c.y, 12, C.WHITE, 90, 360);
        this.sparks(c.x, c.y, 8, C.GOLD, 70, 420);
        this.ringFx(c.x, c.y, C.GOLD, 260, 6, 18);
        this.fx.text('SHIELDED', c.x, c.y + 14, C.GOLD, { vy: 8 });
        if (e) this.flash(e, C.GOLD, 110);
        shake.add(2, 120);
        return T(90);
      }
      case 'crossroads':
        return 0;
      case 'kill': {
        const e = ents.get(ev.id);
        const type = e ? e.type : ev.type;
        const ex = e ? e.x : ev.x;
        const ey = e ? e.y : ev.y;
        this.fx.crumble(type, BX + ex * TS + 10, BY + ey * TS + 15);
        this.sparks(BX + ex * TS + 10, BY + ey * TS + 8, 8, C.BONE, 70, 400);
        ents.delete(ev.id);
        au.sfx('kill');
        shake.add(type === 'king' || BOSS_TYPES.has(type) ? 5 : 2, 180);
        return T(70);
      }
      case 'kindle':
        this.kindleFx();
        this.setPose(P, POSE.kindle, FX.kindleDur);
        au.sfx('kindle');
        vm.hud.embers = ev.embers;
        vm.hud.ward = ev.ward;
        return T(FX.kindleWait);
      case 'ember': {
        const gained = ev.embers - vm.hud.embers;
        vm.hud.embers = ev.embers;
        if (gained > 0) {
          // a gained ember is easy to miss: big shadowed popup + the new HUD ember pulses
          this.fx.text('+' + gained, BX + (P.x + 0.5) * TS, BY + P.y * TS - 8, C.EMBER, { scale: 2, life: 1100 });
          this.emberPulse = { from: ev.embers - gained, to: ev.embers, t: 900 };
          this.sparks(BX + (P.x + 0.5) * TS, BY + (P.y + 0.5) * TS, 6, C.EMBER, 50, 450);
        }
        return T(gained > 0 ? 120 : 20);
      }
      case 'heal':
        vm.hud.hp = ev.hp;
        this.fx.text('+' + ev.amount, BX + (P.x + 0.5) * TS, BY + P.y * TS - 6, C.BONE);
        au.sfx('ward');
        return T(60);
      case 'reroll':
        return 0;
      case 'hazardWarn':
        vm.warns.push({ axis: ev.axis, index: ev.index });
        au.sfx('hazardWarn');
        return T(110);
      case 'hazardStrike':
        vm.warns = vm.warns.filter((w) => !(w.axis === ev.axis && w.index === ev.index));
        this.boltFx(ev.axis, ev.index);
        au.sfx('lightning');
        shake.add(4, 220);
        return T(170);
      case 'enemyAttack': {
        const e = ents.get(ev.id);
        if (e) {
          const dx = ev.to.x - e.x;
          const L = dx === 0 ? 0 : dx > 0 ? -3 : 3; // lean back, away from the target
          this.tw.to(e, { lean: L, sy: dx === 0 ? 0.92 : 1 }, T(FX.windup), ease.outQuad);
          this.tw.add({
            dur: 1,
            delay: T(FX.windup),
            done: () => {
              this.lunge(e, ev.to, T(FX.lunge));
              this.tw.to(e, { lean: 0, sy: 1 }, T(FX.lunge * 0.8), ease.outQuad);
            },
          });
        }
        au.sfx('strike');
        return T(FX.windup + FX.enemyAttackWait);
      }
      case 'playerHurt':
        if (ev.blocked) {
          const c = { x: BX + (P.x + 0.5) * TS, y: BY + (P.y + 0.5) * TS };
          this.ringFx(c.x, c.y, C.BONE, 340, 6, 17);
          this.fx.text('WARDED', c.x, c.y - 16, C.BONE);
          vm.hud.ward = false;
          au.sfx('ward');
        } else {
          this.flash(P, C.BLOOD, 260);
          this.setPose(P, POSE.hurt, FX.hurtDur);
          vm.hud.hp = ev.hp;
          if (!this.reduced) this.hurtFlash = 1;
          const c = { x: BX + (P.x + 0.5) * TS, y: BY + P.y * TS };
          this.fx.text('-' + ev.amount, c.x, c.y - 4, C.BLOOD, { scale: 2 });
          this.sparks(c.x, c.y + 8, 8, C.BLOOD, 60, 380);
          shake.add(4, 240);
          au.sfx('playerHurt');
        }
        return T(90);
      case 'enemyMove': {
        const e = ents.get(ev.id);
        const d = hopMs(Math.hypot(ev.to.x - ev.from.x, ev.to.y - ev.from.y), FX.enemyHopSpeed);
        if (e) this.hop(e, ev.from, ev.to, T(d), 4);
        au.sfx('enemyMove');
        return T(d * 1.08);
      }
      case 'promote': {
        const e = ents.get(ev.id);
        const np = a.next.board.pieces.find((p) => p.id === ev.id);
        if (e) {
          if (np) {
            e.type = np.type;
            e.maxHp = np.maxHp;
            e.hp = np.hp;
          }
          this.flash(e, C.WHITE, 280);
          const c = this.entCenter(e);
          this.ringFx(c.x, c.y, C.BONE, 360, 4, 18);
          this.sparks(c.x, c.y, 10, C.BONE, 70, 450);
        }
        au.sfx('promote');
        return T(220);
      }
      case 'incoming':
        if (!vm.incomings.some((g) => g.x === ev.x && g.y === ev.y)) vm.incomings.push({ x: ev.x, y: ev.y, type: ev.type });
        vm.incoming = vm.incomings[0] || null;
        au.sfx('hazardWarn');
        return T(60);
      case 'spawn': {
        const gi = vm.incomings.findIndex((g) => g.x === ev.piece.x && g.y === ev.piece.y);
        vm.incomings.splice(gi >= 0 ? gi : 0, 1);
        vm.incoming = vm.incomings[0] || null;
        const e = this.makeEnt(ev.piece, 0);
        ents.set(e.id, e);
        this.tw.to(e, { alpha: 1 }, T(380), ease.outQuad);
        this.fx.smoke(BX + e.x * TS + 10, BY + e.y * TS + 12, 12, 14);
        au.sfx('spawn');
        return T(120);
      }
      case 'bossPhase':
        if (bossOf(this.run) === 'warden') this.banner(ev.phase === 2 ? 'THE WALL RISES' : 'THE WARDEN HUNTS', 'PHASE ' + ev.phase);
        else this.banner(ev.phase === 2 ? 'LIGHTNING GATHERS' : 'THE REGENT HUNTS', 'PHASE ' + ev.phase);
        shake.add(5, 400);
        au.sfx(bossOf(this.run) === 'warden' ? 'clang' : 'lightning');
        return T(520);
      case 'floorClear': {
        let i = 0;
        for (const [id, e] of [...ents]) {
          const d = i++ * 70;
          this.fx.crumble(e.type, BX + e.x * TS + 10, BY + e.y * TS + 15, { delay: d });
          this.tw.add({ dur: 1, delay: d, done: () => ents.delete(id) });
        }
        this.tw.to(this, { veil: 0.5 }, T(600), ease.inOutQuad, { delay: T(200) });
        this.fx.add({
          life: 700,
          delay: 100,
          draw: (ctx, k) => {
            const y = BY + Math.round(ease.inOutQuad(k) * BOARD);
            ctx.globalAlpha = 0.8 * (1 - k);
            ctx.fillStyle = C.EMBER;
            ctx.fillRect(BX, y, BOARD, 1);
            ctx.globalAlpha = 0.25 * (1 - k);
            ctx.fillRect(BX, Math.max(BY, y - 4), BOARD, 4);
            ctx.globalAlpha = 1;
          },
        });
        au.sfx('floorClear');
        return T(700 + i * 70);
      }
      case 'playerDeath': {
        const total = 600 + 600 * this.sp;
        this.startDeath(total);
        shake.add(6, 400);
        au.sfx('death');
        return total;
      }
      case 'victory':
        au.sfx('victory');
        this.banner(this.mode === 'tutorial' ? 'THE KING FALLS' : bossOf(this.run) === 'warden' ? 'THE WARDEN FALLS' : 'THE REGENT FALLS');
        return T(900);
      case 'newFloor': {
        this.run = a.next;
        this.refresh();
        this.vm = this.buildVM(a.next);
        let i = 0;
        for (const e of this.vm.ents.values()) {
          e.alpha = 0;
          this.tw.to(e, { alpha: 1 }, T(360), ease.outQuad, { delay: T(i++ * 55) });
        }
        this.tw.to(this, { veil: 0 }, T(500), ease.outQuad);
        this.banner(this.floorTitle(a.next));
        au.sfx('spawn');
        return T(450);
      }
      default:
        return 0;
    }
  }

  // ------------------------------------------------------------ update
  update(dt) {
    this.time += dt;
    this.tw.update(dt);
    this.fx.update(dt);
    this.motes.update(dt);
    shake.update(dt);
    if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - dt / 450);
    if (this.noEmbers > 0) this.noEmbers -= dt;
    if (this.emberPulse && (this.emberPulse.t -= dt) <= 0) this.emberPulse = null;
    if (this.pop > 0) this.pop = Math.max(0, this.pop - dt / FX.lightPop);
    if (this.pShake > 0) this.pShake -= dt;
    if (this.invalidFx) {
      this.invalidFx.t += dt;
      if (this.invalidFx.t > FX.invalidDur) this.invalidFx = null;
    }
    const decay = (e) => {
      if (e.flash > 0) e.flash -= dt;
    };
    const P = this.vm.player;
    decay(P);
    if (P.poseTimer > 0 && P.poseTimer < 900) {
      P.poseTimer -= dt;
      if (P.poseTimer <= 0) P.pose = POSE.idle0;
    }
    for (const e of this.vm.ents.values()) decay(e);
    this.updateDeath(dt);
    this.runAnim(dt);
    if (this.guide) this.guide.update(dt);
    const tc = this.touch;
    if (tc) {
      tc.t += dt;
      if (!tc.lp && !tc.moved && tc.t >= 450) {
        const t = this.tileAt(tc.sx, tc.sy);
        if (t && this.pieceAt(t)) {
          tc.lp = true;
          this.tipTile = t; // long-press = tooltip
        }
      }
    }
    const m = input.mouse;
    const canHover = this.tm.canInput() && m.inside && input.lastType === 'mouse';
    this.hover = canHover && onBoard(m.x, m.y) ? { x: Math.floor((m.x - BX) / TS), y: Math.floor((m.y - BY) / TS) } : null;
    if (this.aim && this.aim.src === 'mouse' && m.inside && !this.touch) {
      this.aim.angle = this.aimTowards(m.x, m.y);
      this.face(this.aim.angle);
    }
    if (this.aim && (!this.tm.canInput() || this.run.phase !== 'floor')) this.aim = null;
  }

  // ------------------------------------------------------------ preview helpers
  /** Angle currently previewed: explicit aim mode, or Shift held (shift + direction fires). */
  aimState() {
    if (!this.tm.canInput() || this.run.phase !== 'floor' || this.pactOpen) return null;
    if (this.aim) return { angle: this.aim.angle, explicit: true };
    if (input.shift && this.vm.hud.embers >= 0) {
      const d = this.heldDir();
      if (d) this.lastAngle = Math.atan2(d[1], d[0]);
      else if (input.mouse.inside) this.aimTowards(input.mouse.x, input.mouse.y);
      return { angle: this.lastAngle, explicit: false };
    }
    return null;
  }

  preview(angle) {
    const k = Math.round(angle * 120);
    let pv = this.pvCache.get(k);
    if (!pv) {
      const a = k / 120;
      const burst = safe(() => R.previewBurst(this.run, a), { rays: [], damage: {}, kills: [] });
      const hurt = safe(() => R.previewAction(this.run, { type: 'burst', angle: a }).hurt, 0);
      pv = { burst, hurt };
      this.pvCache.set(k, pv);
    }
    return pv;
  }

  hurtOnMove(x, y) {
    const k = key(x, y);
    let v = this.moveHurt.get(k);
    if (v === undefined) {
      v = safe(() => R.previewAction(this.run, { type: 'move', x, y }).hurt > 0, false);
      this.moveHurt.set(k, v);
    }
    return v;
  }

  threatsHeld() {
    return input.isDown(this.keys.threats) || this.threatToggle || !!this.app.settings.alwaysThreats;
  }

  // ------------------------------------------------------------ drawing
  draw(ctx) {
    drawBackground(ctx, this.motes);
    const sk = shake.offset();
    ctx.save();
    ctx.translate(sk.x, sk.y);
    ctx.drawImage(boardLayer(), 0, 0);
    this.drawLight(ctx);
    this.drawOverlays(ctx);
    this.drawEntities(ctx);
    this.fx.draw(ctx);
    this.drawAimLayer(ctx);
    this.drawInvalid(ctx);
    if (this.veil > 0) {
      ctx.globalAlpha = this.veil;
      ctx.fillStyle = C.INK;
      ctx.fillRect(BX, BY, BOARD, BOARD);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    this.fx.drawTexts(ctx);
    drawVignette(ctx);
    if (this.hurtFlash > 0) dim(ctx, this.hurtFlash * 0.28, C.BLOOD);
    this.drawHud(ctx);
    this.drawActionBar(ctx);
    this.drawTooltip(ctx);
    this.drawHint(ctx);
    if (this.guide) {
      this.guide.drawPrompt(ctx);
      this.guide.drawFinal(ctx);
    }
    if (this.debug) drawText(ctx, `${this.app.fps | 0} FPS ${this.tm.state}`, 4, 182, C.EMBER);
  }

  drawLight(ctx) {
    const P = this.vm.player;
    if (P.hidden || this.run.phase !== 'floor' || this.death) return;
    const L = FX.light;
    const cx = BX + (P.x + 0.5) * TS + P.lx;
    const cy = BY + (P.y + 0.5) * TS + P.ly - P.hz * 0.5;
    const flick = this.reduced ? 0 : Math.sin(this.time / 1000 * L.flickerHz * TAU * 0.5) * L.flickerAmp + Math.sin(this.time / 53) * L.flickerAmp * 0.4;
    const d = lightDisc(L.radius);
    ctx.globalAlpha = Math.max(0.05, L.alpha + flick);
    ctx.drawImage(d, Math.round(cx - L.radius), Math.round(cy - L.radius));
    if (this.pop > 0) {
      const pd = lightDisc(L.popRadius, C.WHITE);
      ctx.globalAlpha = L.popAlpha * this.pop * this.pop;
      ctx.drawImage(pd, Math.round(cx - L.popRadius), Math.round(cy - L.popRadius));
      const ed = lightDisc(L.popRadius, C.EMBER);
      ctx.globalAlpha = L.popAlpha * this.pop;
      ctx.drawImage(ed, Math.round(cx - L.popRadius), Math.round(cy - L.popRadius));
    }
    ctx.globalAlpha = 1;
  }

  drawOverlays(ctx) {
    const t = this.time;
    const hatch = hatchTile(Math.floor(t / 130));
    const calm = this.tm.canInput();
    for (const w of this.vm.warns) {
      for (let i = 0; i < 8; i++) {
        const tx = w.axis === 'row' ? i : w.index;
        const ty = w.axis === 'row' ? w.index : i;
        fillTile(ctx, tx, ty, C.BLOOD, 0.16 + 0.14 * Math.sin(t / 110 + i * 0.5));
        ctx.globalAlpha = 0.55;
        ctx.drawImage(hatch, BX + tx * TS, BY + ty * TS);
        ctx.globalAlpha = 1;
      }
    }
    if (this.run.phase !== 'floor') return;
    // clearer glow under the King
    const P = this.vm.player;
    if (!P.hidden && !this.death) {
      const gx = Math.round(P.x);
      const gy = Math.round(P.y);
      fillTile(ctx, gx, gy, C.EMBER, 0.12 + 0.05 * Math.sin(t / 320));
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = C.EMBER_DARK;
      const x0 = BX + gx * TS;
      const y0 = BY + gy * TS;
      ctx.fillRect(x0, y0, TS, 1);
      ctx.fillRect(x0, y0 + TS - 1, TS, 1);
      ctx.fillRect(x0, y0, 1, TS);
      ctx.fillRect(x0 + TS - 1, y0, 1, TS);
      ctx.globalAlpha = 1;
    }
    if (!calm && !this.anim) return;
    if (this.anim) return;
    const showAll = this.threatsHeld() && !this.fog;
    if (showAll) {
      for (const k of Object.keys(this.threatAll)) {
        const [x, y] = k.split(',').map(Number);
        fillTile(ctx, x, y, C.BLOOD, 0.11);
      }
    }
    if (this.threatSoon) {
      for (const k of Object.keys(this.threatSoon)) {
        if (this.threatNow[k]) continue;
        const [x, y] = k.split(',').map(Number);
        fillTile(ctx, x, y, C.EMBER, 0.13);
      }
    }
    for (const k of Object.keys(this.threatNow)) {
      const [x, y] = k.split(',').map(Number);
      fillTile(ctx, x, y, C.BLOOD, 0.34);
      ctx.globalAlpha = 0.4;
      ctx.drawImage(hatch, BX + x * TS, BY + y * TS);
      ctx.globalAlpha = 1;
    }
    if (!calm) return;
    for (const m of this.legal.values()) {
      const px = BX + m.x * TS;
      const py = BY + m.y * TS;
      if (m.strike) drawBrackets(ctx, px, py, Math.sin(t / 120) > 0 ? C.BLOOD : C.WHITE, 4, 1);
      else if (m.stride) drawBrackets(ctx, px, py, C.GOLD, 3, 1);
      else drawBrackets(ctx, px, py, C.BONE, 3, 1);
    }
    const h = this.hover;
    if (h && this.legal.has(key(h.x, h.y)) && !this.aim) fillTile(ctx, h.x, h.y, C.BONE, 0.1);
  }

  drawInvalid(ctx) {
    const f = this.invalidFx;
    if (!f) return;
    const k = f.t / FX.invalidDur;
    if (f.dir && (f.tx < 0 || f.ty < 0 || f.tx > 7 || f.ty > 7)) {
      // off the board: red bar on the King's tile edge facing that way
      const P = this.vm.player;
      const x0 = BX + P.x * TS;
      const y0 = BY + P.y * TS;
      const [dx, dy] = f.dir;
      ctx.globalAlpha = Math.max(0, 1 - k * k);
      ctx.fillStyle = C.BLOOD;
      if (dx) ctx.fillRect(dx > 0 ? x0 + TS - 2 : x0, y0, 2, TS);
      if (dy) ctx.fillRect(x0, dy > 0 ? y0 + TS - 2 : y0, TS, 2);
      ctx.globalAlpha = 1;
    } else if (f.tx >= 0 && f.ty >= 0 && f.tx < 8 && f.ty < 8) drawTileX(ctx, f.tx, f.ty, k);
  }

  drawEnt(ctx, e, isPlayer) {
    if (e.hidden || e.alpha <= 0) return;
    const tx = BX + e.x * TS;
    const ty = BY + e.y * TS;
    let jx = 0;
    if (isPlayer && this.pShake > 0) jx = Math.floor(this.pShake / 40) % 2 ? 1 : -1; // 2px shake
    if (isPlayer && this.death && this.death.t >= 600 && !this.death.crumbled) jx = Math.floor(this.time / 45) % 2 ? 1 : -1;
    const cx = Math.round(tx + 10 + e.lx) + jx;
    const ground = Math.round(ty + 15 + e.ly);
    const by = ground - Math.round(e.hz);
    let frame = Math.floor(this.time / 560 + e.phase * 2) & 1;
    let flip = false;
    if (isPlayer) {
      flip = e.face < 0;
      if (this.death) frame = this.death.t < 250 ? POSE.hurt : this.death.t < 600 ? POSE.nocrown : POSE.cracked;
      else if (this.aim && this.tm.canInput()) frame = POSE.aim;
      else if (e.poseTimer > 0) frame = e.pose;
    }
    const sw = Math.max(6, 12 - Math.round(e.hz));
    ctx.globalAlpha = 0.4 * e.alpha;
    ctx.fillStyle = C.INK;
    ctx.fillRect(Math.round(tx + 10 - sw / 2), ground - 1, sw, 2);
    ctx.fillRect(Math.round(tx + 10 - sw / 2) + 1, ground - 2, sw - 2, 1);
    ctx.globalAlpha = 1;
    const calm = !this.anim;
    const ready = !isPlayer && e.cd === 1 && calm;
    const o = { frame, alpha: e.alpha, sx: e.sx, sy: e.sy, flip, lean: e.lean };
    if (ready) drawSpriteOutline(ctx, e.type, cx, by, C.BLOOD, { ...o, alpha: (0.45 + 0.25 * Math.sin(this.time / 160)) * e.alpha });
    drawSprite(ctx, e.type, cx, by, { ...o, tint: e.flash > 0 ? e.flashColor : null });
    if (isPlayer && this.vm.hud.ward && !this.death) {
      ctx.globalAlpha = 0.85;
      drawIcon(ctx, 'ward', cx + (flip ? -14 : 6), by - 21 + Math.round(Math.sin(this.time / 250)));
      ctx.globalAlpha = 1;
    }
    if (!isPlayer && calm) {
      const py = Math.round(ty + 16);
      if (e.cd === 1) {
        ctx.globalAlpha = 0.7;
        ctx.fillStyle = C.INK;
        ctx.fillRect(Math.round(tx + 10) - 2, py - 1, 4, 5);
        ctx.globalAlpha = 1;
        ctx.fillStyle = C.BLOOD;
        ctx.fillRect(Math.round(tx + 10) - 1, py, 2, 2);
        ctx.fillRect(Math.round(tx + 10) - 1, py + 3, 2, 1);
      } else if (!this.fog) {
        const n = Math.min(e.cd, 5);
        const w = n * 3 - 1;
        ctx.fillStyle = C.FOG;
        for (let i = 0; i < n; i++) ctx.fillRect(Math.round(tx + 10 - w / 2) + i * 3, py + 1, 2, 2);
      }
    }
  }

  drawGhost(ctx) {
    if (this.run.phase !== 'floor') return;
    for (const g of this.vm.incomings) this.drawGhostAt(ctx, g);
  }

  drawGhostAt(ctx, g) {
    const tx = BX + g.x * TS;
    const ty = BY + g.y * TS;
    const pulse = 0.5 + 0.5 * Math.sin(this.time / 170);
    fillTile(ctx, g.x, g.y, C.BLOOD, 0.14 + 0.12 * pulse);
    const cx = tx + 10;
    const by = ty + 15;
    drawSpriteOutline(ctx, g.type, cx, by, C.BLOOD, { alpha: 0.5 + 0.5 * pulse });
    drawSprite(ctx, g.type, cx, by, { alpha: 0.45 });
    drawBrackets(ctx, tx, ty, pulse > 0.5 ? C.BLOOD : C.BLOOD_DARK, 4, 1);
  }

  drawEntities(ctx) {
    this.drawGhost(ctx);
    const list = [...this.vm.ents.values()].map((e) => ({ e, p: false }));
    list.push({ e: this.vm.player, p: true });
    list.sort((a, b) => a.e.y - b.e.y || a.e.x - b.e.x);
    for (const { e, p } of list) this.drawEnt(ctx, e, p);
    const c = this.death && this.death.crown;
    if (c) drawCrownSprite(ctx, c.x, c.y, c.rot);
  }

  drawAimLayer(ctx) {
    if (this.anim) return;
    const P = this.vm.player;
    const px = BX + (P.x + 0.5) * TS;
    const py = BY + (P.y + 0.5) * TS;
    const h = this.hover;
    if (h && this.legal.has(key(h.x, h.y)) && !this.aim && !input.shift && this.hurtOnMove(h.x, h.y)) {
      drawIcon(ctx, 'skullRed', BX + h.x * TS + 6, BY + h.y * TS - 6 + Math.round(Math.sin(this.time / 140)));
    }
    const aim = this.aimState();
    if (!aim) return;
    const embers = this.vm.hud.embers;
    const march = (this.time / 45) % 4;
    const st = safe(() => R.deriveStats(this.run), { spreadDeg: 40, range: 4 });
    const half = ((st.spreadDeg || 40) / 2) * (Math.PI / 180);
    // the cone edges
    for (const s of [-half, half]) {
      const a = aim.angle + s;
      const len = (st.range || 4) * TS;
      dottedLine(ctx, [[px, py], [px + Math.cos(a) * len, py + Math.sin(a) * len]], C.EMBER_DARK, 6, march);
    }
    if (embers < 1) {
      drawText(ctx, 'NO EMBERS', Math.round(px), Math.round(py) - 22, C.FOG, { align: 'center', shadow: true });
      return;
    }
    const pv = this.preview(aim.angle);
    for (const ray of pv.burst.rays || []) {
      const pts = ray.pts.map(([x, y]) => [BX + x * TS, BY + y * TS]);
      dottedLine(ctx, pts, C.EMBER, 4, march);
    }
    const dmg = pv.burst.damage || {};
    const kills = new Set(pv.burst.kills || []);
    for (const id of Object.keys(dmg)) {
      const e = this.vm.ents.get(Number(id)) || this.vm.ents.get(id);
      if (!e) continue;
      const c = this.entCenter(e);
      drawText(ctx, '-' + dmg[id], c.x - (kills.has(e.id) ? 4 : 0), c.y - 20, C.WHITE, { align: 'center', shadow: true });
      if (kills.has(e.id)) drawIcon(ctx, 'skull', c.x + 2, c.y - 21);
    }
    if (pv.hurt > 0) drawIcon(ctx, 'skullRed', Math.round(px) - 4, Math.round(py) - 28 + Math.round(Math.sin(this.time / 140)));
  }

  // ------------------------------------------------------------ HUD
  drawIconGrid(ctx, ids, x0, y0, perRow, burden) {
    const counts = new Map();
    for (const id of ids) counts.set(id, (counts.get(id) || 0) + 1);
    let i = 0;
    for (const [id, n] of counts) {
      const x = x0 + (i % perRow) * 14;
      const y = y0 + Math.floor(i / perRow) * 14;
      drawBoonIcon(ctx, id, x, y);
      if (n > 1) drawText(ctx, String(n), x + 12, y + 6, C.WHITE, { align: 'right', shadow: true });
      this.iconRects.push({ x, y, id, n, burden });
      i++;
    }
    return Math.ceil(counts.size / perRow) * 14;
  }

  drawHud(ctx) {
    const run = this.run;
    const vm = this.vm;
    const stats = safe(() => R.deriveStats(run), { maxHp: 3, maxEmbers: 3 });
    this.iconRects = [];
    const floorTxt = this.guide ? 'TUTORIAL' : `FLOOR ${run.floor}/13`;
    drawText(ctx, floorTxt, 4, 6, C.BONE, { shadow: true });
    if (this.mode === 'daily') drawText(ctx, 'DAILY', 4 + measure(floorTxt) + 6, 6, C.GOLD, { shadow: true });
    drawText(ctx, this.guide ? '' : run.floor === 13 ? BOSS_NAME[bossOf(run)] : run.board.formation, 192, 6, run.floor === 13 ? C.BLOOD : C.FOG, { align: 'center', shadow: true });
    drawText(ctx, `SCORE ${scoreRun(run).total}`, 380, 6, C.EMBER, { align: 'right', shadow: true });
    ctx.fillStyle = C.SHADOW;
    ctx.fillRect(4, 17, 376, 1);
    ctx.fillStyle = C.DEEP;
    ctx.fillRect(4, 18, 376, 1);

    let y = 24;
    for (let i = 0; i < stats.maxHp; i++) drawIcon(ctx, i < vm.hud.hp ? 'heart' : 'heartEmpty', 4 + i * 9, y);
    y += 10;
    const flashRed = this.noEmbers > 0 && Math.floor(this.noEmbers / 110) % 2 === 0;
    const nEmb = Math.max(stats.maxEmbers, vm.hud.embers);
    for (let i = 0; i < nEmb; i++) {
      const full = i < vm.hud.embers;
      drawIcon(ctx, flashRed ? (full ? 'emberRed' : 'emberRed') : full ? 'ember' : 'emberEmpty', 4 + i * 9, y);
      const ep = this.emberPulse;
      if (ep && i >= ep.from && i < ep.to) {
        const k = ep.t / 900;
        const beat = 0.5 + 0.5 * Math.sin(this.time / 55);
        ctx.globalAlpha = Math.min(1, k * 1.6) * (0.35 + 0.45 * beat);
        ctx.fillStyle = C.EMBER;
        ctx.fillRect(4 + i * 9 - 1, y - 1, 10, 10);
        ctx.globalAlpha = 1;
        drawIcon(ctx, 'ember', 4 + i * 9, y);
      }
    }
    y += 10;
    drawIcon(ctx, 'ward', 4, y, vm.hud.ward ? 1 : 0.3);
    drawText(ctx, vm.hud.ward ? 'WARD READY' : 'NO WARD', 15, y + 1, vm.hud.ward ? C.BONE : C.ASH);
    y += 12;
    if (this.guide) {
      drawMini(ctx, 'pawn', 4, y - 1);
      drawText(ctx, `FOES ${vm.ents.size}`, 15, y, C.BONE);
      drawText(ctx, `TURN ${run.board.turn}`, 62, y, C.FOG);
    } else if (vm.incoming) {
      const blink = Math.floor(this.time / 300) % 2 === 0;
      drawText(ctx, run.floor < 13 ? 'REINFORCEMENT' : 'PAWN WALL', 4, y, blink ? C.BLOOD : C.BONE);
      drawText(ctx, 'NEXT TURN', 4, y + 8, blink ? C.BLOOD : C.BONE);
    } else if (run.floor < 13) {
      drawText(ctx, 'REINFORCEMENTS', 4, y, C.ASH);
      drawText(ctx, `IN ${run.board.reinforceIn}`, 4, y + 8, run.board.reinforceIn <= 2 ? C.BLOOD : C.FOG);
    } else drawText(ctx, bossOf(run) === 'warden' ? 'THE WARDEN HOLDS' : 'COURT IS HOLLOW', 4, y, C.ASH);
    y += 20;
    if (!this.guide) {
      drawMini(ctx, 'pawn', 4, y - 1);
      drawText(ctx, `FOES ${vm.ents.size}`, 15, y, C.BONE);
      drawText(ctx, `TURN ${run.board.turn}`, 4, y + 9, C.FOG);
      y += 22;
      drawText(ctx, 'BOONS', 4, y, C.EMBER_DARK);
      divider(ctx, 4, y + 8, 96, C.DEEP);
      y += 12;
      if (!run.boons.length) drawText(ctx, 'NONE YET', 4, y, C.ASH);
      else this.drawIconGrid(ctx, run.boons, 4, y, 7, false);
    }

    // right panel: roster
    // the objective (king / regent) always leads the roster, even though its piece value is 0
    const rank = (t) => (BOSS_TYPES.has(t) ? 200 : t === 'king' ? 100 : (R.PIECES[t] || {}).value || 0);
    const pieces = [...vm.ents.values()].sort((a, b) => rank(b.type) - rank(a.type) || a.id - b.id);
    let ry = 24;
    drawText(ctx, 'THE COURT', 282, ry, C.EMBER_DARK);
    divider(ctx, 282, ry + 8, 98, C.DEEP);
    ry += 12;
    const maxRows = 10;
    pieces.slice(0, maxRows).forEach((e) => {
      const ready = e.cd === 1;
      if (ready) {
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = C.BLOOD_DARK;
        ctx.fillRect(281, ry - 1, 99, 10);
        ctx.globalAlpha = 1;
      }
      if (BOSS_TYPES.has(e.type)) drawMini(ctx, e.type, 283, ry - 1);
      else drawMini(ctx, e.type, 285, ry + 1);
      bar(ctx, 296, ry + 2, 30, 5, e.hp / Math.max(1, e.maxHp), ready ? C.BLOOD : C.FOG, C.INK);
      drawText(ctx, String(e.hp), 331, ry + 1, ready ? C.BONE : C.ASH);
      if (ready) drawText(ctx, '!', 372, ry + 1, C.BLOOD, { align: 'right' });
      else if (e.type === 'bastion') drawIcon(ctx, 'ward', 370, ry + 1, 0.8);
      else if (!this.fog) {
        const n = Math.min(e.cd, 5);
        ctx.fillStyle = C.FOG;
        for (let i = 0; i < n; i++) ctx.fillRect(379 - (n - i) * 3, ry + 3, 2, 3);
      }
      ry += 10;
    });
    if (pieces.length > maxRows) drawText(ctx, `+${pieces.length - maxRows} MORE`, 282, ry, C.ASH);
    if (!pieces.length) drawText(ctx, 'NONE REMAIN', 282, ry, C.ASH);
    if (run.burdens.length && !this.guide) {
      const by = 150;
      drawText(ctx, 'BURDENS', 282, by, C.BLOOD);
      divider(ctx, 282, by + 8, 98, C.BLOOD_DARK);
      this.drawIconGrid(ctx, run.burdens, 282, by + 12, 7, true);
    }
  }

  drawActionBar(ctx) {
    const m = input.mouse;
    const live = this.tm.canInput() && this.run.phase === 'floor';
    for (const b of this.barButtons()) {
      const hov = m.inside && input.lastType === 'mouse' && m.x >= b.x && m.x < b.x + b.w && m.y >= b.y && m.y < b.y + b.h;
      const off = !b.enabled;
      const dead = !live && b.id !== 'menu' && b.id !== 'threats';
      const border = hov ? C.EMBER : b.on ? C.BONE : off || dead ? C.STONE : b.accent || C.ASH;
      panel(ctx, b.x, b.y, b.w, b.h, { fill: C.SHADOW, alpha: 0.94, border, shadow: false });
      let txt = b.sub ? `${b.label} ${b.sub}` : b.label;
      const col = off || dead ? C.ASH : hov ? C.EMBER : b.accent || (b.on ? C.WHITE : C.BONE);
      const withKey = `${txt} [${b.key}]`;
      if (measure(withKey) <= b.w - 6) txt = withKey;
      drawText(ctx, txt, b.x + Math.round(b.w / 2), b.y + 5, col, { align: 'center' });
    }
  }

  tooltipLines(h) {
    // boon / burden icon tooltip
    const ic = this.tipIcon || (this.iconRects.find((r) => {
      const mm = input.mouse;
      return this.tm.canInput() && mm.inside && input.lastType === 'mouse' && mm.x >= r.x && mm.x < r.x + 12 && mm.y >= r.y && mm.y < r.y + 12;
    }));
    void h;
    return ic || null;
  }

  drawTooltip(ctx) {
    const m = input.mouse;
    const ic = this.tooltipLines();
    if (ic) {
      const def = boonDef(ic.id);
      const rar = ic.burden ? 'common' : rarityOf(def);
      const col = RARITY_COL[rar];
      const rl = (RARITY[rar] && RARITY[rar].label) || rar.toUpperCase();
      const cat = categoryOf(def, ic.burden).toUpperCase();
      const lines = [[def.name + (ic.n > 1 ? ` X${ic.n}` : ''), ic.burden ? C.BLOOD : C.BONE], [`${rl} - ${cat}`, col]];
      for (const l of wrapText(def.desc || '', 112)) lines.push([l, ic.burden ? C.BLOOD : C.EMBER]);
      let w = 0;
      for (const [s] of lines) w = Math.max(w, measure(s));
      w = Math.max(w, 60) + 8 + 16;
      const hgt = Math.max(lines.length * 9 + 5, 22);
      let x = (this.tipIcon ? ic.x : m.x) + 12;
      let y = (this.tipIcon ? ic.y : m.y) + 6;
      if (x + w > 380) x = x - w - 16;
      if (y + hgt > 196) y = 196 - hgt;
      panel(ctx, x, y, w, hgt, { fill: C.SHADOW, alpha: 0.97, border: col });
      drawBoonIcon(ctx, ic.id, x + 4, y + 4);
      lines.forEach(([s, c], i) => drawText(ctx, s, x + 20, y + 4 + i * 9, c));
      return;
    }
    const h = this.tipTile || this.hover;
    if (!h || (this.anim && !this.tipTile)) return;
    const shown = this.pieceAt(h);
    if (!shown) return;
    const ghost = !this.vm.ents.has(shown.id);
    const def = R.PIECES[shown.type] || { name: shown.type, desc: '' };
    const lines = [[def.name, C.BONE]];
    if (ghost) lines.push(['ARRIVES NEXT TURN', C.BLOOD]);
    else {
      lines.push([`HP ${shown.hp}/${shown.maxHp}`, C.FOG]);
      if (shown.type === 'bastion') lines.push(['NEVER ACTS', C.FOG]);
      else if (shown.cd === 1) lines.push(['ACTS NEXT TURN', C.BLOOD]);
      else lines.push([this.fog ? 'ACTS IN ?' : `ACTS IN ${shown.cd}`, C.FOG]);
    }
    for (const l of wrapText(def.desc || '', 112)) lines.push([l, C.ASH]);
    let w = 0;
    for (const [s] of lines) w = Math.max(w, measure(s));
    w += 8;
    const hgt = lines.length * 9 + 5;
    let x = this.tipTile ? BX + h.x * TS + TS : m.x + 10;
    let y = this.tipTile ? BY + h.y * TS : m.y + 8;
    if (x + w > 380) x = (this.tipTile ? BX + h.x * TS : m.x) - w - 6;
    if (y + hgt > 196) y = 196 - hgt;
    panel(ctx, x, y, w, hgt, { fill: C.SHADOW, alpha: 0.96 });
    lines.forEach(([s, c], i) => drawText(ctx, s, x + 4, y + 4 + i * 9, c));
  }

  drawHint(ctx) {
    const run = this.run;
    const k = this.keys;
    let txt = `CLICK: STEP  ${codeLabel(k.aim)}: AIM  ${codeLabel(k.kindle)}: KINDLE  ${codeLabel(k.threats)}: THREATS`;
    let col = C.ASH;
    if (this.noEmbers > 0) {
      txt = `NO EMBERS - KINDLE (${codeLabel(k.kindle)})`;
      col = C.BLOOD;
    } else if (this.pactOpen || run.phase !== 'floor') txt = '';
    else if (!this.tm.canInput()) {
      txt = this.tm.state === STATES.PAUSED ? '' : this.tm.state === STATES.ENEMY_TURN || this.tm.state === STATES.ENEMY_ANIMATION ? 'THE COURT MOVES...' : '';
      col = C.ASH;
    } else if (this.aim) {
      txt = this.vm.hud.embers > 0 && this.aim.src === 'touch' ? 'DRAG TO AIM   FIRE OR CANCEL BELOW' : this.vm.hud.embers > 0 ? `AIM: MOUSE / ARROWS   ${codeLabel(k.fire)} / CLICK: FIRE   ESC: CANCEL` : '';
      col = C.EMBER;
    } else {
      const h = this.hover;
      if (h && this.legal.has(key(h.x, h.y))) {
        const m = this.legal.get(key(h.x, h.y));
        txt = m.strike ? 'CLICK: STRIKE' : m.knight ? 'CLICK: LEAP' : m.stride ? 'CLICK: STRIDE' : 'CLICK: STEP';
        if (this.hurtOnMove(h.x, h.y)) {
          txt += ' - YOU WOULD BE HURT';
          col = C.BLOOD;
        } else col = C.FOG;
      } else if (h && h.x === run.player.x && h.y === run.player.y) {
        txt = 'CLICK: KINDLE (RESTORE EMBERS)';
        col = C.FOG;
      }
    }
    if (txt) drawText(ctx, txt, 192, 191, col, { align: 'center', shadow: true });
  }
}

export function createGame(app, opts) {
  return new GameScene(app, opts.run, { debug: app.params.get('debug') === '1', practice: isPractice(app.params) });
}
