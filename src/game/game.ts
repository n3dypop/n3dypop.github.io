import * as THREE from 'three';
import { FINE, SCALE, STEP, Song } from '../audio/song';
import { now as clock, type Sound } from '../audio/sound';
import { Beads } from '../gl/beads';
import type { P3 } from '../gl/chain';
import { light } from '../gl/light';
import { Wires } from '../gl/wires';
import type { Daylight } from '../site/daylight';
import { isSmall, type Box, type Scene } from '../site/scene';
import { KINDS, SILVER } from './kinds';
import { Necklace, lengthOf, parse, sample, write, type Run, type Small } from './necklace';
import { Pit, type Bead } from './pit';
import { Rack } from './rack';
import { saveNecklace } from './save';
import { Strand } from './strand';

export interface Host {
  scene: Scene;
  sound: Sound;
  day: Daylight;
  /** Page position under a point of the window, at depth z. */
  toPage(clientX: number, clientY: number, z: number): THREE.Vector3;
  /** Playing may turn the sound on, unless the visitor has turned it off. */
  wantSound(): void;
}

type State = 'idle' | 'play' | 'ending' | 'done' | 'listen';

interface Pop {
  bead: Bead;
  at: number;
  /** What it comes apart into. */
  into: Small[];
}

/** A run of the necklace and when it sounds. */
interface Phrase {
  at: number;
  beads: Small[];
  run: Run;
  pan: number;
}

const MINUTE = 60;
const BARS = 24;
/** One bead never comes apart into more than this. */
const MOST = 8;
const BIG = 7;
/** Centimetres that go once round a neck. */
const NECK = 38;

const el = (id: string) => document.getElementById(id)!;
const both = (ja: string, en: string) => {
  const out = document.createDocumentFragment();
  for (const [lang, text] of [['ja', ja], ['en', en]] as const) {
    const s = document.createElement('span');
    s.lang = lang;
    text.split('\n').forEach((line, i) => s.append(...(i ? [document.createElement('br'), line] : [line])));
    out.append(s);
  }
  return out;
};
const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const keep = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Nothing is lost but the record.
  }
};

/** Beads come apart as notes, and are strung on the necklace above. */
export class Game {
  readonly necklace = new Necklace();
  private readonly pit = new Pit();
  private readonly rack = new Rack();
  private readonly beads = new Beads(3000);
  private readonly wires = new Wires(900);
  /** One long thread of it for the end of the page. */
  private readonly neck = new Strand();
  private neckPlace: { x: number; half: number; end: number; low: number; bead: number } | null = null;
  private readonly song: Song;
  private state: State = 'idle';
  private timed = false;
  private endsAt = Infinity;
  private pops: Pop[] = [];
  private gone: { bead: Bead; t: number }[] = [];
  private rain: { at: number; kind: number }[] = [];
  private moons: { at: number; x: number; y: number }[] = [];
  private full = 50;
  private left = 0;
  private floor = 0;
  private depth = 20;
  private field: Box = { x: 0, top: 0, width: 0, height: 0 };
  private pointer: { x: number; y: number; mouse: boolean; t: number } | null = null;
  private chosen: Bead | null = null;
  private met = false;
  private quietSince = 0;
  private phrases: Phrase[] = [];
  private knocked = 0;
  /** Seconds since the game was last in sight. */
  private away = 0;
  private readonly ui = {
    field: el('field'),
    board: el('board'),
    menu: el('menu'),
    score: el('score'),
    rest: el('rest'),
    left: el('left'),
    stop: el('stop'),
    done: el('done'),
    doneScore: el('done-score'),
    doneNote: el('done-note'),
    again: el('again') as HTMLButtonElement,
    save: el('save') as HTMLButtonElement,
    say: el('say'),
  };

