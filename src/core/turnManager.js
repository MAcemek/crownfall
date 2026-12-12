// Turn state machine (SPEC section 18). Pure: no DOM. The game scene routes all input gating and
// event playback through one instance.
export const STATES = Object.freeze({
  PLAYER_TURN: 'PLAYER_TURN',
  PLAYER_ANIMATION: 'PLAYER_ANIMATION',
  ENEMY_TURN: 'ENEMY_TURN',
  ENEMY_ANIMATION: 'ENEMY_ANIMATION',
  RESOLVING_COMBAT: 'RESOLVING_COMBAT',
  UPGRADE_SELECTION: 'UPGRADE_SELECTION',
  GAME_OVER: 'GAME_OVER',
  PAUSED: 'PAUSED',
});

const S = STATES;

// Allowed transitions (PAUSED is handled by pause()/resume()).
const GRAPH = {
  [S.PLAYER_TURN]: [S.PLAYER_ANIMATION],
  [S.PLAYER_ANIMATION]: [S.ENEMY_TURN, S.RESOLVING_COMBAT],
  [S.ENEMY_TURN]: [S.ENEMY_ANIMATION],
  [S.ENEMY_ANIMATION]: [S.RESOLVING_COMBAT],
  [S.RESOLVING_COMBAT]: [S.PLAYER_TURN, S.UPGRADE_SELECTION, S.GAME_OVER],
  [S.UPGRADE_SELECTION]: [S.PLAYER_TURN],
  [S.GAME_OVER]: [],
  [S.PAUSED]: [],
};

/**
 * createTurnManager({ debug, initial })
 *  - to(next): move along the graph. Illegal -> throws when debug, else returns false.
 *  - pause()/resume(): any state -> PAUSED -> the state it came from.
 *  - canInput(): true only in PLAYER_TURN.
 *  - initial (extension): starting state, e.g. UPGRADE_SELECTION when a save is loaded mid-pact.
 */
export function createTurnManager({ debug = false, initial = S.PLAYER_TURN } = {}) {
  let state = initial;
  let before = null; // state to restore on resume()
  const listeners = [];
  const reject = (msg) => {
    if (debug) throw new Error(msg);
    return false;
  };
  const emit = (from, to) => {
    for (const fn of listeners) fn(to, from);
  };
  return {
    get state() {
      return state;
    },
    get previous() {
      return before;
    },
    get paused() {
      return state === S.PAUSED;
    },
    to(next) {
      if (!Object.values(S).includes(next)) return reject(`unknown state ${next}`);
      if (state === S.PAUSED) return reject(`cannot go to ${next} while PAUSED`);
      if (next === S.PAUSED) return this.pause();
      if (!GRAPH[state].includes(next)) return reject(`illegal transition ${state} -> ${next}`);
      const from = state;
      state = next;
      emit(from, next);
      return true;
    },
    canInput() {
      return state === S.PLAYER_TURN;
    },
    pause() {
      if (state === S.PAUSED) return reject('already PAUSED');
      before = state;
      state = S.PAUSED;
      emit(before, S.PAUSED);
      return true;
    },
    resume() {
      if (state !== S.PAUSED) return reject('not PAUSED');
      const back = before;
      before = null;
      state = back;
      emit(S.PAUSED, back);
      return true;
    },
    /** Force a state (new run / restart). */
    reset(next = S.PLAYER_TURN) {
      state = next;
      before = null;
    },
    onChange(fn) {
      listeners.push(fn);
    },
  };
}
