// The 3D world: renderer, city, hero, checkpoints and the frame loop.
import * as THREE from 'three';
import { MAPS, generateLayout, isWater, SHORE, TOWER, WATER_Y } from './cityLayout.js';
import { buildCityScene } from './cityScene.js';
import { SKIES } from './skies.js';
import { Hero } from './hero.js';
import { Player } from './player.js';
import { LineView } from './heroes/lineView.js';
import { Wrecking } from './world/wrecking.js';
import { CameraRig, PITCH_FLY } from './cameraRig.js';
import { Rings, Effects } from './rings.js';
import { checkpointsFor } from './courses.js';
import { Traffic } from './traffic.js';
import { Carry } from './street/carry.js';
import { U } from './cine/shared.js';
import { DynShadow } from './cine/dynShadow.js';
import { Mirror } from './cine/mirror.js';
import { Particles, Ripples } from './cine/particles.js';
import { Sky } from './cine/sky.js';
import { CityLight } from './cine/cityLight.js';
import { Post, QUALITY } from './cine/post.js';
import { Trail } from './cine/trail.js';
import { Director } from './cine/director.js';

const SPAWN = new THREE.Vector3(0, TOWER.height, 0);
const MAX_DT = 1 / 20;
const SUN_OFFSET = 0.42; // radians between the first ring and the sun: rim light without staring into it
const SLOW_FRAME = 1 / 42; // AUTO lowers the picture size when frames take longer than this
const SCALE_STEPS = [1, 0.85, 0.72, 0.6, 0.5];

