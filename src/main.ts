import * as THREE from 'three';
import { SCALE } from './audio/song';
import { Sound } from './audio/sound';
import { Game } from './game/game';
import { samples } from './gl/cast';
import { light } from './gl/light';
import { Stage } from './gl/stage';
import { Wall } from './gl/wall';
import { Dark } from './site/dark';
import { Daylight } from './site/daylight';
import { Line, type Item } from './site/line';
import { Name } from './site/name';
import { QUALITY, boxOf, type Scene } from './site/scene';

const root = document.documentElement;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------------------------------------------------------------- language

function setLanguage(lang: 'ja' | 'en') {
  root.lang = root.dataset.lang = lang;
  for (const el of document.querySelectorAll<HTMLElement>('[data-ja]')) el.setAttribute(el.matches('img') ? 'alt' : 'aria-label', el.dataset[lang]!);
  try {
    localStorage.setItem('lang', lang);
  } catch {
    // Private windows may refuse; the page still switches.
  }
}
setLanguage(root.dataset.lang === 'en' ? 'en' : 'ja');
$('lang').addEventListener('click', () => {
  setLanguage(root.dataset.lang === 'ja' ? 'en' : 'ja');
  dispatchEvent(new Event('relayout'));
});

// ---------------------------------------------------------------- sound

const sound = new Sound();
let soundWish: string | null = null;
try {
  soundWish = localStorage.getItem('sound');
} catch {
  // Silent is the default anyway.
}

const switches = document.querySelectorAll('.sounds');
const showSound = (on: boolean) => switches.forEach((el) => el.setAttribute('aria-pressed', String(on)));

function setSound(on: boolean, chosen = true) {
  if (on) sound.enable();
  else sound.disable();
  showSound(sound.on);
  if (!chosen) return;
  soundWish = on ? 'on' : 'off';
  try {
    localStorage.setItem('sound', soundWish);
  } catch {
    // It holds for this visit.
  }
}
for (const el of switches) {
  el.addEventListener('click', () => {
    setSound(!sound.on);
    if (sound.on) [63, 70, 75, 82].forEach((m, i) => sound.play('box', m, performance.now() / 1000 + 0.05 + i * 0.09, 0.3, i * 0.12 - 0.2, 0.5));
  });
}
// A browser only lets a page sound after a touch, so a kept "on" waits for one.
if (soundWish === 'on') {
  showSound(true);
  const wake = (e: Event) => {
    removeEventListener('pointerup', wake, true);
    removeEventListener('keydown', wake, true);
    if (!(e.target as Element).closest?.('.sounds')) setSound(true, false);
  };
  addEventListener('pointerup', wake, true);
  addEventListener('keydown', wake, true);
}
addEventListener('pointerup', () => sound.wake(), true);
document.addEventListener('visibilitychange', () => sound.hold(document.hidden));

// ---------------------------------------------------------------- the plate

let turned = scrollY;
addEventListener(
  'scroll',
  () => {
    // Phones pull a page past its ends.
    const y = Math.max(0, Math.min(scrollY, root.scrollHeight - innerHeight));
    const on = root.classList.contains('onward');
    // Where it turned round last; a trembling finger is no turn.
    if (on ? y > turned : y < turned) turned = y;
    else if (Math.abs(y - turned) > 30) {
      root.classList.toggle('onward', !on && y > innerHeight * 0.4);
      turned = y;
    }
  },
  { passive: true },
);

// ---------------------------------------------------------------- the scene

function canDraw() {
  if (typeof DecompressionStream === 'undefined') return false;
  // A card that is only pretended would need seconds for one picture.
  const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
  if (!gl) return false;
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return true;
}

