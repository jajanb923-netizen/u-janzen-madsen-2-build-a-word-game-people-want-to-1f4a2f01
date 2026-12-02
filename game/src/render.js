// Drawing only: the world's state and the current screen in, pixels out. The 1280x720 playfield
// is scaled to fit the window and centred, the margin filled with the backdrop colour. Flat
// shapes and canvas text for the HUD, the word tiles, the vowel buttons and the panels. Text
// that holds a number is rebuilt only when the number changes, so a frame allocates nothing
// except the wrapped clue lines.

import { FIELD, FONT, PALETTE, POINTS_PER_LETTER, PURSE, STREAK_BONUS, TIME_BONUS_PER_SECOND, VOWELS, WORDS_PER_ROUND, WORD_SECONDS, WRONG_POINTS } from './config.js';
import { isVowel } from './vowels.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

/** Word tiles: gap between tiles, and the tallest a tile may be. */
const TILE = { gap: 12, height: 104, maxWidth: 92 };
/** Vowel buttons: size, gap, and where their row sits. */
const BUTTON = { size: 96, gap: 18, y: 420 };
const FEEDBACK_Y = 566;
const DOTS_Y = 648;

function cachedLabel(prefix) {
  let value = -1;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const scoreLabel = cachedLabel('SCORE ');
  const streakLabel = cachedLabel('STREAK ');
  const purseLabel = cachedLabel('PURSE ');
  const fonts = new Map();
  /** The hit regions the pointer taps against, rebuilt every frame. */
  let layout = { tiles: [], vowels: [] };
  /** The last wrong vowel the renderer saw, and how long its button stays red. */
  let wrongFlash = { vowel: '', left: 0 };

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, weight) {
    const key = `${weight || ''}${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function wrapLines(value, maxWidth, size) {
    context.font = `${size}px ${FONT}`;
    const words = value.split(' ');
    const lines = [];
    let line = '';
    for (const word of words) {
      const next = line === '' ? word : `${line} ${word}`;
      if (context.measureText(next).width > maxWidth && line !== '') {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line !== '') lines.push(line);
    return lines;
  }

  function roundRect(x, y, width, height, radius) {
    context.beginPath();
    context.moveTo(x + radius, y);
    context.arcTo(x + width, y, x + width, y + height, radius);
    context.arcTo(x + width, y + height, x, y + height, radius);
    context.arcTo(x, y + height, x, y, radius);
    context.arcTo(x, y, x + width, y, radius);
    context.closePath();
  }

  function drawBackdrop() {
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Faint stolen vowels drifting in the dark, so the backdrop is never flat.
    context.fillStyle = 'rgba(139, 92, 246, 0.10)';
    context.textAlign = 'center';
    context.textBaseline = 'alphabetic';
    const drift = ['A', 'E', 'I', 'O', 'U'];
    for (let index = 0; index < drift.length; index += 1) {
      text(drift[index], 90 + index * 275, 660, 120, 'rgba(139, 92, 246, 0.10)', 'center', 'bold');
    }
  }

  function drawTimerBar(state) {
    const fraction = Math.max(0, state.timeLeft / WORD_SECONDS);
    const width = FIELD.width - 48;
    context.fillStyle = PALETTE.panel;
    context.fillRect(24, 58, width, 10);
    context.fillStyle = fraction > 0.5 ? PALETTE.green : fraction > 0.25 ? PALETTE.gold : PALETTE.red;
    context.fillRect(24, 58, width * fraction, 10);
  }

  function drawHud(state) {
    context.textBaseline = 'top';
    text(scoreLabel(state.score), 24, 18, 26, PALETTE.text, 'left', 'bold');
    text(`WORD ${Math.min(state.wordIndex + 1, WORDS_PER_ROUND)}/${WORDS_PER_ROUND}`, FIELD.width / 2, 18, 26, PALETTE.text, 'center', 'bold');
    const purse = purseLabel(state.purse);
    text(purse, FIELD.width - 24, 18, 26, PALETTE.gold, 'right', 'bold');
    const purseWidth = context.measureText(purse).width;
    text(state.streak > 1 ? streakLabel(state.streak) : '', FIELD.width - 24 - purseWidth - 30, 18, 26, PALETTE.teal, 'right', 'bold');
    drawTimerBar(state);
  }

  function drawClue(state) {
    const entry = state.word;
    roundRect(140, 84, FIELD.width - 280, 92, 16);
    context.fillStyle = PALETTE.panel;
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.stroke();
    context.textBaseline = 'alphabetic';
    text(`CLUE  ·  ${entry.cat}`, FIELD.width / 2, 116, 20, PALETTE.gold, 'center', 'bold');
    const lines = wrapLines(entry.clue, FIELD.width - 360, 26);
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, 150 + index * 30, 26, PALETTE.text, 'center');
    }
  }

  function tileGeometry(count) {
    const width = Math.min(TILE.maxWidth, (1080 - (count - 1) * TILE.gap) / count);
    const total = count * width + (count - 1) * TILE.gap;
    return { width, x: (FIELD.width - total) / 2, y: 216 };
  }

  function drawTiles(state) {
    const tiles = state.tiles;
    const geo = tileGeometry(tiles.letters.length);
    layout.tiles = [];
    context.textBaseline = 'middle';
    for (let index = 0; index < tiles.letters.length; index += 1) {
      const letter = tiles.letters[index];
      const x = geo.x + index * (geo.width + TILE.gap);
      const y = geo.y;
      const vowelSlot = isVowel(letter);
      const filled = tiles.filled[index];
      const selected = index === state.selected;
      layout.tiles.push({ x, y, width: geo.width, height: TILE.height, index });
      roundRect(x, y, geo.width, TILE.height, 14);
      if (!vowelSlot) {
        context.fillStyle = PALETTE.tile;
        context.fill();
        context.strokeStyle = PALETTE.tileEdge;
        context.lineWidth = 2;
        context.stroke();
        text(letter, x + geo.width / 2, y + TILE.height / 2 + 2, 56, PALETTE.text, 'center', 'bold');
      } else if (filled !== '') {
        context.fillStyle = PALETTE.greenDeep;
        context.fill();
        context.strokeStyle = PALETTE.green;
        context.lineWidth = 3;
        context.stroke();
        text(filled, x + geo.width / 2, y + TILE.height / 2 + 2, 56, PALETTE.text, 'center', 'bold');
      } else {
        context.fillStyle = PALETTE.blank;
        context.fill();
        context.strokeStyle = selected ? PALETTE.gold : PALETTE.blankEdge;
        context.lineWidth = selected ? 4 : 2;
        if (selected) context.setLineDash([10, 6]);
        context.stroke();
        context.setLineDash([]);
        text('?', x + geo.width / 2, y + TILE.height / 2 + 2, 44, selected ? PALETTE.gold : PALETTE.muted, 'center', 'bold');
      }
    }
    if (state.selected >= 0) {
      const x = geo.x + state.selected * (geo.width + TILE.gap);
      context.fillStyle = PALETTE.gold;
      context.beginPath();
      context.moveTo(x + geo.width / 2 - 12, geo.y + TILE.height + 14);
      context.lineTo(x + geo.width / 2 + 12, geo.y + TILE.height + 14);
      context.lineTo(x + geo.width / 2, geo.y + TILE.height + 30);
      context.closePath();
      context.fill();
    }
  }

  function drawVowelButtons(state) {
    const total = VOWELS.length * BUTTON.size + (VOWELS.length - 1) * BUTTON.gap;
    const startX = (FIELD.width - total) / 2;
    layout.vowels = [];
    context.textBaseline = 'middle';
    for (let index = 0; index < VOWELS.length; index += 1) {
      const letter = VOWELS[index];
      const x = startX + index * (BUTTON.size + BUTTON.gap);
      const y = BUTTON.y;
      layout.vowels.push({ x, y, width: BUTTON.size, height: BUTTON.size, letter });
      const flashing = wrongFlash.vowel === letter && wrongFlash.left > 0;
      roundRect(x, y, BUTTON.size, BUTTON.size, 20);
      context.fillStyle = flashing ? PALETTE.redDeep : PALETTE.panel;
      context.fill();
      context.strokeStyle = flashing ? PALETTE.red : PALETTE.panelEdge;
      context.lineWidth = flashing ? 3 : 2;
      context.stroke();
      text(letter, x + BUTTON.size / 2, y + BUTTON.size / 2 - 8, 52, flashing ? PALETTE.text : PALETTE.gold, 'center', 'bold');
      text('−1', x + BUTTON.size / 2, y + BUTTON.size - 22, 18, PALETTE.muted, 'center');
    }
  }

  function drawFeedback(state) {
    context.textBaseline = 'alphabetic';
    if (state.lastFeedback === 'wrong') {
      text(`Wrong vowel — the Thief pockets ${PURSE.wrongCost} vowels and ${WRONG_POINTS} points!`, FIELD.width / 2, FEEDBACK_Y, 24, PALETTE.red, 'center', 'bold');
    } else if (state.lastFeedback === 'right') {
      text('Right! The vowel clicks into place.', FIELD.width / 2, FEEDBACK_Y, 24, PALETTE.green, 'center', 'bold');
    } else if (state.lastFeedback === 'missed') {
      text(`Too slow — the word slipped away: ${state.word.w}`, FIELD.width / 2, FEEDBACK_Y, 24, PALETTE.red, 'center', 'bold');
    } else if (state.caughtPause > 0) {
      text('Word caught! The vowels are yours again.', FIELD.width / 2, FEEDBACK_Y, 24, PALETTE.green, 'center', 'bold');
    } else {
      text('Type a vowel or tap a gold button — the gold blank is waiting.', FIELD.width / 2, FEEDBACK_Y, 24, PALETTE.muted, 'center');
    }
  }

  function drawDots(state) {
    for (let index = 0; index < WORDS_PER_ROUND; index += 1) {
      const x = FIELD.width / 2 + (index - (WORDS_PER_ROUND - 1) / 2) * 30;
      const y = DOTS_Y;
      context.beginPath();
      context.arc(x, y, 8, 0, Math.PI * 2);
      if (index < state.wordIndex) {
        // A finished word: green for caught, red for missed.
        context.fillStyle = state.results[index] === 'caught' ? PALETTE.green : PALETTE.red;
        context.fill();
      } else if (index === state.wordIndex) {
        context.fillStyle = PALETTE.gold;
        context.fill();
      } else {
        context.fillStyle = PALETTE.panel;
        context.fill();
        context.strokeStyle = PALETTE.panelEdge;
        context.lineWidth = 2;
        context.stroke();
      }
    }
  }

  function drawCaughtBanner(state) {
    const letters = state.tiles.letters.length;
    const timeBonus = Math.round(state.timeLeft) * TIME_BONUS_PER_SECOND;
    const streakBonus = state.streak * STREAK_BONUS;
    const base = letters * POINTS_PER_LETTER;
    const panelWidth = 640;
    const x = (FIELD.width - panelWidth) / 2;
    const y = 250;
    roundRect(x, y, panelWidth, 220, 20);
    context.fillStyle = 'rgba(20, 16, 42, 0.94)';
    context.fill();
    context.strokeStyle = PALETTE.green;
    context.lineWidth = 3;
    context.stroke();
    context.textBaseline = 'alphabetic';
    text('WORD CAUGHT!', FIELD.width / 2, y + 58, 40, PALETTE.green, 'center', 'bold');
    text(state.word.w, FIELD.width / 2, y + 116, 44, PALETTE.text, 'center', 'bold');
    text(`+${state.lastPoints}  ·  letters ${base} + time ${timeBonus} + streak ${streakBonus}`, FIELD.width / 2, y + 168, 22, PALETTE.gold, 'center');
  }

  function drawPanel(title, lines, prompt) {
    const width = 780;
    const height = 150 + lines.length * 36;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    roundRect(x, y, width, height, 20);
    context.fillStyle = PALETTE.panel;
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.stroke();
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 66, 44, PALETTE.text, 'center', 'bold');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + 118 + index * 36, 24, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 34, 24, PALETTE.gold, 'center', 'bold');
  }

  const TITLE_LINES = [
    'THE TWIST: the Thief stole every vowel. Win them back, one word at a time.',
    'Read the clue. The consonants stay — the gold blanks are the stolen vowels.',
    'Type a vowel (A E I O U) or tap a vowel button to fill the gold blank.',
    'Right vowel locks in green. Wrong vowel costs 2 from your purse + 5 points.',
    'Catch the word fast for a time bonus. 10 words a round — catch them all!',
    'CONTROLS: A E I O U place a vowel  ·  ← → move between blanks  ·  P pause',
  ];

  /** Paint one frame: the backdrop, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best) {
    if (state.lastFeedback === 'wrong' && wrongFlash.vowel !== state.wrongVowel) {
      wrongFlash = { vowel: state.wrongVowel, left: 0.7 };
    }
    if (wrongFlash.left > 0) wrongFlash.left -= 1 / 60;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawBackdrop();
    if (screen === SCREEN_TITLE) {
      context.textBaseline = 'alphabetic';
      text('VOWEL THIEF', FIELD.width / 2, 108, 84, PALETTE.gold, 'center', 'bold');
      text('The vowels are gone. The words are yours to win back.', FIELD.width / 2, 148, 26, PALETTE.text, 'center');
      const panelY = 178;
      const panelHeight = 60 + TITLE_LINES.length * 36 + 70;
      const panelWidth = 1020;
      const panelX = (FIELD.width - panelWidth) / 2;
      roundRect(panelX, panelY, panelWidth, panelHeight, 20);
      context.fillStyle = PALETTE.panel;
      context.fill();
      context.strokeStyle = PALETTE.panelEdge;
      context.lineWidth = 2;
      context.stroke();
      text('HOW TO PLAY', FIELD.width / 2, panelY + 46, 28, PALETTE.teal, 'center', 'bold');
      for (let index = 0; index < TITLE_LINES.length; index += 1) {
        text(TITLE_LINES[index], FIELD.width / 2, panelY + 92 + index * 36, 23, index === 0 ? PALETTE.gold : PALETTE.text, 'center');
      }
      text(best > 0 ? `Best score ${best}  ·  Press SPACE or click to play` : 'Press SPACE or click to play', FIELD.width / 2, panelY + panelHeight - 26, 24, PALETTE.gold, 'center', 'bold');
      return layout;
    }
    drawHud(state);
    if (screen === SCREEN_OVER) {
      // The round is over: the field behind the panel would only clutter it, so the panel
      // and the progress dots carry the ending on their own.
      const lines = [
        `You caught ${state.caught} of ${WORDS_PER_ROUND} words.`,
        `Score ${state.score}  ·  Best ${best}`,
        `Best streak ${state.bestStreak}  ·  Wrong guesses ${state.wrong}`,
      ];
      drawPanel('Round over', lines, 'Press SPACE or click to play again');
      drawDots(state);
      return layout;
    }
    drawClue(state);
    drawTiles(state);
    drawVowelButtons(state);
    drawFeedback(state);
    drawDots(state);
    if (screen === SCREEN_PAUSED) drawPanel('Paused', ['The thief waits. Your vowels are safe.'], 'Press P to resume');
    else if (state.caughtPause > 0 && state.lastFeedback === 'caught') {
      drawCaughtBanner(state);
    }
    return layout;
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
