// One stolen word: its consonants stay on show, its vowels are blank tiles the player fills.
// A tile is either a consonant (shown from the start) or a vowel slot (blank until the player
// places the right vowel in it). Placing a vowel is checked at once, so every guess answers
// itself: right and it locks in green, wrong and it flashes red and stays blank.

import { VOWELS } from './config.js';

/** The letters the thief can steal: the vowels. Everything else is a consonant. */
export function isVowel(letter) {
  return VOWELS.includes(letter);
}

/**
 * Build the tiles for `word`: one tile per letter, consonants face up, vowels blank.
 * `filled[i]` is the vowel placed in slot i, or '' while it is still blank.
 */
export function createWordTiles(word) {
  const letters = word.split('');
  return {
    word,
    letters,
    filled: letters.map((letter) => (isVowel(letter) ? '' : letter)),
    /** The slots (indexes) that still need a vowel, in word order. */
    slots: letters.map((letter, index) => (isVowel(letter) ? index : -1)).filter((index) => index >= 0),
  };
}

/** The first slot that is still blank, or -1 when the word is whole again. */
export function firstBlankSlot(tiles) {
  for (const index of tiles.slots) if (tiles.filled[index] === '') return index;
  return -1;
}

/** True when every vowel slot holds its letter. */
export function isWhole(tiles) {
  return firstBlankSlot(tiles) === -1;
}

/**
 * Place `vowel` into slot `index`. Returns 'right' (it locks in), 'wrong' (it stays blank)
 * or 'locked' (the slot already holds its vowel). A consonant tile is never a slot.
 */
export function placeVowel(tiles, index, vowel) {
  if (tiles.filled[index] !== '') return 'locked';
  if (tiles.letters[index] !== vowel) return 'wrong';
  tiles.filled[index] = vowel;
  return 'right';
}

/** The skeleton the player sees: consonants shown, vowels as blanks. */
export function skeleton(tiles) {
  return tiles.letters.map((letter, index) => (isVowel(letter) ? (tiles.filled[index] || '_') : letter)).join('');
}