export class Game {
  /** hooks: { frame(state), checkpoint(index,total), finish(time), event(e) } */
  constructor(stage, input, audio, hooks) {
    this.stage = stage;
    this.input = input;
    this.audio = audio;
    this.hooks = hooks;
    this.paused = false;
    this.layout = null;
    this.city = null;
    this.course = null;
    this.run = { started: false, time: 0, finished: false };
    this.maker = null;
    this.gfx = 'AUTO';
    this.time = 0;
    this.scaleStep = 0;
    this.slowFor = 0;
    this.calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  init() {
    // the post chain does its own antialiasing and colour, so the canvas itself stays plain
    const renderer = new THREE.WebGLRenderer({ antialias: false, depth: false, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.stage.appendChild(renderer.domElement);
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(52, 1, 0.25, 6000);
    this.sky = new Sky(renderer);
    this.scene.add(this.sky.dome);
    this.cityLight = new CityLight(renderer);
    this.hemi = new THREE.HemisphereLight('#ffffff', '#3a2a4a', 1);
    this.sun = new THREE.DirectionalLight('#ffffff', Math.PI);
    this.scene.add(this.hemi, this.sun);
    this.post = new Post(renderer, this.camera);
    this.post.setQuality(QUALITY.AUTO);
    this.director = new Director(this.camera, () => {});
    this.trail = new Trail(this.scene);
    this.hero = new Hero();
    this.scene.add(this.hero.root);
    this.lineView = new LineView(this.scene);
    this.player = new Player();
    this.rig = new CameraRig(this.camera, renderer.domElement);
    this.rings = new Rings(this.scene);
    this.effects = new Effects(this.scene);
    this.particles = new Particles(this.scene);
    this.ripples = new Ripples();
    this.traffic = new Traffic(this.scene, {
      crash: (at, speed) => this.onCrash(at, speed),
      splash: (at, speed) => this.onSplash(at, speed),
      smash: (blow) => this.wrecking.carBlow(blow),
      honk: (at) => this.audio.honk(this.loudness(at, 60)),
    });
    this.carry = new Carry(this.traffic);
    this.wrecking = new Wrecking(this);
    this.shadow = new DynShadow(renderer);
    this.shadow.add(this.hero.root);
    this.traffic.casters.forEach((m) => this.shadow.add(m));
    this.mirror = new Mirror(renderer);
    this.resize();
    window.addEventListener('resize', () => this.resize());
    renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
      this.hooks.graphicsLost();
    });
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const q = this.post.q;
    const dpr = Math.min(window.devicePixelRatio || 1, q.dpr);
    const cap = Math.sqrt((q.maxMP * 1e6) / Math.max(1, w * h));
    const ratio = Math.min(dpr, cap) * (this.gfx === 'HIGH' ? 1 : SCALE_STEPS[this.scaleStep]);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.post.setSize(size.x, size.y);
    this.mirror.setSize(size.x, size.y, q.mirror);
    this.setGlowRes(size.y);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setGlowRes(h) {
    this.scene.traverse((o) => {
      if (o.isPoints && o.material.uniforms && o.material.uniforms.uRes) o.material.uniforms.uRes.value = h;
    });
  }

  /** AUTO only: step the picture size down while frames keep arriving late. */
  watchSpeed(raw) {
    if (this.gfx === 'HIGH' || document.hidden || raw > 0.25) return;
    this.slowFor = raw > SLOW_FRAME ? this.slowFor + raw : Math.max(0, this.slowFor - raw * 2);
    if (this.slowFor < 1.5 || this.scaleStep >= SCALE_STEPS.length - 1) return;
    this.slowFor = 0;
    this.scaleStep++;
    this.resize();
  }

  setGfx(mode) {
    this.gfx = mode;
    this.scaleStep = 0;
    this.slowFor = 0;
    this.post.setQuality(QUALITY[mode] || QUALITY.AUTO);
    this.resize();
  }

  setMap(mapId) {
    const def = MAPS[mapId] || MAPS.manhattan;
    if (this.layout && this.layout.def.id === def.id) return;
    if (this.city) {
      this.scene.remove(this.city.group);
      this.city.dispose();
    }
    this.layout = generateLayout(def);
    this.city = buildCityScene(this.layout);
    this.cityLight.setCity(this.city.solid, this.layout.half);
    U.uGrid.value.set(this.layout.half, this.layout.pitch, this.layout.def.street, this.layout.half + SHORE);
    this.scene.add(this.city.group);
    this.traffic.setCity(this.layout);
    this.wrecking.setCity(this.layout, this.city.ruins);
    this.setGlowRes(this.post.shared.uRes.value.y);
  }

  /** Change hero on the spot, keeping place and speed. */
  setHero(type, suit) {
    if (this.hero.type === type) {
      this.hero.become(type, suit);
      return;
    }
    this.carry.drop();
    this.shadow.drop(this.hero.root);
    this.hero.become(type, suit);
    this.shadow.add(this.hero.root);
    this.player.setHero(type.id);
  }

  setSky(name) {
    this.skyName = name;
    if (this.city) this.applySky(name);
  }

  /** Switch preset. The light changes the moment the new sky has finished baking, never before. */
  applySky(name) {
    const s = SKIES[name] || SKIES.SUNSET;
    if (this.wantedSky === s) {
      if (this.sky.progress >= 1) this.applyLight(s);
      return;
    }
    const first = !this.wantedSky;
    this.wantedSky = s;
    this.sky.set(s, () => this.applyLight(s));
    if (first) this.applyLight(s);
  }

  applyLight(s) {
    const az = this.startHeading() + SUN_OFFSET;
    const flat = Math.cos(s.sunEl);
    U.uSunDir.value.set(Math.sin(az) * flat, Math.sin(s.sunEl), Math.cos(az) * flat);
    U.uSkyRot.value = az;
    U.uSunCol.value.setRGB(...s.sunCol);
    U.uAmbient.value.setRGB(...s.ambient);
    U.uHazeAway.value.setRGB(...s.hazeAway);
    U.uHazeSun.value.setRGB(...s.hazeSun);
    U.uHazeDensity.value = s.haze;
    U.uLit.value = s.lit;
    U.uLamps.value = s.lamps;
    U.uNight.value = s.night;
    U.uWet.value = s.wet;
    this.sun.color.copy(U.uSunCol.value);
    this.sun.position.copy(U.uSunDir.value).multiplyScalar(100);
    this.hemi.color.copy(U.uAmbient.value).multiplyScalar(Math.PI * 1.1);
    this.hemi.groundColor.copy(U.uAmbient.value).multiplyScalar(Math.PI * 0.45);
    const look = this.post.look;
    look.dust.value = s.dust;
    look.exposure.value = s.exposure;
    look.warm.value.setRGB(...s.warm);
    look.cool.value.setRGB(...s.cool);
    this.cityLight.bake(U.uSunDir.value);
  }

  startHeading() {
    const first = this.rings.items[0];
    return first ? Math.atan2(first.p.x, first.p.z) : Math.PI;
  }

  /** The opening film. short = only the move around the hero (used when switching courses). */
  playIntro(short = false) {
    if (this.calm) return;
    const ctx = { heading: this.startHeading(), layout: this.layout };
    this.director.play(short ? ['approach', 'hero'] : ['approach', 'canyon', 'hero'], ctx);
  }

  /** Load a course: switch city if needed, place rings, put the hero on the tower. */
  loadCourse(course) {
    this.course = course;
    this.setMap(course.map);
    this.rings.set(checkpointsFor(course, this.layout));
    this.applySky(this.skyName || 'SUNSET');
    this.restart();
  }

  restart() {
    const heading = this.startHeading();
    this.carry.drop();
    this.wrecking.reset();
    this.player.reset(SPAWN, heading);
    this.rings.next = 0;
    this.rings.items.forEach((it) => (it.passed = false));
    this.rings.refresh();
    this.rig.snapBehind(heading);
    this.rig.target.set(SPAWN.x, SPAWN.y + 1.4, SPAWN.z);
    this.run = { started: false, time: 0, finished: false };
    this.trail.clear();
    this.post.cut = true;
  }

  faceCheckpoint() {
    const t = this.rings.target;
    if (t) this.rig.faceTowards(this.player.pos, t);
  }

  setPaused(p) {
    this.paused = p;
    this.input.enabled = !p;
  }

  // ---- course maker ----
  startMaker() {
    this.maker = { points: [] };
    this.rings.clear();
    this.run = { started: false, time: 0, finished: true };
  }

  dropMakerPoint() {
    if (!this.maker) return 0;
    const p = this.player.pos;
    const pt = { x: p.x, y: Math.max(p.y + 2, 12), z: p.z };
    this.maker.points.push(pt);
    this.rings.set(this.maker.points);
    this.rings.next = this.maker.points.length; // show all as placed
    this.rings.items.forEach((it) => {
      it.obj.visible = true;
      it.beam.visible = false;
      it.ring.material.opacity = 0.8;
    });
    this.effects.burst(new THREE.Vector3(pt.x, pt.y, pt.z), { color: '#ffbd75', size: 6, flat: false, facing: new THREE.Vector3(0, 0, 1) });
    return this.maker.points.length;
  }

  endMaker() {
    const pts = this.maker ? this.maker.points : [];
    this.maker = null;
    return pts;
  }

  start() {
    const clock = new THREE.Clock();
    const loop = () => {
      if (this.lost) return;
      const raw = clock.getDelta();
      const dt = Math.min(raw, MAX_DT);
      this.watchSpeed(raw);
      this.step(dt);
      this.draw(dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /** Draw one frame under the loading screen so shaders compile before anyone is watching. */
  warmUp() {
    this.step(0);
    this.draw(1 / 60);
  }

  /** Fill the street for this camera, then shadows, reflections and the picture itself. */
  draw(dt) {
    const { camera } = this;
    camera.updateMatrixWorld();
    this.traffic.draw(camera);
    this.city.near.forEach((n) => n.update(camera.position));
    this.shadow.render(this.scene, this.player.pos, camera);
    const overWater = isWater(this.layout, camera.position.x, camera.position.z);
    this.mirror.render(this.scene, camera, [...this.city.ground, this.sky.dome, this.traffic.decals.mesh, this.trail.mesh, this.particles.points], overWater ? WATER_Y : 0);
    this.post.render(this.scene, dt);
  }

  step(dt) {
    this.time += dt;
    const look = this.input.takeLook();
    const input = { ...this.input.read(), aim: PITCH_FLY - this.rig.pitch };
    if (!this.paused) {
      if (look.x || look.y) this.rig.look(look.x, look.y);
      this.simulate(dt, input);
    }
    this.input.endFrame();
    this.sky.tick();
    this.sky.dome.position.copy(this.camera.position);
    U.uTime.value = this.time;
    this.hooks.frame(this.snapshot());
  }

  simulate(dt, input) {
    const p = this.player;
    if (this.director.active) input = { ...input, forward: 0, right: 0, fly: false, jumpPressed: false, boost: false, grab: false, toss: false, punch: false };
    const before = p.pos.clone();
    this.handleCarry(input);
    p.balls = [...this.hero.reachBalls(), ...this.carry.balls(p)];
    p.update(dt, input, this.rig.yaw, { layout: this.layout, bounds: this.layout.half + 150, smash: (blow) => this.wrecking.heroBlow(p, blow) });
    if (input.punch && p.hero.smash) this.punch();
    this.traffic.cars.touchHero(p, before.y, dt);
    this.handleEvents(p.drainEvents());

    if (!this.run.started && !this.run.finished && before.distanceTo(SPAWN) < 0.01 && p.pos.distanceTo(SPAWN) > 0.01) {
      this.run.started = true;
    }
    if (this.run.started && !this.run.finished) {
      this.run.time += dt;
      if (this.rings.check(before, p.pos)) this.onCheckpoint();
    }

    this.hero.root.position.copy(p.pos);
    this.hero.root.rotation.y = p.heading;
    this.hero.animate(dt, { flying: p.flying, grounded: p.grounded, speed: p.speed, vy: p.vel.y, diving: p.diving, climb: p.climb, turn: this.rig.turn, load: p.load, cling: p.cling, line: this.lineLean(), punch: p.punchT });
    this.lineView.update(dt, p, this.hero);
    this.carry.follow(dt, this.hero, p);
    this.rig.update(dt, p, input, this.layout);
    this.filmCamera(dt);
    this.rings.update(dt, this.time);
    this.effects.update(dt);
    this.traffic.update(dt, { player: p, eye: this.camera.position, time: this.time });
    this.wrecking.update(dt, this.camera.position);
    this.particles.update(dt);
    this.ripples.update(dt);
    this.skimWater(dt);
    this.audio.setWind(p.vel.length());
  }

  // ---- lifting, throwing, and what follows ----
  handleCarry(input) {
    const p = this.player;
    this.carry.seek(p, !this.director.active);
    if (this.carry.held && (input.grab || input.toss)) {
      const aim = input.toss ? this.aimDir() : null;
      const done = this.carry.letGo(p, aim);
      if (aim) {
        this.hero.toss = 1;
        this.audio.whoosh();
      }
      this.hooks.event({ type: aim ? 'throw' : 'drop', kind: done.kind });
    } else if (input.grab) {
      const got = this.carry.pickUp();
      if (got) {
        this.audio.lift();
        if (got.kind === 'car') this.particles.emit('dust', got.item.pos, 14, 3, { spread: 1.4 });
        this.hooks.event({ type: 'lift', kind: got.kind });
      }
    }
    p.load = this.carry.kind;
  }

  /** How far Kite's line leans ahead of them, for the hanging pose. */
  lineLean() {
    const { line, pos, heading } = this.player;
    if (!line) return null;
    const ahead = (line.at.x - pos.x) * Math.sin(heading) + (line.at.z - pos.z) * Math.cos(heading);
    return { tip: THREE.MathUtils.clamp(Math.atan2(ahead, Math.max(1, line.at.y - pos.y - 1)), -1, 1.3) };
  }

  /** One blow with the fist: walls break, cars and people ahead go flying. */
  punch() {
    const p = this.player;
    if (p.punchT > 0.35 || p.load) return;
    p.punchT = 1;
    if (!p.flying) p.heading = this.rig.yaw + Math.PI;
    this.audio.whoosh();
    const { at, dir, broke } = this.wrecking.punch(p);
    const force = p.hero.smash.punch * 5;
    const cars = this.traffic.cars.list.filter((c) => c.state !== 'held' && c.pos.distanceTo(at) < p.hero.radius + 2.6);
    cars.forEach((c) => {
      const body = this.traffic.cars.loosen(c);
      body.push(dir.clone().multiplyScalar(force).setY(force * 0.35).multiplyScalar(body.mass), at);
    });
    if (cars.length) this.onCrash(at, force);
    this.traffic.people.list.filter((m) => m.state !== 'held' && m.pos.distanceTo(at) < p.hero.radius + 1.3).forEach((m) => this.traffic.people.knock(m, dir.clone().multiplyScalar(force * 0.5).setY(7)));
    if (broke) this.effects.burst(at, { size: 2 + p.hero.radius * 1.4, flat: false, facing: dir, life: 0.35 });
  }

  /** Where the camera points, tipped up a little so throws arc. */
  aimDir() {
    const a = PITCH_FLY - this.rig.pitch + 0.2;
    return new THREE.Vector3(-Math.sin(this.rig.yaw) * Math.cos(a), Math.sin(a), -Math.cos(this.rig.yaw) * Math.cos(a));
  }

  loudness(at, range) {
    return THREE.MathUtils.clamp(1 - at.distanceTo(this.camera.position) / range, 0, 1);
  }

  onCrash(at, speed) {
    const k = THREE.MathUtils.clamp(speed / 28, 0.15, 1);
    const near = this.loudness(at, 140);
    if (near <= 0) return;
    this.particles.emit('spark', at, Math.round(26 * k), 5 + 9 * k);
    this.particles.emit('dust', at, Math.round(9 * k), 2 + 4 * k, { spread: 0.8 });
    if (speed > 9) this.particles.emit('chip', at, Math.round(20 * k), 4 + 6 * k);
    this.audio.crash(k * near);
    this.rig.shake = Math.max(this.rig.shake, k * near * 0.7);
    if (speed > 8) this.traffic.people.scare(at, 16);
  }

  onSplash(at, speed) {
    const k = THREE.MathUtils.clamp(speed / 30, 0.15, 1);
    const top = new THREE.Vector3(at.x, WATER_Y, at.z);
    this.ripples.add(top, 0.4 + k);
    const near = this.loudness(at, 200);
    if (near <= 0) return;
    this.particles.emit('drop', top, Math.round(70 * k), 4 + 7 * k, { up: 1.7, spread: 0.5 + k });
    this.particles.emit('mist', top, Math.round(12 * k), 2 + 4 * k, { up: 0.9, spread: 0.6 + k });
    this.audio.splash(k * near);
  }

  /** Flying low over the river throws up a wake. */
  skimWater(dt) {
    const p = this.player;
    const low = p.pos.y < 4.5 && isWater(this.layout, p.pos.x, p.pos.z);
    this.wake = low ? (this.wake || 0) + dt * Math.min(12, p.vel.length() * 0.3) : 0;
    if (this.wake < 1) return;
    this.wake = 0;
    const at = new THREE.Vector3(p.pos.x, WATER_Y, p.pos.z);
    this.ripples.add(at, 0.35);
    if (p.vel.length() > 20) this.particles.emit('mist', at, 3, 3, { along: p.vel.clone().multiplyScalar(0.25).setY(1) });
  }

  /** Opening shots, focus, hero shadow and vapour trail: everything that hangs off the final camera. */
  filmCamera(dt) {
    const p = this.player;
    const { cut, dof } = this.director.update(dt);
    if (cut) this.post.cut = true;
    const speed = p.vel.length();
    const rush = this.calm ? 0 : THREE.MathUtils.clamp((speed - 60) / 65, 0, 1);
    this.post.look.rush.value += (rush - this.post.look.rush.value) * (1 - Math.exp(-dt * 3));
    this.post.dofSet = dof || (this.run.finished && !this.maker ? [22, this.camera.position.distanceTo(p.pos), 7] : [0, 8, 0]);
    this.post.shared.uHero.value.set(p.pos.x, p.pos.y + 1, p.pos.z);
    this.hero.root.updateMatrixWorld(true);
    this.trail.update(dt, this.hero.handWorld(new THREE.Vector3()), this.camera, p.flying ? THREE.MathUtils.clamp((speed - 55) / 40, 0, 1) : 0);
  }

  onCheckpoint() {
    const idx = this.rings.next - 1;
    const it = this.rings.items[idx];
    this.effects.burst(it.p, { color: '#5fe8d6', size: 2.2, flat: false, facing: new THREE.Vector3().subVectors(it.p, this.player.pos) });
    this.audio.chime(idx);
    this.hooks.checkpoint(idx + 1, this.rings.items.length);
    if (this.rings.done) {
      this.run.finished = true;
      this.audio.finish();
      this.hooks.finish(this.run.time);
    }
  }

  handleEvents(events) {
    for (const e of events) {
      if (e.type === 'land') {
        this.effects.burst(this.player.pos.clone().setY(this.player.pos.y + 0.2), { size: 10 + e.strength * 16, life: 0.7 });
        this.rig.shake = Math.max(this.rig.shake, 0.6 + e.strength);
        this.hero.land(e.strength);
        this.audio.boom();
        this.particles.emit('dust', this.player.pos, Math.round(14 + e.strength * 26), 6 + e.strength * 9, { up: 0.25 });
        this.traffic.cars.shock(this.player.pos, e.strength);
        this.traffic.people.scare(this.player.pos, 22, e.strength);
      } else if (e.type === 'sonic') {
        const dir = this.player.vel.clone().normalize();
        this.effects.burst(this.player.pos.clone().addScaledVector(dir, -2).setY(this.player.pos.y + 1), { size: 9, flat: false, facing: dir, life: 0.8 });
        this.rig.shake = Math.max(this.rig.shake, 0.6);
        this.audio.boom();
      }
      else if (e.type === 'line') this.audio.line();
      else if (e.type === 'leap') this.onLeap(e.air);
      else if (e.type === 'splash') this.onSplash(this.player.pos, e.strength + 5);
      this.hooks.event(e);
    }
  }

  /** Quarry pushes off: cracked ground below, or a slab of rock kicked away in mid-air. */
  onLeap(air) {
    const at = this.player.pos;
    this.audio.boom();
    this.rig.shake = Math.max(this.rig.shake, 0.45);
    this.effects.burst(at.clone().setY(at.y + 0.2), { size: air ? 5 : 9, life: 0.5 });
    this.particles.emit('dust', at, 14, 6, { up: 0.2 });
    if (air) this.wrecking.debris.burst(at, new THREE.Vector3(0, -1, 0), 14, 9, '#6c7280');
  }

  snapshot() {
    const p = this.player;
    const target = this.rings.target;
    let pointer = null;
    if (target) {
      const dx = target.x - p.pos.x;
      const dz = target.z - p.pos.z;
      const dy = target.y - p.pos.y;
      const rel = Math.atan2(-dx, -dz) - this.rig.yaw;
      pointer = { angle: -rel, dist: Math.hypot(dx, dy, dz), dy };
    }
    return { hero: p.hero, carry: this.carry.prompt, player: p, yaw: this.rig.yaw, target, pointer, run: this.run, maker: !!this.maker };
  }
}
