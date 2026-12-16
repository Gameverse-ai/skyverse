// Everything on screen around the 3D view: top bar, course menu, pause panel, pointer, timer.
import { MAIN_COURSES, SAMPLE_COURSES, customCourses, getStore, updateStore, formatTime, recordFinish, addCustomCourse, allCourses } from './courses.js';
import { HERO_ORDER, ROSTER } from './heroes/roster.js';
import { SKY_ORDER } from './skies.js';
import { Minimap } from './minimap.js';

const $ = (id) => document.getElementById(id);
const INTRO_MS = 9000;

/** If someone opens a menu while the loading screen is still up, drop it straight away. */
function revealGame() {
  const loader = $('loader');
  if (loader && !loader.hidden) loader.hidden = true;
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

export class UI {
  constructor(game, audio) {
    this.game = game;
    this.audio = audio;
    this.courseId = 'manhattan';
    this.introTimer = null;
    this.toastTimer = null;
    this.lastPointer = '';
    this.minimap = new Minimap($('minimap'));
    this.mapCity = null;
    this.lockLostAt = -1e9;
    this.wantUnlock = false;
    this.bind();
    this.bindPointerLock();
  }

  // ---------- mouse capture (pointer lock) ----------
  bindPointerLock() {
    this.canvas = this.game.renderer.domElement;
    this.canLock = !document.body.classList.contains('is-touch') && 'requestPointerLock' in this.canvas;
    if (!this.canLock) return;
    this.canvas.addEventListener('click', () => this.capture());
    $('lockHint').addEventListener('click', () => this.capture());
    // Before the mouse is captured, moving it over the game still turns the camera.
    this.canvas.addEventListener('mousemove', (e) => {
      if (this.game.input.locked || this.game.paused || e.buttons) return;
      this.game.input.look.x += e.movementX * 0.0024;
      this.game.input.look.y += e.movementY * 0.0024;
    });
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.canvas;
      this.game.input.locked = locked;
      document.body.classList.toggle('is-locked', locked);
      if (!locked) {
        this.game.input.releaseAll();
        if (!this.wantUnlock && $('pause').hidden && $('finish').hidden) {
          this.lockLostAt = performance.now();
          this.setPaused(true); // Esc frees the mouse and opens the menu
        }
        this.wantUnlock = false;
      }
    });
  }

  capture() {
    if (!this.canLock || this.game.input.locked) return;
    if (!$('pause').hidden || !$('finish').hidden || !$('courseMenu').hidden) return;
    this.audio.unlock();
    try {
      const p = this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch {
      /* the browser refused; the mouse still works by dragging */
    }
  }

  release() {
    if (document.pointerLockElement) {
      this.wantUnlock = true;
      document.exitPointerLock();
    }
  }

  // ---------- setup ----------
  bind() {
    $('pauseBtn').addEventListener('click', () => this.setPaused(true));
    $('resumeBtn').addEventListener('click', () => this.setPaused(false));
    $('restartBtn').addEventListener('click', () => this.restart());
    $('boardBtn').addEventListener('click', () => this.showBoard());
    $('charBtn').addEventListener('click', () => this.showCharacters());
    $('helpLink').addEventListener('click', () => this.showHelp());
    $('backBtn').addEventListener('click', () => this.showMain());
    $('makeBtn').addEventListener('click', () => this.startMaker());
    $('courseBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleMenu();
    });
    document.addEventListener('pointerdown', (e) => {
      if (!$('courseMenu').hidden && !e.target.closest('#courseMenu, #courseBtn')) this.toggleMenu(false);
    });
    $('musicBtn').addEventListener('click', () => this.toggleMusic());
    $('soundTog').addEventListener('click', () => this.setSound(!getStore().sound));
    $('skyTog').addEventListener('click', () => this.cycleSky());
    $('gfxTog').addEventListener('click', () => this.cycleGfx());
    $('fsTog').addEventListener('click', () => this.toggleFullscreen());
    document.addEventListener('fullscreenchange', () => this.syncFullscreen());
    $('finishAgain').addEventListener('click', () => this.restart());
    $('finishCourses').addEventListener('click', () => {
      $('finish').hidden = true;
      this.toggleMenu(true);
    });
    $('makerSave').addEventListener('click', () => this.saveMaker());
    $('makerCancel').addEventListener('click', () => this.cancelMaker());
    window.addEventListener('keydown', (e) => this.onKey(e));
    window.addEventListener('resize', () => this.placeMenu());
    const s = getStore();
    this.setSound(s.sound !== false, true);
    this.applySky(SKY_ORDER.includes(s.sky) ? s.sky : 'SUNSET');
    this.applyGfx(['AUTO', 'HIGH', 'LOW'].includes(s.gfx) ? s.gfx : 'AUTO');
    this.applyHero(ROSTER[s.hero] ? s.hero : 'guard');
  }

  onKey(e) {
    if (e.target instanceof HTMLInputElement) return;
    if (e.repeat) return;
    const paused = !$('pause').hidden;
    switch (e.code) {
      case 'Escape':
        if (performance.now() - this.lockLostAt < 500) break; // that Esc already freed the mouse
        if (!$('courseMenu').hidden) this.toggleMenu(false);
        else if (this.game.maker) this.cancelMaker();
        else this.setPaused(!paused);
        break;
      case 'KeyR':
        this.restart();
        break;
      case 'Tab':
        e.preventDefault();
        if (!paused) this.setPaused(true);
        this.showBoard();
        break;
      case 'KeyF':
        if (!paused) this.game.faceCheckpoint();
        break;
      case 'Digit1':
      case 'Digit2':
      case 'Digit3':
        this.pickHero(HERO_ORDER[Number(e.code.slice(-1)) - 1]);
        break;
      case 'KeyM':
        this.toggleMusic();
        break;
      case 'KeyC':
        if (this.game.maker && !paused) $('makerCount').textContent = `${this.game.dropMakerPoint()} placed`;
        break;
      case 'Enter':
        if (this.game.maker && !paused) this.saveMaker();
        break;
      default:
    }
  }

  // ---------- intro & HUD ----------
  showIntro(course) {
    $('titleName').textContent = course.name;
    $('titleSub').textContent = `${course.points ? course.points.length : course.count} rings to find`;
    $('courseLabel').textContent = course.name;
    document.body.classList.add('has-intro');
    clearTimeout(this.introTimer);
    this.introTimer = setTimeout(() => document.body.classList.remove('has-intro'), INTRO_MS);
  }

  frame(state) {
    const { pointer, run } = state;
    if (this.game.layout && this.mapCity !== this.game.layout) {
      this.mapCity = this.game.layout;
      this.minimap.setCity(this.mapCity);
    }
    this.minimap.draw(state.player, state.yaw, state.target);
    const ptr = $('pointer');
    ptr.classList.toggle('is-done', !pointer);
    if (pointer) {
      $('pointerArrow').style.transform = `rotate(${pointer.angle}rad)`;
      const dir = pointer.dy < -4 ? '↓' : pointer.dy > 4 ? '↑' : '→';
      const txt = `${dir}|${Math.round(pointer.dist)}`;
      if (txt !== this.lastPointer) {
        this.lastPointer = txt;
        $('pointerDir').textContent = dir;
        $('pointerDist').textContent = `${Math.round(pointer.dist)} m`;
      }
    }
    this.showGrab(state.carry);
    const timer = $('timer');
    timer.hidden = !run.started;
    if (run.started) timer.textContent = formatTime(run.time);
  }

  /** Prompt beside the hero: what G (and T) will do right now. */
  showGrab(carry) {
    const key = carry ? `${carry.holding}|${carry.name}` : '';
    if (key === this.lastGrab) return;
    this.lastGrab = key;
    $('grab').hidden = !carry;
    $('tossHint').hidden = !(carry && carry.holding);
    if (carry) $('grabText').textContent = carry.holding ? `Put down ${carry.name}` : `Pick up ${carry.name}`;
  }

  toast(text, ms = 1400) {
    const t = $('toast');
    t.textContent = text;
    t.classList.add('is-on');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => t.classList.remove('is-on'), ms);
  }

  onCheckpoint(i, total) {
    if (i < total) this.toast(`${i} / ${total}`, 900);
  }

  onFinish(time) {
    const { best, isRecord } = recordFinish(this.courseId, time);
    $('finishTime').textContent = formatTime(time);
    $('finishBest').textContent = isRecord ? 'Your fastest yet!' : `Your best: ${formatTime(best)}`;
    $('finish').hidden = false;
    this.release();
    this.renderMenu();
  }

  // ---------- pause ----------
  setPaused(p) {
    if (this.game.maker && p) return this.cancelMaker();
    this.toggleMenu(false);
    $('pause').hidden = !p;
    $('pauseBtn').setAttribute('aria-expanded', String(p));
    document.body.classList.toggle('is-paused', p);
    this.game.setPaused(p || !$('finish').hidden);
    if (!p && $('finish').hidden) this.capture();
    if (p) {
      this.release();
      revealGame();
      this.showMain();
      $('resumeBtn').focus({ preventScroll: true });
    }
    return undefined;
  }

  restart() {
    $('finish').hidden = true;
    if (this.game.maker) this.game.endMaker();
    $('makerBar').hidden = true;
    this.game.loadCourse(this.course());
    this.setPaused(false);
  }

  course() {
    return allCourses().find((c) => c.id === this.courseId) || MAIN_COURSES[0];
  }

  selectCourse(id) {
    this.courseId = id;
    this.toggleMenu(false);
    $('finish').hidden = true;
    this.game.loadCourse(this.course());
    this.setPaused(false);
    this.game.playIntro(true);
    this.showIntro(this.course());
    this.renderMenu();
  }

  showMain() {
    $('pviewMain').hidden = false;
    $('pviewSub').hidden = true;
  }

  showSub(title, body) {
    $('subTitle').textContent = title;
    const host = $('subBody');
    host.replaceChildren(body);
    $('pviewMain').hidden = true;
    $('pviewSub').hidden = false;
    $('backBtn').focus({ preventScroll: true });
  }

  showBoard() {
    const s = getStore();
    const wrap = el('div');
    wrap.append(el('p', 'fine', 'Saved in this browser only.'));
    allCourses().forEach((c) => {
      const row = el('div', 'sub-row');
      const left = el('span', null, c.name);
      const right = el('b', null, formatTime(s.best[c.id]));
      row.append(left, right);
      wrap.append(row);
    });
    this.showSub('Best times', wrap);
  }

  showCharacters() {
    const wrap = el('div', 'heroes');
    HERO_ORDER.forEach((id, i) => {
      const type = ROSTER[id];
      const on = this.heroId === id;
      const b = el('button', `herocard${on ? ' is-active' : ''}`);
      b.setAttribute('aria-pressed', String(on));
      const text = el('span', 'herocard__text');
      text.append(el('b', null, type.name), el('small', null, type.job));
      b.append(el('kbd', null, String(i + 1)), text);
      b.addEventListener('click', () => {
        this.pickHero(id);
        this.showCharacters();
      });
      wrap.append(b);
    });
    const colours = el('div', 'swatches');
    const now = this.suitOf(this.heroId);
    ROSTER[this.heroId].suits.forEach((suit) => {
      const b = el('button', `swatch${now === suit ? ' is-active' : ''}`);
      const dot = el('i');
      dot.style.background = `linear-gradient(135deg, ${suit.suit} 55%, ${suit.cape} 55%)`;
      b.append(dot, document.createTextNode(suit.name));
      b.addEventListener('click', () => {
        updateStore({ suits: { ...getStore().suits, [this.heroId]: suit.id } });
        this.applyHero(this.heroId);
        this.showCharacters();
      });
      colours.append(b);
    });
    wrap.append(colours);
    this.showSub('Pick a hero', wrap);
  }

  /** The saved outfit of a hero (older saves only knew one hero). */
  suitOf(id) {
    const s = getStore();
    const want = (s.suits && s.suits[id]) || (id === 'guard' ? s.suit : null);
    return ROSTER[id].suits.find((x) => x.id === want) || ROSTER[id].suits[0];
  }

  pickHero(id) {
    if (id === this.heroId) return;
    updateStore({ hero: id });
    this.applyHero(id);
    this.toast(ROSTER[id].name, 1200);
  }

  showHelp() {
    const wrap = el('div', 'help');
    [
      'Tap Space (or click) to jump. Sky Guard: hold Space to fly — let go to drop.',
      'While flying, W flies where you look: aim the mouse up to climb, down to swoop. E rises straight up, Q dives.',
      'Stand next to a car or a person and press G to pick them up. You can fly while carrying. G puts them down, T (or right-click) throws where you look.',
      'Hold Shift for super speed — go fast enough and you break the sound barrier. Land hard for a shockwave.',
      'Press 1, 2 or 3 to change hero at any time, or use Change hero in this menu.',
      'Sky Guard flies. With Shift held they burst straight through walls; X punches a hole. At normal speed walls stop them.',
      'Kite swings: jump, then hold Space. Run or swing into a wall and keep W pressed to climb it. X zips along a line to where you look, E reels in. Kite can carry people but not cars, and does not break walls.',
      'Quarry is the strong one: hold Space for giant leaps, again and again even in the air. Hold Shift and charge through buildings, X smashes, Q in the air pounds down through roofs. Cars thrown hard break walls too.',
      'Broken buildings are rebuilt when you restart.',
      'Click the game once and the mouse stays in it, turning the camera as you move it. Esc frees the mouse and opens this menu.',
      'Fly through every glowing ring in order. The arrow points to the next one; F turns you to face it. R restarts.',
    ].forEach((t) => wrap.append(el('p', null, t)));
    this.showSub('How to play', wrap);
  }

  // ---------- toggles ----------
  setSound(on, silent = false) {
    updateStore({ sound: on });
    this.audio.setSound(on);
    $('soundVal').textContent = on ? 'ON' : 'OFF';
    $('soundTog').classList.toggle('tog--off', !on);
    if (!silent) this.audio.unlock();
  }

  toggleMusic() {
    this.audio.unlock();
    const on = !this.audio.musicOn;
    this.audio.setMusic(on);
    $('musicBtn').setAttribute('aria-pressed', String(on));
  }

  cycleSky() {
    const cur = getStore().sky || 'SUNSET';
    const next = SKY_ORDER[(SKY_ORDER.indexOf(cur) + 1) % SKY_ORDER.length];
    updateStore({ sky: next });
    this.applySky(next);
  }

  applySky(name) {
    $('skyVal').textContent = name;
    this.game.setSky(name);
  }

  cycleGfx() {
    const order = ['AUTO', 'HIGH', 'LOW'];
    const next = order[(order.indexOf(getStore().gfx || 'AUTO') + 1) % order.length];
    updateStore({ gfx: next });
    this.applyGfx(next);
  }

  applyGfx(mode) {
    $('gfxVal').textContent = mode;
    this.game.setGfx(mode);
  }

  applyHero(id) {
    this.heroId = id;
    const type = ROSTER[id];
    const suit = this.suitOf(id);
    this.game.setHero(type, suit);
    $('avatar').style.background = `radial-gradient(circle at 50% 36%, ${suit.skin} 0 28%, ${suit.hair} 29% 40%, ${suit.suit} 41% 62%, ${suit.cape} 63%)`;
    const line = (key, text, hot) => {
      const c = el('span', 'ctl');
      c.append(el('kbd', hot ? 'kbd--hot' : null, key), document.createTextNode(text));
      return c;
    };
    $('heroKeys').replaceChildren(...type.keys.map(([key, text]) => line(key, text, key === 'SPACE')));
    document.querySelectorAll('.tbtn').forEach((b) => {
      const label = type.touch[b.dataset.key];
      if (label) b.textContent = label;
    });
  }

  toggleFullscreen() {
    const req = document.documentElement.requestFullscreen;
    if (!req) return this.toast('Fullscreen is not available here');
    const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    Promise.resolve(p).catch(() => this.toast('Fullscreen was blocked'));
    return undefined;
  }

  syncFullscreen() {
    const on = !!document.fullscreenElement;
    $('fsVal').textContent = on ? 'ON' : 'OFF';
    $('fsTog').classList.toggle('tog--off', !on);
  }

  // ---------- course menu ----------
  toggleMenu(force) {
    const menu = $('courseMenu');
    const open = force ?? menu.hidden;
    menu.hidden = !open;
    $('courseBtn').setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('menu-open', open);
    if (open) {
      this.release();
      revealGame();
      this.renderMenu();
      this.placeMenu();
    }
  }

  placeMenu() {
    const r = $('courseBtn').getBoundingClientRect();
    $('courseMenu').style.left = `${Math.round(Math.min(r.left, Math.max(8, window.innerWidth - $('courseMenu').offsetWidth - 8)))}px`;
  }

  renderMenu() {
    const host = $('courseList');
    const s = getStore();
    const row = (c) => {
      const b = el('button', `course${c.id === this.courseId ? ' is-active' : ''}`);
      b.setAttribute('role', 'menuitem');
      const place = c.map === 'sunset' ? 'Gold Coast' : 'Manhattan';
      const rings = c.points ? c.points.length : c.count;
      const text = el('span', 'course__text');
      text.append(el('b', null, c.name), el('small', null, c.name === place ? `${rings} rings` : `${rings} rings, ${place}`));
      b.append(text, el('span', 'course__time', s.best[c.id] == null ? 'Not flown' : formatTime(s.best[c.id])));
      b.addEventListener('click', () => this.selectCourse(c.id));
      return b;
    };
    const make = el('button', 'course course--new', 'Build your own');
    make.addEventListener('click', () => this.startMaker());
    const group = (title, list) => (list.length ? [el('h3', 'courses__head', title), ...list.map(row)] : []);
    host.replaceChildren(
      ...group('The full tours', MAIN_COURSES),
      ...group('Yours', customCourses()),
      make,
      ...group('Short runs', SAMPLE_COURSES),
    );
  }

  // ---------- course maker ----------
  startMaker() {
    this.toggleMenu(false);
    $('pause').hidden = true;
    document.body.classList.remove('is-paused');
    $('finish').hidden = true;
    this.game.setPaused(false);
    this.game.startMaker();
    $('makerCount').textContent = '0 placed';
    $('makerBar').hidden = false;
    this.toast('Fly around and press C to drop rings', 2200);
  }

  saveMaker() {
    const pts = this.game.endMaker();
    $('makerBar').hidden = true;
    if (pts.length < 2) {
      this.toast('A course needs at least 2 rings');
      this.game.loadCourse(this.course());
      return;
    }
    const n = customCourses().length + 1;
    const course = { id: `c-${Date.now()}`, name: `My Course ${n}`, by: 'You', map: this.game.layout.def.id, points: pts.map((p) => ({ x: +p.x.toFixed(1), y: +p.y.toFixed(1), z: +p.z.toFixed(1) })) };
    addCustomCourse(course);
    this.toast(`Saved “${course.name}”`);
    this.selectCourse(course.id);
  }

  cancelMaker() {
    this.game.endMaker();
    $('makerBar').hidden = true;
    this.game.loadCourse(this.course());
  }
}