  constructor(private readonly host: Host) {
    this.song = new Song(host.sound);
    host.scene.stage.scene.add(this.rack.mesh, this.wires.mesh, this.beads.mesh, this.beads.shade);
    this.listen();
    this.show('idle');
    this.necklace.onLand = (bead, x) => {
      if (this.state !== 'idle' && this.state !== 'listen') this.ui.score.textContent = String(lengthOf(this.necklace.landed));
      host.sound.hit('clink', 0, 0.034 + 0.016 * bead.size, (x / host.scene.width - 0.5) * 0.9, 0.2, 0.9 + Math.random() * 0.3);
    };
    this.pit.onKnock = (strength, x) => {
      const t = clock();
      if (t < this.knocked + 0.075) return;
      this.knocked = t;
      host.sound.hit('clack', 0, 0.012 + 0.05 * strength ** 1.6, (x / this.pit.width - 0.5) * 0.8, 0.12, 0.82 + Math.random() * 0.4);
    };
  }

  private ready = false;
  /** Stays out of sight until the card knows how to paint it. */
  async prepare() {
    await this.host.scene.stage.prepare([this.rack.mesh, this.wires.mesh, this.beads.mesh, this.beads.shade]);
    this.ready = true;
  }

  /** Something is moving that the visitor asked for. */
  get active() {
    return this.state === 'play' || this.state === 'ending' || this.state === 'listen' || this.necklace.busy || this.gone.length > 0;
  }

  // -------------------------------------------------------------- layout

  /** `rail`: the two nails over the game. `neck`: the two round the moon, and how deep there is room. */
  layout(field: Box, rail: { left: P3; right: P3; sag: number }, neck: { left: P3; right: P3; low: number }) {
    const { width } = this.host.scene;
    const small = isSmall(this.host.scene);
    const moved = Math.abs(field.top - this.field.top);
    this.field = field;
    const r = small ? THREE.MathUtils.clamp(width * 0.07, 22, 30) : 36;
    const wide = small ? width - 48 : Math.min(760, width - 220);
    const pile = field.height * (small ? 0.4 : 0.42);
    this.full = Math.round(THREE.MathUtils.clamp((wide * pile * 0.84) / (Math.PI * r * r), 24, 68));
    this.left = (width - wide) / 2;
    this.floor = -(field.top + field.height - 40);
    this.depth = light.uWallZ.value + r + (small ? 12 : 20);
    this.pit.resize(wide, rail.left[1] - this.floor + r, r);
    this.rack.build({ left: this.left, floor: this.floor, wide, tall: pile * 1.06, r, z: this.depth, wire: small ? 1.7 : 2.4 });

    const bead = small ? 4.3 : 6.6;
    this.necklace.layout({
      left: rail.left,
      right: rail.right,
      first: rail.sag + bead * 5.2,
      tall: rail.left[1] - this.floor - pile - r * 1.1,
      bead,
      z: light.uWallZ.value + (small ? 12 : 19),
    });
    this.neckPlace = {
      x: (neck.left[0] + neck.right[0]) / 2,
      half: (neck.right[0] - neck.left[0]) / 2,
      end: neck.left[1] - 5,
      low: neck.low,
      bead: small ? 4.6 : 6.8,
    };
    if (!this.necklace.count && this.state === 'idle') this.recall();
    else this.wear();
    if (this.host.scene.still && !this.pit.beads.length) this.fillAtOnce();
    this.placeMenu();
    this.ui.field.style.setProperty('--nail', `${Math.round(rail.left[0])}px`);
    // A turned phone or a new window size must not take the game away.
    if (this.state === 'play' && moved > 40) this.bring('instant');
  }

  /** Scroll so that the whole game is in sight. */
  private bring(behavior: ScrollBehavior) {
    scrollTo({ top: this.field.top - Math.max(0, (innerHeight - this.field.height) / 2), behavior });
  }

  private recall() {
    const kept = parse(read('necklace'));
    this.necklace.show(kept ? [{ runs: kept }] : sample());
    this.wear();
  }

