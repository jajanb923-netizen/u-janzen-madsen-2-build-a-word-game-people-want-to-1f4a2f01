// Keyboard and pointer input. Held keys give nothing here — every press is one guess: typing a
// vowel places it in the selected blank, arrows move the selection between blanks, Space starts
// or restarts, P pauses. One-shot presses are queued as bit flags and taken once by the loop, so
// a press between two frames is never lost and never counted twice. Pointer taps land on the
// renderer's hit regions (word tiles and vowel buttons), which the loop hands in with setLayout.

import { VOWELS } from './config.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;

const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MOVE_LEFT = new Set(['ArrowLeft', 'KeyA']);
const MOVE_RIGHT = new Set(['ArrowRight', 'KeyD', 'Tab']);

export function createInput(canvas) {
  let actions = 0;
  /** Vowel letters typed since the last take, in order. */
  let typed = [];
  /** -1, 0 or 1: a selection move queued by an arrow key. */
  let move = 0;
  /** The renderer's hit regions, in logical playfield coordinates, or null. */
  let layout = null;
  let onTapTile = null;
  let onTapVowel = null;

  /** Convert a pointer event to logical playfield coordinates. */
  function toLogical(event) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = 1280 / rect.width;
    const scaleY = 720 / rect.height;
    return { x: (event.clientX - rect.left) * scaleX, y: (event.clientY - rect.top) * scaleY };
  }

  function hit(point, region) {
    return point.x >= region.x && point.x <= region.x + region.width && point.y >= region.y && point.y <= region.y + region.height;
  }

  window.addEventListener('keydown', (event) => {
    const letter = event.code.startsWith('Key') ? event.code.slice(3) : '';
    if (letter.length === 1 && VOWELS.includes(letter)) {
      if (!event.repeat) typed.push(letter);
    } else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (MOVE_LEFT.has(event.code)) {
      if (!event.repeat) move = -1;
    } else if (MOVE_RIGHT.has(event.code)) {
      if (!event.repeat) move = 1;
    } else return;
    event.preventDefault();
  });
  canvas.addEventListener('pointerdown', (event) => {
    if (layout === null) {
      actions |= ACTION_CONFIRM;
      return;
    }
    const point = toLogical(event);
    for (const tile of layout.tiles) {
      if (hit(point, tile)) {
        if (onTapTile) onTapTile(tile.index);
        return;
      }
    }
    for (const button of layout.vowels) {
      if (hit(point, button)) {
        if (onTapVowel) onTapVowel(button.letter);
        return;
      }
    }
    actions |= ACTION_CONFIRM;
  });

  return {
    /** The hit regions the pointer taps against, from the renderer's last frame. */
    setLayout(next, taps) {
      layout = next;
      onTapTile = taps.onTile;
      onTapVowel = taps.onVowel;
    },
    /** Vowel letters typed since the last call, in order. */
    takeTyped() {
      const taken = typed;
      typed = [];
      return taken;
    },
    /** The queued selection move (-1, 0 or 1), taken once. */
    takeMove() {
      const taken = move;
      move = 0;
      return taken;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
