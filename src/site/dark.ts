import * as THREE from 'three';
import { SCALE } from '../audio/song';
import type { Sound } from '../audio/sound';
import type { Stone } from '../gl/cast';
import { light, smooth } from '../gl/light';
import type { Item, Line } from './line';
import { boxOf, isSmall, type Box, type Scene } from './scene';

/** A work on the page. */
export interface Work {
  el: HTMLElement;
  item: Item;
  /** Hangs large, with its screen on the wall beside it. */
  large: boolean;
  /** Where its charm hangs. */
  stage: HTMLElement;
  /** What it puts on a screen, for those that have something to show. */
  img: HTMLImageElement | null;
  screen: Box;
  /** All there is to read beside a large one. */
  words: Box;
  picture: THREE.Texture | null;
  asked: boolean;
}

/** Seconds until the room is dark, and until the picture is sharp, on the wall and in the hand. The way back is quicker. */
const DIM = 1.05;
const WALL = 1.5;
const HAND = 1.9;
const BACK = 2.1;

const root = document.documentElement;
const NOWHERE: Box = { x: 0, top: 0, width: 1, height: 1 };

/**
 * The room goes dark for one work, and its silver throws on the wall what the
 * work shows on a screen. A large one stays on the chain, in the last blade of
 * sun. A small one comes into the hand, and all the rest goes.
 */
export class Dark {
  readonly works: Work[];
  private readonly dialog = document.querySelector<HTMLDialogElement>('#hand')!;
  private readonly place = this.dialog.querySelector('.hand__stage')!;
  private readonly column = this.dialog.querySelector('.hand__words')!;
  private readonly title = this.dialog.querySelector('h2')!;
  private readonly more = this.dialog.querySelector('.hand__more')!;
  /** The one it is to be dark for, and the one it still is dark for. */
  private wanted: Work | null = null;
  private one: Work | null = null;
  /** Seconds the room has been getting dark. It stays so from one work to the next. */
  private room = 0;
  /** The same for the one it is dark for. */
  private t = 0;
  /** And for its charm, which may have to be loaded first. */
  private way = 0;
  private begun = false;
  /** The address of the one in the hand is a step of its own in the history. */
  private pushed = false;
  /** Where the hand is, its picture and its words. */
  private hand = NOWHERE;
  private screen = NOWHERE;
  private words = NOWHERE;

