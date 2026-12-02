// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical area;
// the renderer scales it to the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** One round is this many words, in four length bands that get longer as the round goes on. */
export const WORDS_PER_ROUND = 10;
/** Seconds on the clock for each word; the clock refills when a word is caught. */
export const WORD_SECONDS = 25;

/** The vowel purse: what a placed vowel costs, what a wrong guess costs, what a caught word pays back. */
export const PURSE = { start: 12, max: 15, placeCost: 1, wrongCost: 2, wordRefund: 3 };
/** Points lost when the purse is empty and a vowel is placed anyway. */
export const BROKE_PENALTY = 5;
/** Points lost on a wrong vowel guess. */
export const WRONG_POINTS = 5;
/** Points per letter of a caught word, times the streak bonus below. */
export const POINTS_PER_LETTER = 10;
/** Each word in the current streak adds this many bonus points. */
export const STREAK_BONUS = 5;
/** Points per second left on the word clock when the word is caught. */
export const TIME_BONUS_PER_SECOND = 2;
/** How long the "word caught" banner shows before the next word, in seconds. */
export const CAUGHT_PAUSE = 1.4;

/** The five vowels the thief stole; the only letters the player ever places. */
export const VOWELS = ['A', 'E', 'I', 'O', 'U'];

export const PALETTE = {
  backdrop: '#14102a',
  panel: '#221c44',
  panelEdge: '#3a3168',
  tile: '#2e2760',
  tileEdge: '#4a3f8f',
  blank: '#1a1438',
  blankEdge: '#6b5fc7',
  text: '#f5f1e6',
  muted: '#b3abd6',
  gold: '#f2c94c',
  goldDeep: '#c99a1e',
  teal: '#4fc3f7',
  green: '#58d68d',
  greenDeep: '#1e7d46',
  red: '#e5534b',
  redDeep: '#8f2a24',
  mask: '#8b5cf6',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'vowel-thief.best';