function start() {
  const canvas = $<HTMLCanvasElement>('scene');
  const coarse = matchMedia('(pointer: coarse)').matches;
  const quality = coarse || innerWidth < 760 ? QUALITY.light : QUALITY.full;
  root.classList.remove('flat');
  root.classList.add('gl');
  const stage = new Stage(canvas, quality);
  const scene: Scene = {
    stage,
    quality,
    still: matchMedia('(prefers-reduced-motion: reduce)').matches,
    width: innerWidth,
  };
  const wall = new Wall(quality.taps);
  stage.scene.add(wall.mesh);
  const day = new Daylight(scene);
  const line = new Line(scene);
  const name = new Name(scene);
  name.onHang = () => root.classList.add('named');
  const dark = new Dark(scene, line, sound, () => (dirty = 2));
  const moon = line.add('crescent', 'documents', 'moon');
  const game = new Game({
    scene,
    sound,
    day,
    toPage: (x, y, z) => stage.unproject(x, y - canvasTop + scrollY, z),
    wantSound: () => soundWish !== 'off' && setSound(true, false),
  });

  // -------------------------------------------------------------- layout

  const nameEl = document.querySelector('.hero__name')!;
  const moonEl = document.querySelector('.end__moon')!;
  const wordsEl = document.querySelector('.play__words')!;
  const pageEl = document.querySelector<HTMLElement>('.page')!;
  let viewHeight = 0;
  let pageHeight = 0;
  let canvasHeight = 0;
  let ready = false;

  function layout() {
    if (gone) return;
    const width = root.clientWidth;
    // Phones change the height while scrolling; only follow real changes.
    if (width !== scene.width || !viewHeight || Math.abs(innerHeight - viewHeight) > 140 || !coarse) viewHeight = innerHeight;
    scene.width = width;
    light.uWallZ.value = width <= 700 ? -17 : -27;
    pageHeight = pageEl.offsetHeight;
    // The lower the canvas, the closer the eye. The largest charms need some room to turn in front of it.
    canvasHeight = Math.min(pageHeight, Math.round(Math.max(viewHeight, 250) * 1.28));
    canvas.style.height = `${canvasHeight}px`;
    const emptied = stage.resize(width, canvasHeight);

    // Group the works into the rows they are laid out in.
    dark.layout();
    const rows: Item[][] = [];
    for (const { item } of dark.works) {
      const last = rows.at(-1);
      if (last && Math.abs(last[0]!.box.top - item.box.top) < 60) last.push(item);
      else rows.push([item]);
    }
    moon.box = boxOf(moonEl);
    const field = boxOf($('field'));
    line.layout(name, boxOf(nameEl), rows, field, moon);
    day.layout({
      page: pageHeight,
      view: viewHeight,
      families: [...document.querySelectorAll('.family')].map(boxOf),
      rows: rows.map(([first]) => ({ box: first!.box, large: first!.size === 'large' })),
      play: boxOf(wordsEl),
      field,
      moon: moon.box,
    });
    pageEl.style.backgroundImage = day.css;
    game.layout(field, line.rail, line.neck);
    ready = true;
    dirty = 3;
    if (emptied && begun && !gone) paint(0, 0);
  }
  line.onLoad = () => relayout();

  // -------------------------------------------------------------- pointer

  interface Pointer {
    /** Where it is on the page and in the window, and since when. */
    at: THREE.Vector3;
    cx: number;
    cy: number;
    since: number;
    /** What it has pressed, and where. */
    press: { it: Item; at: THREE.Vector3 } | null;
  }
  const pointers = new Map<number, Pointer>();
  /** The one that was on the scene last. That one turns the charms. */
  let acting = 0;
  /** What was let go of last, for the click that follows. Not every browser tells which pointer that is from. */
  let taken: Item | null = null;
  /** Whether the pointer is on the scene, not on words over it. */
  const free = (e: Event) => !gone && !(e.target as Element).closest?.('.work__words, .hand__words, .bar, .field, p, h2, h3, a, button');
  const toPage = (cx: number, cy: number) => stage.unproject(cx, cy - canvasTop + scrollY, 0);
  const side = (clientX: number) => (clientX / innerWidth - 0.5) * 0.9;
  /** Takes down where a pointer is now. Returns that, and what was known of it before. */
  const meet = (e: PointerEvent): [Pointer, Pointer?] => {
    const was = pointers.get(e.pointerId);
    const p = { at: toPage(e.clientX, e.clientY), cx: e.clientX, cy: e.clientY, since: performance.now(), press: was?.press ?? null };
    pointers.set(e.pointerId, p);
    return [p, was];
  };
  /** A pointer is on the scene. Returns the charm it is on. */
  const touch = (id: number, { x, y }: THREE.Vector3, vx = 0) => {
    acting = id;
    const it = line.touch(id, x, y, vx);
    root.classList.toggle('over', it?.size === 'small' && !line.hold);
    return it;
  };
  const leave = () => {
    line.leave();
    root.classList.remove('over');
  };

  addEventListener(
    'pointermove',
    (e) => {
      dirty = 2;
      const [p, was = p] = meet(e);
      if (!free(e)) {
        if (e.pointerId === acting) leave();
        return;
      }
      const { at } = p;
      const from = was.at;
      const dt = Math.max(4, p.since - was.since);
      const vx = ((at.x - from.x) / dt) * 1000;
      const vy = ((at.y - from.y) / dt) * 1000;
      if (at.distanceTo(from) > 0.5 && !scene.still && !line.hold) {
        const letter = name.find(at.x, at.y);
        if (letter !== null) name.push(letter, THREE.MathUtils.clamp(Math.hypot(vx, vy) * 0.0006, 0, 0.8));
        const i = line.cross(from.x, from.y, at.x, at.y);
        if (i !== null) {
          line.chain.pluck(i, 0, THREE.MathUtils.clamp((at.y - from.y) * 26, -620, 620), 90);
          sound.play('box', SCALE[6 + (i % 9)]!, 0, 0.16, side(e.clientX), 0.5);
        }
      }
      touch(e.pointerId, at, THREE.MathUtils.clamp(vx, -900, 900));
    },
    { passive: true },
  );
  const lose = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (e.pointerId === acting) leave();
  };
  // Firefox and Safari send this one to elements only, not to the document.
  root.addEventListener('pointerleave', lose);
  addEventListener('pointercancel', lose);
  addEventListener('pointerdown', (e) => {
    dirty = 2;
    const [p] = meet(e);
    p.press = null;
    if (!free(e)) return;
    const { at } = p;
    const it = touch(e.pointerId, at);
    p.press = it && { it, at };
    const letter = it || line.hold ? null : name.find(at.x, at.y);
    if (it) {
      line.strike(it, at.x);
      sound.play('chime', SCALE[9 + (line.items.indexOf(it) % 7)]!, 0, 0.3, side(e.clientX), 0.5);
    } else if (letter !== null) {
      name.push(letter, 6);
      sound.play('bell', SCALE[5 + letter]!, 0, 0.36, side(e.clientX), 0.5);
    }
  });
  addEventListener('pointerup', (e) => {
    const press = pointers.get(e.pointerId)?.press;
    const at = toPage(e.clientX, e.clientY);
    // It may have swung out from under the finger by now.
    taken = press && (at.distanceTo(press.at) < 20 || line.on(e.pointerId, at.x, at.y).it === press.it) ? press.it : null;
  });
  // One of the small ones comes into the hand that takes it.
  addEventListener('click', (e) => {
    const work = dark.works.find(({ item, large }) => item === taken && !large);
    taken = null;
    if (work && !line.hold && free(e)) dark.show(work);
  });

  // -------------------------------------------------------------- frames

  let last = performance.now();
  let lastScroll = scrollY;
  let canvasTop = 0;
  let dirty = 3;
  const pace = watchPace(stage, flatten);

  /** Seconds the card has been away. */
  let away = 0;
  /** The part of the page the surroundings have the colour of. */
  let part = -1;
  let begun = false;
  let gone = false;
  /** The page as it is without WebGL. */
  function flatten() {
    gone = true;
    dark.end();
    pageEl.style.backgroundImage = root.style.backgroundColor = '';
    root.classList.remove('gl', 'named');
    root.classList.add('flat');
  }
  stage.renderer.debug.onShaderError = (gl, _program, vs, fs) => {
    if (import.meta.env.DEV) console.error(gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs));
    flatten();
  };
  // Coming back from another tab is not slowness.
  document.addEventListener('visibilitychange', () => (last = performance.now()));

  function frame(now: number) {
    if (gone) return;
    requestAnimationFrame(frame);
    // Nobody sees more than 60 pictures a second of a breeze.
    if (dirty <= 0 && now - last < 13) return;
    const took = now - last;
    const dt = Math.min(took / 1000, 0.05);
    last = now;
    if (!ready || document.hidden) return;
    if (stage.lost) {
      if ((away += dt) > 5) flatten();
      return;
    }
    if (away) {
      away = 0;
      dirty = 3;
    }
    const top = scrollY;
    const scrolled = dt > 0 ? THREE.MathUtils.clamp((top - lastScroll) / dt, -4000, 4000) : 0;
    if (top !== lastScroll) dirty = 2;
    lastScroll = top;
    if (scene.still && dirty <= 0 && !game.active) return;
    dirty--;
    pace(took);
    if (!gone) paint(dt, scrolled);
  }

  function paint(dt: number, scrolled: number) {
    const top = scrollY;
    canvasTop = Math.max(0, Math.min(pageHeight - canvasHeight, Math.round(top - (canvasHeight - viewHeight) / 2)));
    canvas.style.transform = `translate3d(0,${canvasTop}px,0)`;
    stage.scrollTo(canvasTop);
    wall.place(scene.width, canvasHeight, stage.camera.position.y, stage.distance);
    if (!scene.still) light.uTime.value += dt;
    const time = light.uTime.value;
    const a = canvasTop;
    const b = canvasTop + canvasHeight;
    day.step(dt, time, top + viewHeight / 2);
    if (dark.step(dt, time, top, viewHeight)) dirty = 2;
    // Shows where the page is pulled past its end, and beside the notch of a phone.
    const here = Math.round((top * 2) / viewHeight) + light.uDim.value / 2;
    if (here !== part) {
      part = here;
      root.style.backgroundColor = day.shade(top + viewHeight / 2);
    }
    line.step(dt, time, a, b, scrolled);
    const p = pointers.get(acting);
    if (p) {
      const { x, y } = toPage(p.cx, p.cy);
      if (!line.keeps(x, y)) leave();
    }
    name.step(dt, line, light.uWallZ.value, a, b);
    game.step(dt, time, a, b);
    stage.render();
  }

  let waiting = 0;
  function relayout() {
    cancelAnimationFrame(waiting);
    waiting = requestAnimationFrame(layout);
  }
  addEventListener('resize', relayout);
  addEventListener('relayout', relayout);
  new ResizeObserver(relayout).observe(pageEl);
  void document.fonts.ready.then(relayout);
  layout();
  // The words are there already. The picture follows with the name, or without it if that is long in coming.
  const patience = new Promise((r) => setTimeout(r, 6000));
  void Promise.all([stage.ready, stage.prepare([samples(), wall.mesh, ...line.meshes]), Promise.race([name.loaded, patience])])
    .then(() => {
      last = performance.now();
      begun = true;
      requestAnimationFrame(frame);
      dark.follow();
      return game.prepare();
    })
    .catch(flatten);
  if (import.meta.env.DEV) Object.assign(window, { stage, name, line, day, dark, game, sound, light });
}