  /** `wake` asks for a new picture, for those who want no motion get none unasked. */
  constructor(private readonly scene: Scene, private readonly line: Line, private readonly sound: Sound, private readonly wake: () => void) {
    this.works = [...document.querySelectorAll<HTMLElement>('.work')].map((el) => {
      const large = el.matches('.work--large');
      return {
        el,
        item: line.add(el.dataset.figure!, el.dataset.stone as Stone, large ? 'large' : 'small'),
        large,
        stage: el.querySelector<HTMLElement>('.work__stage')!,
        img: el.querySelector('img'),
        screen: NOWHERE,
        words: NOWHERE,
        picture: null,
        asked: false,
      };
    });
    for (const work of this.works) {
      work.el.querySelector('.work__hold, .work__take button')!.addEventListener('click', () => {
        if (this.wanted === work) return this.end();
        this.show(work);
        this.line.strike(work.item, work.item.box.x + work.item.box.width * 0.6);
        this.sound.play('chime', SCALE[9 + (this.works.indexOf(work) % 7)]!, 0, 0.3, 0, 0.5);
      });
      // Someone who comes near may want to see it.
      if (!work.large) for (const near of ['pointerenter', 'focusin']) work.el.addEventListener(near, () => void this.fetch(work), { once: true });
    }
    this.dialog.addEventListener('close', () => {
      // It comes late. By then another one may be in the hand, or a large one in the light.
      if (!this.dialog.open && !this.wanted?.large) this.end();
    });
    this.dialog.addEventListener('scroll', wake, { passive: true });
    this.dialog.querySelector('.hand__back')!.addEventListener('click', () => this.dialog.close());
    addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.wanted?.large) this.end();
    });
    addEventListener('popstate', () => this.follow());
  }

  /** Where everything is on the page. */
  layout() {
    for (const work of this.works) {
      work.item.box = boxOf(work.stage);
      if (!work.large) continue;
      if (work.img) work.screen = boxOf(work.img);
      const above = boxOf(work.el.querySelector('.screen')!);
      const below = boxOf(work.el.querySelector('.work__words')!);
      work.words = { x: above.x, top: above.top, width: Math.max(above.width, below.width), height: below.top + below.height - above.top };
    }
  }

  /** Do as the address says. Without the scene everything is on the page, where the address leads anyway. */
  follow() {
    if (!root.classList.contains('gl')) return;
    const work = this.works.find(({ el }) => `#${el.id}` === location.hash) ?? null;
    if (work === this.wanted) return;
    this.end(true);
    if (work) this.show(work, true);
  }

  /** The room goes dark for this one. */
  show(work: Work, there = false) {
    if (this.wanted === work) return;
    this.end();
    this.wanted = work;
    this.line.load(work.item);
    void this.fetch(work);
    root.classList.add('dark');
    const { id } = work.el;
    if (work.large) {
      work.el.querySelector('.work__hold')!.setAttribute('aria-pressed', 'true');
      this.settle(work);
      if (!there) history.replaceState(null, '', `#${id}`);
    } else {
      const copy = (from: string) => [...work.el.querySelector(from)!.childNodes].map((n) => n.cloneNode(true));
      this.title.replaceChildren(...copy('h4'));
      this.more.replaceChildren(...copy('.work__more'));
      this.more.querySelector('img')?.setAttribute('loading', 'eager');
      this.dialog.classList.toggle('hand--bare', !work.img);
      root.classList.add('handed');
      this.dialog.showModal();
      this.dialog.focus();
      this.dialog.scrollTop = 0;
      if (!there) history.pushState(null, '', `#${id}`);
      this.pushed = !there;
    }
    this.sound.pad([51, 58, 65, 67], 0, 2, 0.03);
    this.wake();
  }

  /** The day comes back. `there` tells that the address has changed already. */
  end(there = false) {
    const work = this.wanted;
    if (!work) return;
    this.wanted = null;
    root.classList.remove('dark', 'handed');
    if (work.large) work.el.querySelector('.work__hold')!.setAttribute('aria-pressed', 'false');
    else this.dialog.close();
    if (!there) {
      if (this.pushed) history.back();
      else history.replaceState(null, '', location.pathname + location.search);
    }
    this.pushed = false;
    this.wake();
  }

  /** Bring charm and screen into the window together. */
  private settle({ stage, img }: Work) {
    const a = stage.getBoundingClientRect();
    const b = (img ?? stage).getBoundingClientRect();
    const top = Math.min(a.top, b.top);
    const bottom = Math.max(a.bottom, b.bottom + 70);
    if (top > -40 && bottom < innerHeight + 10) return;
    const room = innerHeight - (bottom - top);
    scrollTo({ top: scrollY + top - Math.max(0, room / 2), behavior: this.scene.still ? 'instant' : 'smooth' });
  }

  /** Have the screen of a work at hand. */
  private async fetch(work: Work) {
    if (work.asked || !work.img) return;
    work.asked = true;
    const img = new Image();
    img.src = work.img.src;
    try {
      await img.decode();
    } catch {
      setTimeout(() => (work.asked = false), 4000);
      return;
    }
    const picture = new THREE.Texture(img);
    picture.minFilter = THREE.LinearMipmapLinearFilter;
    picture.needsUpdate = true;
    this.scene.stage.renderer.initTexture(picture);
    work.picture = picture;
    this.wake();
  }

  /** Where the wall shows behind a point of the page. */
  private behind(x: number, y: number): [number, number] {
    const { stage } = this.scene;
    const { x: cx, y: cy } = stage.camera.position;
    const far = 1 - light.uWallZ.value / stage.distance;
    return [cx + (x - cx) * far, cy + (-y - cy) * far];
  }

  /** `top` and `view` are what the window shows of the page. Tells whether anything has changed. */
  step(dt: number, time: number, top: number, view: number): boolean {
    const { still, stage } = this.scene;
    const small = isSmall(this.scene);
    const was = this.room + this.t + this.way;
    const pace = still ? 6 : 1;
    if (!this.begun) {
      this.begun = true;
      // Whoever was quicker than the first picture finds the room dark.
      this.one = this.wanted;
      if (this.one) this.room = this.t = DIM;
    }
    if (this.one !== this.wanted) {
      this.t = Math.max(0, this.t - dt * BACK * pace);
      this.way = Math.min(this.way, this.t);
      if (!this.t) {
        if (this.one?.item.charm) this.one.item.charm.held = false;
        this.line.hold = null;
        this.one = this.wanted;
      }
    } else if (this.one) {
      this.t = Math.min(this.one.large ? WALL : HAND, this.t + dt * pace);
      const { charm } = this.one.item;
      if (charm) {
        charm.held = true;
        this.way = Math.min(this.t, this.way + dt * pace);
      }
    }
    this.room = this.wanted ? Math.min(DIM, this.room + dt * pace) : Math.min(this.room, this.t);
    const { one, t, way } = this;
    const hand = !!one && !one.large;
    light.uDim.value = smooth(0, DIM, this.room);
    light.uLamp.value = smooth(0, 0.5, t);
    light.uAway.value = hand ? smooth(0.05, 0.7, t) : 0;
    light.uSlant.value = -light.uSun.value.x * 0.72;
    const far = 1 - light.uWallZ.value / stage.distance;

    // By day the large one that is nearest throws its screen into the shade beside it.
    const middle = top + view / 2;
    let near: Work | null = null;
    let off = Infinity;
    for (const work of this.works) {
      const d = Math.abs(work.screen.top + work.screen.height / 2 - middle) / view;
      if (work.large && d < off) [near, off] = [work, d];
    }
    if (near && off < 1.5) void this.fetch(near);
    if (this.wanted?.large && (this.wanted !== near || off > 0.8)) this.end();
    let work = near;
    let screen = near?.screen ?? NOWHERE;
    let from = near?.item.box ?? NOWHERE;
    let bright = (1 - smooth(0.42, 0.78, off)) * light.uClear.value;
    let sharp = 1 - smooth(0.24, 0.55, off);

    if (one?.large) {
      const { box } = one.item;
      const [x, y] = this.behind(box.x + box.width / 2, box.top + box.height * (small ? 0.5 : 0.53));
      const wide = box.width * (small ? 0.36 : 0.34);
      // Its highest corner ends below the title.
      light.uBeam.value.set(x, y, wide, small ? Math.min(box.height * 0.44, box.height * 0.5 + 4 - wide * Math.abs(light.uSlant.value)) : box.height * 0.46);
      const lit = smooth(0, DIM, t);
      bright += (1 - bright) * lit;
      // It is lost on the way, and found again.
      sharp = (sharp + (1 - sharp) * lit) * (1 - 0.55 * Math.sin(Math.PI * smooth(0, WALL, t)));
    } else if (one) {
      if (this.dialog.open) {
        this.hand = boxOf(this.place);
        const img = this.more.querySelector('img');
        this.screen = img ? boxOf(img) : NOWHERE;
        this.words = boxOf(this.column);
      }
      const { hand } = this;
      const [x, y] = this.behind(hand.x + hand.width / 2, hand.top + hand.height * (small ? 0.44 : 0.5));
      const wide = hand.width * (small ? 0.27 : 0.3);
      // With the words below it, its lowest corner ends above them.
      const tall = small ? Math.min(hand.height * 0.46, hand.height * 0.56 + 6 - wide * Math.abs(light.uSlant.value)) : hand.height * 0.64;
      light.uBeam.value.set(x, y, wide, tall);
      const { charm } = one.item;
      if (charm && way) {
        const tall = -charm.lo[1];
        const wide = Math.max(-charm.lo[0], charm.hi[0]) * 2;
        const scale = Math.min((hand.height * 0.9) / tall, (hand.width * 0.72) / wide);
        this.line.hold = { it: one.item, k: still ? 1 : smooth(0, 0.95, way), x: hand.x + hand.width / 2, y: -(hand.top + (hand.height - tall * scale) / 2), scale };
      }
      bright *= 1 - smooth(0, 0.4, t);
      if (t > 0.5) {
        [work, screen, from] = [one, this.screen, hand];
        bright = smooth(0.6, 1.2, t);
        sharp = smooth(0.7, HAND, t);
      }
    }

    if (one) {
      const { x, top, width, height } = one.large ? one.words : this.words;
      light.uWords.value.set(...this.behind(x + width / 2, top + height / 2), (width / 2) * far, (height / 2) * far);
    }
    light.uThrow.value = work?.picture ? bright : 0;
    if (work?.picture && bright > 0) {
      light.uPicture.value = work.picture;
      light.uFocus.value = sharp;
      const [x, y] = this.behind(screen.x + screen.width / 2, screen.top + screen.height / 2);
      const sway = still ? 0 : work.item.angle * 150 + Math.sin(time * 0.6) * 1.5;
      light.uFrame.value.set(x + sway, y, (screen.width / 2) * far, (screen.height / 2) * far);
      light.uFrom.value.set(...this.behind(from.x + from.width / 2, from.top + from.height * 0.55));
    }
    return this.room + t + way !== was;
  }
}