  /** Hang one thread of the necklace round the moon: some of every part of it. */
  private wear() {
    const at = this.neckPlace;
    if (!at) return;
    const { neck } = this;
    neck.hang(at.x, at.half, at.end, at.low, light.uWallZ.value + at.bead + 5);
    neck.room = (neck.long * 0.985) / at.bead;
    neck.beads.length = neck.taken = 0;
    const runs = this.necklace.read().map((p) => p.run);
    if (!runs.length) return;
    // Each part gives a few beads; how many parts that makes goes by the room.
    const few = 7;
    const parts = Math.max(1, Math.floor(neck.room / ((few * 0.9 + 0.44) * 1)));
    let k = 0;
    for (let i = 0; ; i++) {
      const from = runs[Math.floor((i * Math.max(1, runs.length / parts)) % runs.length)]!;
      const count = Math.min(few, Math.max(3, from.count));
      const run: Run = { ...from, count, left: i % 2 === 1 };
      for (let j = 0; j <= count; j++) {
        const spacer = j === count;
        const size = spacer ? 0.44 : 0.74 + 0.26 * Math.sin((Math.PI * (j + 0.5)) / count);
        if (!neck.fits(size)) {
          neck.settle(at.bead);
          for (const b of neck.beads) b.s = b.want;
          return;
        }
        neck.put({ kind: spacer ? SILVER : run.kind, size, run, spacer, strand: neck, spin: k++ * 2.4, s: 0, v: 0, want: 0, glow: 0, state: 'strung' }, run.left);
      }
    }
  }

  private fillAtOnce() {
    for (let i = 0; i < this.full; i++) {
      for (let k = 0; k < 6 || !this.spawn(this.nextKind()); k++) this.pit.step(1 / 60);
    }
    for (let k = 0; k < 150; k++) this.pit.step(1 / 60);
  }

  // -------------------------------------------------------------- playing

  private show(state: State) {
    this.state = state;
    const { ui } = this;
    const held = document.activeElement === ui.stop;
    ui.field.dataset.state = state === 'ending' || state === 'listen' ? 'play' : state;
    ui.stop.hidden = state !== 'play' && state !== 'listen';
    ui.rest.hidden = !(this.timed && (state === 'play' || state === 'ending'));
    ui.board.tabIndex = state === 'play' ? 0 : -1;
    // A button that goes away must not take the focus along.
    if (held && ui.stop.hidden) ui.board.focus({ preventScroll: true });
    if (state !== 'play') this.chosen = null;
    this.placeMenu();
  }

  /** The buttons hang below the necklace, so that it stays in sight. */
  private placeMenu() {
    const { menu } = this.ui;
    if (this.state !== 'idle' && this.state !== 'done') return;
    const top = -this.necklace.foot - this.field.top + 34;
    menu.style.top = `${Math.round(Math.min(top, this.field.height - menu.offsetHeight - 12))}px`;
  }

  start(timed: boolean) {
    if (this.state === 'play' || this.state === 'ending') return;
    const { ui, host } = this;
    host.wantSound();
    void host.sound.warm([['bell', 57, 96], ['pon', 57, 96], ['stone', 57, 96], ['pearl', 57, 96], ['keys', 54, 72], ['bass', 39, 60], ['glass', 69, 87], ['chime', 72, 96]]);
    this.timed = timed;
    const t = clock();
    const at = t + 0.3;
    this.song.begin(at, timed ? BARS : Infinity);
    this.endsAt = timed ? at + MINUTE : Infinity;
    this.pops = [];
    this.necklace.cut(!host.scene.still);
    for (let i = 0; i < 9; i++) host.sound.hit('clink', t + 0.03 + i * 0.05 + Math.random() * 0.03, 0.05 - i * 0.004, Math.random() - 0.5, 0.3, 0.7 + Math.random() * 0.5);
    ui.score.textContent = '0';
    ui.left.textContent = String(MINUTE);
    ui.done.hidden = true;
    ui.again.hidden = ui.save.hidden = true;
    this.quietSince = 0;
    this.show('play');
    this.bring(host.scene.still ? 'instant' : 'smooth');
    ui.board.focus({ preventScroll: true });
    for (const p of this.pit.beads) p.vy += this.pit.radius * (6 + Math.random() * 6);
    this.fill(t, 0.02);
  }