/** Ask less of a card that cannot keep up; without hope, do without the scene. */
function watchPace(stage: Stage, giveUp: () => void) {
  let sum = 0;
  let n = 0;
  let rung = 0;
  let age = 0;
  let patience = 1;
  let hopeless = 0;
  let fine = false;
  return (ms: number) => {
    // The first moments go into loading and compiling.
    if ((age += ms) < 1800) return;
    sum += ms;
    if (++n < 60 * patience && sum < 2400 * patience) return;
    const mean = sum / n;
    sum = n = 0;
    if (mean < 21) {
      if (!fine && !rung) stage.refine();
      fine = true;
      return;
    }
    // Some browsers draw 30 pictures a second to save power; that is no reason,
    // and asking costs a few pictures itself.
    const cost = stage.cost();
    if (cost < 11) {
      patience = Math.min(patience * 4, 64);
      return;
    }
    patience = 1;
    // Too much for any of the steps below. Twice in a row, for a busy moment is no reason to give up.
    if (cost < (rung > 2 ? 45 : 150)) hopeless = 0;
    else if (++hopeless > 1) return giveUp();
    if (rung > 2) return;
    if (++rung === 1) light.uGlowOn.value = 0;
    else stage.ease();
  };
}

// First the words are painted, then the heavy work begins.
requestAnimationFrame(() =>
  setTimeout(() => {
    try {
      if (canDraw()) return start();
    } catch (e) {
      console.error(e);
      root.classList.remove('gl');
    }
    root.classList.add('flat');
  }),
);
