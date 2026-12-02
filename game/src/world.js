// The round's rules and state, with no drawing and no browser in it: the words dealt, the
// vowel purse, the score, the streak, the word clock and the feedback of the last guess.
// step() advances one fixed step and returns what happened as bit flags, so the caller can
// react without the world knowing about screens or sound. Nothing here allocates after
// createWorld returns, except the word list for a fresh round.

import {
  BROKE_PENALTY,
  CAUGHT_PAUSE,
  POINTS_PER_LETTER,
  PURSE,
  STREAK_BONUS,
  TIME_BONUS_PER_SECOND,
  WORDS_PER_ROUND,
  WORD_SECONDS,
  WRONG_POINTS,
} from './config.js';
import { ROUND_LENGTHS, WORDS_BY_LENGTH } from './words.js';
import { createWordTiles, firstBlankSlot, isWhole, placeVowel } from './vowels.js';
import { pickIndex } from './random.js';

export const EVENT_CAUGHT = 1;
export const EVENT_WRONG = 2;
export const EVENT_MISSED = 4;
export const EVENT_OVER = 8;

/** Deal the round's words: one per length band, no word twice, shuffled by `random`. */
function dealWords(random) {
  const used = new Set();
  return ROUND_LENGTHS.map((length) => {
    const pool = WORDS_BY_LENGTH[length].filter((entry) => !used.has(entry.w));
    const entry = pool[pickIndex(random, pool.length)];
    used.add(entry.w);
    return entry;
  });
}

export function createWorld(random) {
  const state = {
    wordIndex: 0,
    word: null,
    tiles: null,
    /** The slot the player's next vowel goes into; -1 when the word is whole. */
    selected: -1,
    /** Seconds left on this word's clock. */
    timeLeft: WORD_SECONDS,
    /** Seconds left of the "word caught" pause before the next word. */
    caughtPause: 0,
    score: 0,
    purse: PURSE.start,
    streak: 0,
    bestStreak: 0,
    caught: 0,
    missed: 0,
    wrong: 0,
    /** The last guess's feedback: 'right' | 'wrong' | 'caught' | 'missed' | ''. */
    lastFeedback: '',
    /** The vowel just guessed wrong, for the red flash on its button. */
    wrongVowel: '',
    /** Points the last caught word paid, shown on its banner. */
    lastPoints: 0,
    /** 'caught' or 'missed' per finished word, in word order; drives the progress dots. */
    results: [],
    /** True once the round's last word has been caught or missed. */
    over: false,
  };

  function dealWord() {
    const entry = state.words[state.wordIndex];
    state.word = entry;
    state.tiles = createWordTiles(entry.w);
    state.selected = firstBlankSlot(state.tiles);
    state.timeLeft = WORD_SECONDS;
    state.caughtPause = 0;
    state.lastFeedback = '';
    state.wrongVowel = '';
  }

  function reset() {
    state.words = dealWords(random);
    state.wordIndex = 0;
    state.score = 0;
    state.purse = PURSE.start;
    state.streak = 0;
    state.bestStreak = 0;
    state.caught = 0;
    state.missed = 0;
    state.wrong = 0;
    state.lastPoints = 0;
    state.results = [];
    state.over = false;
    dealWord();
  }

  function nextWord() {
    state.wordIndex += 1;
    if (state.wordIndex >= WORDS_PER_ROUND) {
      state.over = true;
      state.lastFeedback = '';
      return;
    }
    dealWord();
  }

  function scoreCaughtWord() {
    const letters = state.tiles.letters.length;
    const timeBonus = Math.round(state.timeLeft) * TIME_BONUS_PER_SECOND;
    const streakBonus = state.streak * STREAK_BONUS;
    return letters * POINTS_PER_LETTER + timeBonus + streakBonus;
  }

  /** Spend from the purse for a placed vowel; when it is empty the points pay instead. */
  function payForVowel() {
    if (state.purse >= PURSE.placeCost) state.purse -= PURSE.placeCost;
    else state.score = Math.max(0, state.score - BROKE_PENALTY);
  }

  /**
   * Place `vowel` in the selected slot. Returns EVENT_CAUGHT when the word is whole,
   * EVENT_WRONG on a wrong vowel, 0 on a right one that leaves blanks. A caught word pays
   * its points, refunds vowels to the purse and grows the streak; a wrong vowel costs
   * vowels, points and breaks the streak.
   */
  function guess(vowel) {
    if (state.over || state.caughtPause > 0 || state.selected < 0) return 0;
    const result = placeVowel(state.tiles, state.selected, vowel);
    if (result === 'locked') return 0;
    if (result === 'wrong') {
      state.wrong += 1;
      state.streak = 0;
      state.purse = Math.max(0, state.purse - PURSE.wrongCost);
      state.score = Math.max(0, state.score - WRONG_POINTS);
      state.lastFeedback = 'wrong';
      state.wrongVowel = vowel;
      return EVENT_WRONG;
    }
    payForVowel();
    state.lastFeedback = 'right';
    state.wrongVowel = '';
    if (isWhole(state.tiles)) {
      state.caught += 1;
      state.results[state.wordIndex] = 'caught';
      state.streak += 1;
      state.bestStreak = Math.max(state.bestStreak, state.streak);
      state.lastPoints = scoreCaughtWord();
      state.score += state.lastPoints;
      state.purse = Math.min(PURSE.max, state.purse + PURSE.wordRefund);
      state.lastFeedback = 'caught';
      state.caughtPause = CAUGHT_PAUSE;
      return EVENT_CAUGHT;
    }
    state.selected = firstBlankSlot(state.tiles);
    return 0;
  }

  /** Move the selection to another blank slot: -1 for the previous blank, 1 for the next. */
  function moveSelection(step) {
    if (state.over || state.tiles === null) return;
    const blanks = state.tiles.slots.filter((index) => state.tiles.filled[index] === '');
    if (blanks.length === 0) return;
    const at = blanks.indexOf(state.selected);
    const next = at === -1 ? 0 : (at + step + blanks.length) % blanks.length;
    state.selected = blanks[next];
  }

  /** Tap a tile: a blank slot becomes the selected one. */
  function selectSlot(index) {
    if (state.over || state.tiles === null) return;
    if (state.tiles.slots.includes(index) && state.tiles.filled[index] === '') state.selected = index;
  }

  /** One fixed step: the word clock runs down; at zero the word is missed. */
  function step(dt) {
    let events = 0;
    if (state.over) return events;
    if (state.caughtPause > 0) {
      state.caughtPause -= dt;
      if (state.caughtPause <= 0) nextWord();
      return events;
    }
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      state.missed += 1;
      state.results[state.wordIndex] = 'missed';
      state.streak = 0;
      state.lastFeedback = 'missed';
      state.caughtPause = CAUGHT_PAUSE;
      events |= EVENT_MISSED;
    }
    return events;
  }

  reset();
  return { state, reset, step, guess, moveSelection, selectSlot };
}