  /** Rain until the frame is full again. */
  private fill(from: number, apart: number) {
    const missing = this.full - this.pit.beads.filter((p) => !p.due).length - this.rain.length;
    for (let i = 0; i < missing; i++) this.rain.push({ at: from + i * apart, kind: this.nextKind() });
  }

  private lastKind = 0;
  /** Mostly chance, but stones like company. */
  private nextKind() {
    if (Math.random() > 0.34) this.lastKind = Math.floor(Math.random() * 4);
    return this.lastKind;
  }

  /** Let one fall in, if there is room for it: two in one place would throw each other out. */
  private spawn(kind: number): boolean {
    const { radius: r, width, height, beads } = this.pit;
    let x = width / 2;
    let room = -1;
    for (let i = 0; i < 7; i++) {
      const at = r + (width - 2 * r) * Math.random();
      let d = width;
      for (const p of beads) if (p.y > height - r * 3) d = Math.min(d, Math.abs(p.x - at));
      if (d > room) [room, x] = [d, at];
    }
    if (room < r * 1.9) return false;
    const p = this.pit.add(x, height, kind);
    p.vx = (Math.random() - 0.5) * r * 5;
    p.vy = -r * 16;
    return true;
  }

  tap(bead: Bead | null) {
    if (!bead || bead.due || this.state !== 'play') return;
    const t = clock();
    const { pit, song, host } = this;
    const moon = bead.kind === SILVER;
    const group = moon ? this.eclipse(bead) : pit.gathering(bead);
    const n = group.length;
    const x01 = bead.x / pit.width;
    const grid = song.snap(t + FINE * 0.35);
    const { voice, gain } = KINDS[bead.kind]!;

    const lowest = Math.max(1, Math.min(song.chordTone(4 + Math.round(x01 * 5), t), SCALE.length - n));
    const gives = group.map((_, k) => (moon ? Math.min(MOST, 3 + (k >> 1)) : Math.min(MOST, k + 1)));
    const total = gives.reduce((a, b) => a + b, 0);
    // A silver ball strings what it takes along, stone by stone.
    const strung = moon
      ? group.map((p, k) => this.necklace.string({ kind: p.kind, count: gives[k]!, note: Math.min(SCALE.length - 1, lowest + k), left: k % 2 === 0 }))
      : [this.necklace.string({ kind: bead.kind, count: total, note: lowest, left: x01 < 0.5 })];
    const all = strung[0]!;
    let used = 0;
    group.forEach((p, k) => {
      const at = k ? grid + (k - 1) * FINE : t;
      const last = k === n - 1;
      const into = moon ? strung[k]! : all.slice(used, last ? all.length : used + gives[k]!);
      used += gives[k]!;
      p.due = at;
      this.pops.push({ bead: p, at, into });
      // Up the scale, and back down when it runs out.
      const top = SCALE.length - 1;
      const i = lowest + k <= top ? lowest + k : top - ((lowest + k - top) % 6);
      const crown = last && n > 2;
      host.sound.play(voice, SCALE[i]!, k ? at : 0, gain * (k === 0 ? 0.46 : 0.29 + 0.13 * (k / n) + (crown ? 0.08 : 0)), (p.x / pit.width - 0.5) * 0.9, 0.24 + 0.02 * Math.min(k, 9));
      if (crown && n >= 4) host.sound.play('glass', SCALE[song.chordTone(Math.min(top, i + 2), at)]!, at + FINE, 0.12, (x01 - 0.5) * 0.6, 0.7);
    });
    const end = grid + (n - 1) * FINE;
    if (moon || n >= BIG) {
      for (let k = 0; k < 9; k++) host.sound.play('chime', SCALE[8 + k]! + (moon ? 0 : 12) * (k > 4 ? 0 : 1), (moon ? t : end) + 0.03 + k * FINE * 0.5, 0.06 + k * 0.005, -0.4 + k * 0.1, 0.75);
    }
    if (!moon && n >= BIG) this.moons.push({ at: end + 0.05, x: bead.x, y: bead.y });
    for (let k = 0; k < n; k++) this.rain.push({ at: end + 0.25 + k * STEP * 0.5, kind: this.nextKind() });
    if (n >= 4) this.praise(bead, n, total);
    const cm = lengthOf(this.necklace.count);
    this.say(`${n}個。ぜんぶで${cm}cm。`, `${n} beads, ${cm} cm in all.`);
    if (this.chosen === bead) this.chosen = null;
  }

