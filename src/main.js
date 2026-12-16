// Boot: show the loading screen, build the world, then hand over to the game.
import '@fontsource/barlow-condensed/latin-800.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import './styles.css';
import { Game } from './game.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { UI } from './ui.js';
import { MAIN_COURSES, updateStore } from './courses.js';

const MIN_LOADER_MS = 3200;
const $ = (id) => document.getElementById(id);

function setProgress(pct) {
  const v = Math.round(pct);
  $('loaderPct').textContent = `${v}%`;
  $('loaderBar').setAttribute('stroke-dasharray', `${v} 100`);
  document.querySelector('.loader__art').setAttribute('aria-valuenow', String(v));
}

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function showError(err) {
  const msg = err instanceof Error ? err.message : String(err);
  $('loaderPct').textContent = 'This browser could not start the 3D view.';
  $('loaderPct').title = msg;
}

/** The graphics driver dropped us. Browsers refuse an automatic reload here, so ask for a click. */
function recover() {
  updateStore({ gfx: 'LOW' });
  if (document.pointerLockElement) document.exitPointerLock();
  const loader = $('loader');
  loader.removeAttribute('hidden');
  loader.classList.remove('is-done');
  loader.style.cursor = 'pointer';
  $('loaderPct').textContent = 'The graphics driver restarted. Click to fly again on LOW graphics.';
  loader.addEventListener('click', () => window.location.reload(), { once: true });
}

async function boot() {
  const t0 = performance.now();
  setProgress(5);
  const isTouch = window.matchMedia('(pointer: coarse)').matches && 'ontouchstart' in window;
  document.body.classList.toggle('is-touch', isTouch);

  const input = new Input();
  const audio = new Audio();
  let ui = null;
  const game = new Game($('stage'), input, audio, {
    frame: (s) => ui && ui.frame(s),
    checkpoint: (i, n) => ui && ui.onCheckpoint(i, n),
    finish: (t) => ui && ui.onFinish(t),
    event: () => {},
    graphicsLost: () => recover(),
  });

  game.init();
  if (import.meta.env.DEV) window.__game = game; // test hook, not in the build
  ui = new UI(game, audio);
  game.loadCourse(MAIN_COURSES[0]);
  // The game is ready under the loading screen; its buttons already work.
  $('hud').hidden = false;
  setProgress(40);
  await nextFrame();
  // clouds first, a tile per frame, so the progress bar moves and the GPU never stalls
  while (game.sky.progress < 1) {
    game.sky.tick();
    setProgress(40 + game.sky.progress * 40);
    await nextFrame();
  }
  game.warmUp();
  game.start();
  setProgress(85);
  await Promise.race([document.fonts.ready, wait(1200)]);

  if (game.lost) return; // recover() is already showing its message
  const rest = MIN_LOADER_MS - (performance.now() - t0);
  if (rest > 0) await wait(rest);
  setProgress(100);
  await wait(150);

  $('loader').classList.add('is-done');
  setTimeout(() => $('loader').setAttribute('hidden', ''), 700);
  game.playIntro();
  ui.showIntro(MAIN_COURSES[0]);
  ui.renderMenu();
  if (isTouch) input.bindTouch($('joy'), $('joyKnob'), [...document.querySelectorAll('.tbtn')]);

  const unlock = () => audio.unlock();
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
}

boot().catch(showError);
