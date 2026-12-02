// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game
// moves between four screens: title, play, paused and game over.
//
// ?seed=N fixes the dealt words. ?shot=start|play|caught|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
// ?selftest=1 runs a scripted full round in the page (start, wrong guess, solve words, restart)
// and writes PASS or FAIL with details into document.title, for headless play-testing.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_CAUGHT, EVENT_MISSED, EVENT_WRONG } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const selftest = params.get('selftest') === '1';
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    const layout = renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else {
      window.__shotReady = true;
      window.__shotLayout = layout;
    }
  }
  requestAnimationFrame(paint);
}

/** A scripted full round in the page: start, one wrong guess, solve every word, restart. */
function runSelftest() {
  const notes = [];
  const check = (name, ok) => notes.push(`${ok ? 'ok' : 'FAIL'}:${name}`);
  try {
    const state = world.state;
    check('title-word-has-blanks', state.tiles.slots.length > 0);
    check('first-word-length-4', state.tiles.letters.length === 4);
    // Start the round: the world is already dealt; a guess is the first move.
    const wanted = state.tiles.letters[state.selected];
    const wrong = ['A', 'E', 'I', 'O', 'U'].find((v) => v !== wanted);
    const purseBefore = state.purse;
    const events = world.guess(wrong);
    check('wrong-guess-flagged', (events & EVENT_WRONG) !== 0);
    check('wrong-costs-purse', state.purse === purseBefore - 2);
    check('wrong-breaks-nothing-yet', state.streak === 0);
    // Solve all ten words with right guesses only, stepping the clock between guesses.
    let caught = 0;
    let guard = 0;
    while (!state.over && guard < 100000) {
      guard += 1;
      if (state.caughtPause > 0) {
        world.step(STEP);
        continue;
      }
      if (state.selected < 0) {
        world.step(STEP);
        continue;
      }
      const next = state.tiles.letters[state.selected];
      const ev = world.guess(next);
      if (ev & EVENT_CAUGHT) caught += 1;
      world.step(STEP);
    }
    check('round-finished', state.over);
    check('ten-words-caught', caught === 10 && state.caught === 10);
    check('no-words-missed', state.missed === 0);
    check('score-positive', state.score > 0);
    check('streak-ten', state.bestStreak === 10);
    check('purse-refunded', state.purse > 0);
    // Restart deals a fresh round.
    world.reset();
    check('restart-fresh', state.wordIndex === 0 && state.score === 0 && state.caught === 0 && !state.over);
    check('restart-new-word', state.tiles.slots.length > 0);
    // No network: every resource the page loaded came from this origin (or from the local
    // files themselves when the page is opened as file://).
    const external = performance.getEntriesByType('resource').filter((entry) => {
      try {
        return new URL(entry.name).protocol !== 'file:' && !entry.name.startsWith(window.location.origin);
      } catch {
        return true;
      }
    });
    check('no-external-resources', external.length === 0);
    const failed = notes.some((note) => note.startsWith('FAIL'));
    document.title = `${failed ? 'SELFTEST FAIL' : 'SELFTEST PASS'} :: ${notes.join(' | ')}`;
  } catch (error) {
    document.title = `SELFTEST FAIL :: exception:${error.message}`;
  }
  window.__shotReady = true;
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce(`Playing. Catch 10 words. ${world.state.purse} vowels in your purse.`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    announce(`Round over. Score ${world.state.score}. Best ${best}.`);
  }

  function handleInput() {
    const actions = input.takeActions();
    const move = input.takeMove();
    if (move !== 0 && screen === SCREEN_PLAY) world.moveSelection(move);
    for (const vowel of input.takeTyped()) {
      if (screen !== SCREEN_PLAY) continue;
      const events = world.guess(vowel);
      if (events & EVENT_CAUGHT) announce(`Word caught! ${world.state.word.w}. Score ${world.state.score}.`);
      else if (events & EVENT_WRONG) announce('Wrong vowel. The thief pockets two vowels.');
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) return;
    const events = world.step(STEP);
    if (events & EVENT_MISSED) announce(`Too slow — the word slipped away: ${world.state.word.w}.`);
    if (world.state.over) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleInput();
    if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    const layout = renderer.draw(world.state, screen, best);
    input.setLayout(layout, {
      onTile: (index) => {
        if (screen === SCREEN_PLAY) world.selectSlot(index);
      },
      onVowel: (letter) => {
        if (screen !== SCREEN_PLAY) return;
        const events = world.guess(letter);
        if (events & EVENT_CAUGHT) announce(`Word caught! ${world.state.word.w}. Score ${world.state.score}.`);
        else if (events & EVENT_WRONG) announce('Wrong vowel. The thief pockets two vowels.');
      },
    });
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Vowel Thief. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (selftest) runSelftest();
else if (shot) runShot(shot);
else runGame();