  /** A silver ball takes everything near it along, and other silver balls with it. */
  private eclipse(from: Bead): Bead[] {
    const out = [from];
    for (let i = 0; i < out.length; i++) {
      if (out[i]!.kind !== SILVER) continue;
      for (const p of this.pit.within(out[i]!, this.pit.radius * 4.1)) if (!out.includes(p)) out.push(p);
    }
    return out;
  }

  private praise(bead: Bead, n: number, total: number) {
    this.ui.field.querySelector('.field__gain')?.remove();
    const b = document.createElement('b');
    b.className = 'field__gain';
    b.append(both(`${n}個で${lengthOf(total)} cm`, `${n} for ${lengthOf(total)} cm`));
    b.setAttribute('aria-hidden', 'true');
    b.style.left = `${THREE.MathUtils.clamp(this.left + bead.x, 70, this.field.width - 70)}px`;
    b.style.top = `${-(this.floor + bead.y) - this.field.top}px`;
    this.ui.field.append(b);
    setTimeout(() => b.remove(), 1500);
  }

  /** The end: what is left comes apart in one sweep. */
  private finish(at: number) {
    if (this.state !== 'play') return;
    this.show('ending');
    this.rain.length = 0;
    this.moons.length = 0;
    const rest = this.pit.beads.filter((p) => !p.due).sort((a, b) => a.x + a.y * 0.5 - b.x - b.y * 0.5);
    rest.forEach((p, i) => {
      p.due = at + i * 0.034;
      const note = 3 + Math.floor((i / rest.length) * 15);
      this.pops.push({ bead: p, at: p.due, into: this.necklace.string({ kind: p.kind, count: 1, note, left: i % 2 === 0 }) });
      if (i % 2 === 0) this.host.sound.play(KINDS[p.kind]!.voice, SCALE[note]!, p.due, 0.13, (p.x / this.pit.width - 0.5) * 0.9, 0.5);
    });
  }

  private done() {
    const { ui, necklace } = this;
    const cm = lengthOf(necklace.count);
    const best = Number(read('longest')) || 0;
    this.show('done');
    ui.doneScore.textContent = ui.score.textContent = String(cm);
    const record = this.timed && cm > best;
    if (record) keep('longest', String(cm));
    const rounds = Math.max(1, Math.floor(cm / NECK));
    const times = rounds === 1 ? 'once' : rounds === 2 ? 'twice' : `${rounds} times`;
    const [ja, en] = !this.timed
      ? ['ゆっくりつないだネックレスです。', 'Strung without hurry.']
      : record && best
        ? [`これまでの${best} cmをこえました。`, `Longer than your ${best} cm so far.`]
        : record
          ? ['はじめてのネックレスです。', 'Your first necklace.']
          : [`いちばん長いのは${best} cmです。`, `Your longest is ${best} cm.`];
    ui.doneNote.replaceChildren(
      both(
        `${cm < NECK ? '手首に巻ける長さ。' : `首に${rounds}周できる長さ。`}${ja}\n下の三日月にも、かけてあります。`,
        `${cm < NECK ? 'Long enough for a wrist.' : `It goes round a neck ${times}.`} ${en}\nThe crescent below wears it, too.`,
      ),
    );
    ui.done.hidden = ui.again.hidden = ui.save.hidden = false;
    keep('necklace', write(necklace.runs.slice(-400)));
    this.wear();
    this.placeMenu();
    // Not if the visitor has gone on to something else.
    if (ui.field.contains(document.activeElement)) ui.done.focus({ preventScroll: true });
    this.fill(clock() + 0.4, 0.07);
  }

  // -------------------------------------------------------------- the necklace as a score

