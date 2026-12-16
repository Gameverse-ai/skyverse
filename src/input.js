// Keyboard, mouse and touch input combined into one movement state.
// Space: tap to jump, hold to fly. Mouse (once captured) looks around; a click also jumps.
const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyQ', 'KeyG', 'KeyT', 'KeyX', 'Space', 'ShiftLeft', 'ShiftRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab']);
export const HOLD_TO_FLY_S = 0.18; // holding Space longer than this starts flight
const MOUSE_SENS = 0.0024;

const IDLE = { forward: 0, right: 0, lookX: 0, fly: false, up: false, jumpPressed: false, dive: false, boost: false, grab: false, toss: false, punch: false };

export class Input {
  constructor() {
    this.down = new Set();
    this.pressed = new Set();
    this.touchDown = new Set();
    this.joy = { x: 0, y: 0 };
    this.enabled = true;
    this.spaceSince = null; // time Space went down (keyboard or touch)
    this.look = { x: 0, y: 0 }; // mouse movement waiting to be applied to the camera
    this.locked = false;
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      if (e.code === 'Space' && !e.repeat && this.spaceSince == null) this.spaceSince = performance.now();
      this.down.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.down.delete(e.code);
      if (e.code === 'Space' && !this.touchDown.has('Space')) this.spaceSince = null;
    });
    window.addEventListener('blur', () => this.releaseAll());
    window.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.look.x += e.movementX * MOUSE_SENS;
      this.look.y += e.movementY * MOUSE_SENS;
    });
    window.addEventListener('mousedown', (e) => {
      if (this.locked && e.button === 0) this.pressed.add('Mouse0');
      if (this.locked && e.button === 2) this.pressed.add('KeyT');
    });
    window.addEventListener('contextmenu', (e) => {
      if (this.locked) e.preventDefault();
    });
  }

  releaseAll() {
    this.down.clear();
    this.touchDown.clear();
    this.spaceSince = null;
  }

  bindTouch(joyEl, knobEl, buttons) {
    let id = null;
    const move = (e) => {
      const r = joyEl.getBoundingClientRect();
      let x = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
      let y = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
      const l = Math.hypot(x, y);
      if (l > 1) {
        x /= l;
        y /= l;
      }
      this.joy = { x, y };
      knobEl.style.transform = `translate(${x * 34}px, ${y * 34}px)`;
    };
    joyEl.addEventListener('pointerdown', (e) => {
      id = e.pointerId;
      joyEl.setPointerCapture(id);
      move(e);
    });
    joyEl.addEventListener('pointermove', (e) => e.pointerId === id && move(e));
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      this.joy = { x: 0, y: 0 };
      knobEl.style.transform = '';
    };
    joyEl.addEventListener('pointerup', end);
    joyEl.addEventListener('pointercancel', end);

    buttons.forEach((b) => {
      const code = b.dataset.key;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.touchDown.add(code);
        this.pressed.add(code);
        if (code === 'Space' && this.spaceSince == null) this.spaceSince = performance.now();
        b.classList.add('is-down');
      });
      const up = () => {
        this.touchDown.delete(code);
        if (code === 'Space' && !this.down.has('Space')) this.spaceSince = null;
        b.classList.remove('is-down');
      };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('pointerleave', up);
    });
  }

  is(code) {
    return this.down.has(code) || this.touchDown.has(code);
  }

  /** Mouse look gathered since the last frame (radians). */
  takeLook() {
    const l = this.look;
    this.look = { x: 0, y: 0 };
    return l;
  }

  /** Movement snapshot for this frame. */
  read() {
    if (!this.enabled) return IDLE;
    const k = (c) => this.is(c);
    const held = this.spaceSince == null ? 0 : (performance.now() - this.spaceSince) / 1000;
    const clamp = (v) => Math.max(-1, Math.min(1, v));
    return {
      forward: clamp((k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0) - this.joy.y),
      right: clamp((k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0) + this.joy.x),
      lookX: (k('ArrowRight') ? 1 : 0) - (k('ArrowLeft') ? 1 : 0),
      fly: k('Space') && held >= HOLD_TO_FLY_S,
      up: k('KeyE'),
      jumpPressed: this.pressed.has('Space') || this.pressed.has('Mouse0'),
      dive: k('KeyQ'),
      boost: k('ShiftLeft') || k('ShiftRight'),
      grab: this.pressed.has('KeyG'),
      toss: this.pressed.has('KeyT'),
      punch: this.pressed.has('KeyX'),
    };
  }

  endFrame() {
    this.pressed.clear();
  }
}
