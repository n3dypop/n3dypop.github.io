import * as THREE from 'three';
import type { Figure } from '../gl/cast';
import type { Item } from './line';

/** What a charm does besides swinging. */
export interface Move {
  /** Units it hangs from the wall, if more than its own depth. */
  deep?: number;
  step(dt: number, time: number, it: Item): void;
  strike?(): void;
}

const part = (f: Figure, name: string) => f.parts.get(name)!;
/** Something loose on a pivot. */
const loose = () => ({ a: 0, v: 0 });

export const MOVES: Record<string, (f: Figure) => Move> = {
  /** The fan runs slowly, and faster when it is touched. */
  casebmc(f) {
    const fan = part(f, 'fan');
    let spin = 1;
    return {
      step(dt, _t, it) {
        spin += (1 + it.held * 2 - spin) * Math.min(1, dt * 0.9);
        fan.rotation.z -= dt * 1.5 * spin;
      },
      strike: () => (spin = Math.min(16, spin + 9)),
    };
  },

  /** Three trays on one rod. */
  'casebmc-server'(f) {
    const trays = [0, 1, 2].map((i) => ({ g: part(f, `slab${i}`), ...loose() }));
    return {
      deep: 8.4,
      step(dt, time, it) {
        trays.forEach((s, i) => {
          const want = 0.13 * Math.sin(time * 0.5 + i * 1.9 + it.phase) + it.held * (i - 1) * 0.42;
          s.v += ((want - s.a) * 14 - s.v * 2.2) * dt;
          s.a += s.v * dt;
          s.g.rotation.y = s.a;
        });
      },
      strike: () => trays.forEach((s, i) => (s.v += [5, -4, 6][i]!)),
    };
  },

  /** A whisk is spun between the palms. */
  matea(f) {
    const body = part(f, 'body');
    const s = loose();
    return {
      step(dt) {
        s.v += (-26 * Math.sin(s.a) - 1.5 * s.v) * dt;
        s.a += s.v * dt;
        body.rotation.y = s.a;
      },
      strike: () => (s.v += 17),
    };
  },

  /** Two plugs on their cords. */
  cableloom(f) {
    const two = ['a', 'b'].map((n) => ({ g: part(f, n), ...loose() }));
    return {
      step(dt, time, it) {
        two.forEach((s, i) => {
          const want = (i ? 1 : -1) * 0.12 * it.held + 0.018 * Math.sin(time * 0.9 + i * 2);
          s.v += ((want - s.a) * 22 - s.v * 1.6) * dt;
          s.a += s.v * dt;
          // They knock against each other.
          s.a = i ? Math.max(-0.06, s.a) : Math.min(0.06, s.a);
          s.g.rotation.z = s.a;
        });
      },
      strike() {
        two[0]!.v -= 2.4;
        two[1]!.v += 2.8;
      },
    };
  },

  /** Three rings that keep level by themselves. */
  'repo-autopilot'(f) {
    const [one, two, rotor] = ['ring1', 'ring1/ring2', 'ring1/ring2/rotor'].map((n) => part(f, n));
    let push = 0;
    let turn = 0;
    return {
      deep: 6.4,
      step(dt, time, it) {
        push *= Math.exp(-dt * 0.7);
        const wide = 0.34 + 0.24 * Math.min(1, push + it.held * 0.5);
        turn += dt * (0.55 + 3.4 * push);
        one!.rotation.y = wide * Math.sin(turn + it.phase);
        two!.rotation.x = wide * 1.15 * Math.sin(turn * 0.83 + 1.1);
        rotor!.rotation.y = (time * 0.35 + turn) * 0.8;
      },
      strike: () => (push = 1),
    };
  },

  /** Two beats, as hearts have. */
  codexpulse(f) {
    let fast = 0;
    let at = 0;
    return {
      step(dt, _t, it) {
        fast *= Math.exp(-dt * 0.35);
        at = (at + dt * (0.95 + 1.1 * fast + 0.25 * it.held)) % 1;
        const beat = Math.exp(-((at - 0.12) ** 2) / 0.0028) + 0.5 * Math.exp(-((at - 0.32) ** 2) / 0.004);
        f.root.scale.setScalar(it.drawn * (1 + 0.045 * beat));
      },
      strike: () => (fast = 1),
    };
  },

  /** An iris that opens for a pointer, and winks when it is touched. */
  'media-studio'(f) {
    const blades = Array.from({ length: 8 }, (_, i) => part(f, `blade${i}`));
    /** How far the blades are turned. Below -0.35 and above 0.2 they would stick out of the ring. */
    let open = -0.155;
    let flash = 0;
    return {
      step(dt, time, it) {
        flash = Math.max(0, flash - dt * 1.6);
        const want = flash > 0.45 ? -0.35 : THREE.MathUtils.lerp(-0.136 + 0.062 * Math.sin(time * 0.5), 0.2, it.held);
        open += (want - open) * Math.min(1, dt * (flash > 0 ? 16 : 5));
        for (const b of blades) b.rotation.z = open;
      },
      strike: () => (flash = 1),
    };
  },

  /** Two rings through each other: the lower one swings by itself. */
  'agent-combination'(f) {
    const low = part(f, 'low');
    const s = loose();
    return {
      step(dt, _t, it) {
        s.v += (-24 * (s.a + it.angle * 0.9) - 1.1 * s.v - it.speed * 2.2) * dt;
        s.a = THREE.MathUtils.clamp(s.a + s.v * dt, -0.5, 0.5);
        low.rotation.z = s.a;
      },
      strike: () => (s.v += 2.6),
    };
  },

  /** What is left in the bottle stays level. */
  headroom(f) {
    const at = new THREE.Vector3();
    let tilt = 0;
    let v = 0;
    let turned = 0;
    return {
      step(dt, _t, it) {
        const u = f.liquid?.uniforms;
        if (!u) return;
        v += (-70 * tilt - 2.2 * v - (it.speed - turned) * 9) * dt;
        turned = it.speed;
        tilt = THREE.MathUtils.clamp(tilt + v * dt, -0.32, 0.32);
        const box = u.uInside.value;
        // Two thirds full.
        at.set(box.x, box.y + box.w * 0.36, 0);
        f.root.updateMatrixWorld();
        f.root.localToWorld(at);
        u.uLevel.value.set(at.x, at.y, tilt, box.w * it.drawn);
      },
      strike: () => (v += 2.4),
    };
  },

  /** A key turns in its lock. */
  vault(f) {
    const body = part(f, 'body');
    const s = loose();
    return {
      step(dt) {
        s.v += (-60 * Math.sin(s.a * 2) * 0.5 - 4.2 * s.v) * dt;
        s.a += s.v * dt;
        body.rotation.y = s.a;
      },
      strike: () => (s.v += 14),
    };
  },

  /** The pearl in the mouth of the moon. */
  crescent(f) {
    const drop = part(f, 'drop');
    const s = loose();
    return {
      step(dt, time, it) {
        s.v += (-22 * (s.a + it.angle) - 0.9 * s.v - it.speed * 2 + 0.25 * Math.sin(time * 0.8)) * dt;
        s.a = THREE.MathUtils.clamp(s.a + s.v * dt, -0.42, 0.42);
        drop.rotation.z = s.a;
      },
      strike: () => (s.v += 2.6),
    };
  },
};