  /** Read it from left to right, thread by thread: the longer a run, the longer its note. */
  private hear() {
    if (this.state !== 'done' && this.state !== 'idle') return;
    const { sound, scene } = this.host;
    this.host.wantSound();
    void sound.warm([['box', 54, 96], ['keys', 54, 72]]);
    const parts = this.necklace.read();
    const steps = (n: number) => (n < 3 ? 1 : n < 12 ? 2 : n < 24 ? 3 : 4);
    const bars = 8;
    // Not all of a long one: evenly spread parts of it.
    const whole = parts.reduce((sum, p) => sum + steps(p.beads.length), 0);
    const share = Math.min(1, (bars * 16) / whole);
    const at = clock() + 0.35;
    let step = 0;
    let owed = 0;
    this.phrases = [];
    for (const { beads, run } of parts) {
      if ((owed += share) < 1) continue;
      owed -= 1;
      if (step >= bars * 16) break;
      this.phrases.push({ at: at + step * STEP, beads, run, pan: (beads[0]!.strand.at(beads[0]!.s).x / scene.width - 0.5) * 1.1 });
      step += steps(beads.length);
    }
    this.timed = false;
    this.show('listen');
    this.song.begin(at, Math.max(1, Math.ceil(step / 16)), true);
    this.ui.stop.focus({ preventScroll: true });
  }

  private playNecklace(t: number) {
    while (this.phrases.length && t >= this.phrases[0]!.at - 0.04) {
      const { at, beads, run, pan } = this.phrases.shift()!;
      const i = this.song.chordTone(run.note, at);
      const { sound } = this.host;
      sound.play('box', SCALE[i]!, at, 0.3, pan, 0.5);
      if (beads.length > 5) sound.play('box', SCALE[this.song.chordTone(Math.min(SCALE.length - 1, i + 2), at)]!, at + STEP, 0.17, pan, 0.55);
      if (beads.length > 14) sound.play('box', SCALE[this.song.chordTone(Math.min(SCALE.length - 1, i + 4), at)]!, at + STEP * 2, 0.15, pan, 0.55);
      beads.forEach((b, k) => (b.glow = 1 + Math.min(k, 24) * 0.07));
      const mid = beads[beads.length >> 1]!;
      mid.strand.kick(mid.s, -34);
      if (!this.phrases.length) this.quietSince = at;
    }
  }

  // -------------------------------------------------------------- input

  private inside(e: PointerEvent | MouseEvent) {
    const p = this.host.toPage(e.clientX, e.clientY, this.depth);
    return { x: p.x - this.left, y: p.y - this.floor };
  }

  /** A hand along the threads is a harp. */
  private strum(e: PointerEvent, was: { x: number; y: number }) {
    const { z } = this.necklace.strands[0] ?? { z: 0 };
    const p = this.host.toPage(e.clientX, e.clientY, z);
    const beads = this.necklace.touch(this.left + was.x, this.floor + was.y, p.x, p.y);
    beads.slice(0, 4).forEach((b, k) => {
      b.glow = Math.max(b.glow, 0.9);
      const { voice, gain } = KINDS[b.kind]!;
      this.host.sound.play(voice, SCALE[b.run.note]!, k ? clock() + k * 0.045 : 0, gain * 0.2, (p.x / this.host.scene.width - 0.5) * 0.9, 0.5);
    });
  }

