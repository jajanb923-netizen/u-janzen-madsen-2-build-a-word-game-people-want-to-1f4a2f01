// The screenshot scenes behind ?shot=start|play|caught|end. Each one plays the real rules
// forward from a fresh round for a fixed script of guesses, so the frame is what a short game
// really looks like and the same seed always gives the same frame. The play scene guesses one
// wrong vowel first, so the red feedback shows; the caught scene solves a word cleanly, so the
// banner shows; the end scene solves every word, so the round-over panel shows.

import { STEP } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/** A wrong vowel for a word: any vowel that is not the one the selected slot needs. */
function wrongVowelFor(world) {
  const state = world.state;
  const wanted = state.tiles.letters[state.selected];
  for (const vowel of ['A', 'E', 'I', 'O', 'U']) if (vowel !== wanted) return vowel;
  return 'A';
}

/** Solve the current word with right guesses only, one step of clock per guess. */
function solveWord(world) {
  const state = world.state;
  while (state.selected >= 0 && state.caughtPause === 0 && !state.over) {
    const wanted = state.tiles.letters[state.selected];
    world.guess(wanted);
    world.step(STEP);
  }
}

/**
 * Set `world` to the named scene (start, play, caught or end; any other name is start) and
 * return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  const state = world.state;
  if (name !== 'play' && name !== 'caught' && name !== 'end') {
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'play') {
    // Reach a word with at least two stolen vowels, so the frame can show a locked-in green
    // vowel, a still-empty blank and a wrong guess at once. Then: one right vowel, one wrong
    // vowel (its button flashes red, the feedback line answers it), and a few seconds off the
    // clock so the timer bar has visibly moved.
    while (state.tiles.slots.length < 2 && !state.over) {
      solveWord(world);
      while (state.caughtPause > 0 && !state.over) world.step(STEP);
    }
    const wanted = state.tiles.letters[state.selected];
    world.guess(wanted);
    world.step(STEP);
    world.guess(wrongVowelFor(world));
    for (let index = 0; index < 3 * 60; index += 1) world.step(STEP);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'caught') {
    solveWord(world);
    // The caught pause is running; step a few frames into the banner, not past it.
    for (let index = 0; index < 12; index += 1) world.step(STEP);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  // End: solve every word, then run the clock out on nothing — the round is over.
  while (!state.over) {
    solveWord(world);
    if (state.over) break;
    while (state.caughtPause > 0 && !state.over) world.step(STEP);
  }
  return { screen: SCREEN_OVER, best: state.score };
}