  private listen() {
    const { ui } = this;
    el('start').addEventListener('click', () => this.start(true));
    el('calm').addEventListener('click', () => this.start(false));
    ui.again.addEventListener('click', () => this.hear());
    ui.save.addEventListener('click', () => {
      ui.save.disabled = true;
      void saveNecklace(this.host.scene.stage, this.host.day, this.necklace.runs, lengthOf(this.necklace.count)).finally(() => (ui.save.disabled = false));
    });
    ui.stop.addEventListener('click', () => {
      if (this.state === 'listen') {
        this.song.stop();
        this.phrases = [];
        this.quietSince = -Infinity;
        return;
      }
      const t = clock();
      const beat = this.song.start + Math.ceil(this.song.beat(t + 0.05)) * STEP * 4;
      this.song.stop();
      this.song.end(beat);
      this.finish(beat);
    });
    ui.board.addEventListener('pointermove', (e) => {
      const at = this.inside(e);
      const t = clock();
      const was = this.pointer;
      if (was && this.state !== 'play' && this.state !== 'ending') {
        const dt = Math.max(0.004, t - was.t);
        const k = 0.05;
        if (e.pointerType === 'mouse') this.pit.stir(at.x, at.y, ((at.x - was.x) / dt) * k, ((at.y - was.y) / dt) * k, this.pit.radius * 0.6);
        if (!this.host.scene.still) this.strum(e, was);
      }
      this.pointer = { ...at, mouse: e.pointerType === 'mouse', t };
      if (this.pointer.mouse) this.chosen = null;
    });
    ui.board.addEventListener('pointerleave', () => (this.pointer = null));
    ui.board.addEventListener('pointerdown', (e) => {
      const at = this.inside(e);
      this.pointer = { ...at, mouse: e.pointerType === 'mouse', t: clock() };
      if (this.state !== 'play') return;
      const bead = this.pit.at(at.x, at.y, 1.3);
      if (bead) this.tap(bead);
      else this.pit.stir(at.x, at.y, 0, 300, this.pit.radius * 2);
    });
    ui.board.addEventListener('click', (e) => {
      // Touching the pile is as good as pressing the button.
      if (this.state !== 'idle' && this.state !== 'done') return;
      const at = this.inside(e);
      const bead = this.pit.at(at.x, at.y, 1.1);
      if (!bead) return;
      this.start(false);
      this.tap(bead);
    });
    ui.board.addEventListener('keydown', (e) => {
      if (this.state !== 'play') return;
      const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (way) {
        e.preventDefault();
        const from = this.chosen && !this.chosen.due ? this.chosen : null;
        this.chosen = from ? this.pit.toward(from, way[0]!, way[1]!) : this.pit.at(this.pit.width / 2, this.pit.radius * 4, 99);
        this.pointer = null;
        if (this.chosen) {
          const k = KINDS[this.chosen.kind]!;
          const n = this.group(this.chosen).length;
          this.say(`${k.ja}、${n}個`, `${k.en}, ${n}`);
        }
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (e.repeat) return;
        const from = this.chosen;
        this.tap(from ?? this.pit.at(this.pit.width / 2, this.pit.radius * 4, 99));
        if (from) this.chosen = this.pit.at(from.x, from.y, 99);
      } else if (e.key === 'Escape') ui.stop.click();
    });
  }

  /** What comes apart together with a bead. */
  private group(bead: Bead) {
    return bead.kind === SILVER ? this.eclipse(bead) : this.pit.gathering(bead);
  }

  private say(ja: string, en: string) {
    this.ui.say.textContent = document.documentElement.dataset.lang === 'en' ? en : ja;
  }

  // -------------------------------------------------------------- frames

  step(dt: number, time: number, top: number, bottom: number) {
    const near = this.field.top - 200 < bottom && this.field.top + this.field.height + 100 > top;
    const at = this.neckPlace;
    const last = !!at && -at.end - 60 < bottom && -at.low + 60 > top;
    // Not while a work is in the hand and all the rest has gone into the dark.
    const seen = this.ready && light.uAway.value < 1;
    this.rack.mesh.visible = near && seen;
    const t = clock();
    this.song.tick(t);
    if (!near) {
      // Whoever scrolls away has finished; a new window size only passes through here.
      this.away += dt;
      if (this.state === 'play' && this.away > 0.7) this.ui.stop.click();
    } else this.away = 0;
    if (near || this.active) this.play(t, dt, near);

    const { beads, wires } = this;
    beads.begin();
    wires.begin();
    if (near && seen) this.draw(t, dt, time);
    if (last && seen) {
      if (!this.host.scene.still) {
        this.neck.kick(this.neck.long * 0.3 * Math.sin(time * 0.31), Math.sin(time * 0.9) * 0.8);
        this.neck.step(dt);
      }
      this.neck.draw(beads, wires, at.bead, 0.8);
    }
    beads.end();
    wires.end();
  }

  private play(t: number, dt: number, near: boolean) {
    if (!this.met && near) {
      this.met = true;
      if (!this.pit.beads.length) this.fill(t + 0.1, 0.045);
    }
    if (this.state === 'play') {
      if (this.timed) this.ui.left.textContent = String(Math.max(0, Math.min(MINUTE, Math.ceil(this.endsAt - t))));
      if (t >= this.endsAt - 0.02) this.finish(this.endsAt);
    } else if (this.state === 'listen') {
      this.playNecklace(t);
      if (!this.phrases.length && t > this.quietSince + 2.6) {
        this.show('done');
        this.ui.again.focus({ preventScroll: true });
      }
    }
    this.comeApart(t);
    this.rain = this.rain.filter((d) => d.at > t || !this.spawn(d.kind));
    this.moons = this.moons.filter((m) => m.at > t || (this.pit.add(m.x, m.y, SILVER, this.pit.radius * 1.14), false));
    this.pit.step(dt);
    this.necklace.step(t, dt, this.floor - 60);

    if (this.state === 'ending' && !this.pops.length && !this.necklace.busy) {
      this.quietSince ||= t;
      if (t > this.quietSince + 0.5) this.done();
    }
  }

  private comeApart(t: number) {
    this.pops = this.pops.filter((pop) => {
      if (pop.at > t) return true;
      const p = pop.bead;
      this.pit.remove(p);
      this.pit.shove(p, this.pit.radius * (this.state === 'ending' ? 2 : 9));
      this.gone.push({ bead: p, t: 0 });
      pop.into.forEach((b, k) => this.necklace.launch(b, this.left + p.x, this.floor + p.y, this.depth, p.r, t + k * 0.045));
      return false;
    });
  }

  private draw(t: number, dt: number, time: number) {
    const { beads, wires, pit } = this;
    const beat = this.state === 'play' || this.state === 'ending' ? this.song.beat(t) : -1;
    const pulse = beat > 0 ? Math.exp(-5 * (beat % 1)) * 0.1 : 0;

    // What would come apart at a touch.
    const under = this.chosen ?? (this.state === 'play' && this.pointer?.mouse ? pit.at(this.pointer.x, this.pointer.y, 1) : null);
    const lit = new Set(under ? this.group(under) : []);
    if (this.chosen) this.ring(this.chosen, time);

    const put = (p: Bead, size: number, glow: number) => {
      const c = Math.cos(p.roll / 2);
      const s = Math.sin(p.roll / 2);
      const [x, y, z, w] = p.lie;
      beads.add(p.kind, this.left + p.x, this.floor + p.y, this.depth, p.r * size, c * x - s * y, c * y + s * x, c * z + s * w, c * w - s * z, glow);
    };
    for (const p of pit.beads) {
      p.glow += ((lit.has(p) ? 0.5 : 0) - p.glow) * Math.min(1, dt * 16);
      put(p, 0.99, p.glow + pulse);
      for (let i = 0; i < p.beside.length; i += 2) beads.beside(p.beside[i]!, (2.7 - p.beside[i + 1]!) / 0.7);
    }
    this.gone = this.gone.filter((g) => {
      g.t += dt / 0.24;
      if (g.t < 1) put(g.bead, (1 - g.t) ** 0.6, 1.1 - g.t * 0.6);
      return g.t < 1;
    });
    this.necklace.draw(beads, wires, t);
  }

  /** A silver ring round the bead the keys have chosen. */
  private ring(p: Bead, time: number) {
    const r = p.r * (1.12 + 0.025 * Math.sin(time * 5));
    const n = 28;
    const at = (i: number) => [this.left + p.x + Math.cos((i / n) * Math.PI * 2) * r, this.floor + p.y + Math.sin((i / n) * Math.PI * 2) * r] as const;
    for (let i = 0; i < n; i++) {
      const [ax, ay] = at(i);
      const [bx, by] = at(i + 1);
      const z = this.depth + p.r * 0.5;
      this.wires.add(ax, ay, z, 1.8, bx, by, z, 1.8);
    }
  }
}
