import * as THREE from 'three';
import { light, makeMasks } from './light';
import { makeRoom } from './room';
import { glowTexel } from './silver';

/** What casts a shadow brings a material for it; what throws light back brings one for that, and says how many of its triangles do. */
type Prop = THREE.Mesh & { userData: { depth?: THREE.Material; glow?: THREE.Material; bright?: number } };

const FOV = 26;

export interface StageOptions {
  shadowSize: number;
  maxDpr: number;
  /** Texels of thrown-back light for each pixel of the page; 0 leaves it out. */
  glow: number;
}

/** Whether light can be added up in half floats. Some phones offer only the second of the two ways to do it. */
function canGather(gl: WebGL2RenderingContext): boolean {
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return false;
  const texture = gl.createTexture();
  const buffer = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R16F, 4, 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  const whole = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.deleteFramebuffer(buffer);
  gl.deleteTexture(texture);
  return whole;
}

/**
 * The canvas behind the page. World units are CSS pixels: at z = 0 the point
 * (x, -y) sits exactly on the page position (x, y).
 */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 10, 10000);
  /** What the silver mirrors has been read. */
  readonly ready: Promise<void>;
  private readonly lightCamera = new THREE.OrthographicCamera();
  private readonly shadowTarget: THREE.WebGLRenderTarget;
  private readonly glowTarget?: THREE.WebGLRenderTarget;
  private readonly corner = new THREE.Vector3();
  width = 1;
  height = 1;
  top = 0;
  dpr = 1;
  /** How far things reach in front of the page, for the shadows. */
  front = 130;

  constructor(canvas: HTMLCanvasElement, private readonly opts: StageOptions) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // materials encode themselves
    this.renderer.autoClear = false;
    this.renderer.setClearColor(0x000000, 0);
    this.dpr = Math.min(window.devicePixelRatio || 1, opts.maxDpr);

    const size = opts.shadowSize;
    const depth = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
    depth.format = THREE.DepthFormat;
    depth.compareFunction = THREE.LessEqualCompare;
    depth.minFilter = depth.magFilter = THREE.LinearFilter;
    this.shadowTarget = new THREE.WebGLRenderTarget(size, size, { depthTexture: depth });
    light.uShadow.value = depth;
    light.uShadowTexel.value = 1 / size;
    light.uMasks.value = makeMasks();
    const room = makeRoom(this.renderer);
    light.uRoom.value = room.texture;
    this.ready = room.ready;

    if (opts.glow && canGather(this.renderer.getContext() as WebGL2RenderingContext)) {
      this.glowTarget = new THREE.WebGLRenderTarget(4, 4, {
        format: THREE.RedFormat,
        type: THREE.HalfFloatType,
        depthBuffer: false,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
      });
      light.uGlow.value = this.glowTarget.texture;
    } else {
      const none = new THREE.DataTexture(new Uint8Array(4), 1, 1);
      none.needsUpdate = true;
      light.uGlow.value = none;
      light.uGlowOn.value = 0;
    }
  }

  /** Have everything compiled that these things are painted with, without holding up the page. */
  async prepare(things: readonly THREE.Object3D[]): Promise<void> {
    const all = new THREE.Scene();
    for (const thing of things) {
      thing.traverse((o) => {
        const mesh = o as Prop;
        if (!mesh.isMesh) return;
        for (const m of [mesh.material, mesh.userData.depth, mesh.userData.glow]) if (m) all.add(new THREE.Mesh(mesh.geometry, m));
      });
    }
    // A browser that cannot do that on the side only prints a warning when asked.
    if (this.renderer.extensions.has('KHR_parallel_shader_compile')) await this.renderer.compileAsync(all, this.camera);
    else this.renderer.compile(all, this.camera);
  }

  /** A phone may take the card away for a while. three.js puts everything back after that. */
  get lost(): boolean {
    return this.renderer.getContext().isContextLost();
  }

  /** Milliseconds the card needs for one picture. */
  cost(): number {
    const gl = this.renderer.getContext();
    const px = new Uint8Array(4);
    const wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    wait();
    const t = performance.now();
    this.render();
    this.render();
    wait();
    return (performance.now() - t) / 2;
  }

  /** A quick card draws finer than the screen shows, which keeps thin wire whole. */
  refine() {
    if (this.dpr > 1.4 || this.opts.maxDpr < 2 || this.cost() > 2.4) return;
    this.dpr = 1.5;
    this.resize(this.width, this.height);
  }

  /** Ask less of the card: fewer pixels. */
  ease() {
    this.dpr = Math.max(0.8, this.dpr * 0.75);
    this.resize(this.width, this.height);
  }

  /** Tells whether that emptied the canvas, which then has to be drawn before it is shown. */
  resize(width: number, height: number): boolean {
    if (width === this.width && height === this.height && this.renderer.getPixelRatio() === this.dpr) return false;
    this.renderer.setDrawingBufferSize(width, height, this.dpr);
    this.frame(width, height);
    return true;
  }

  private frame(width: number, height: number) {
    this.width = width;
    this.height = height;
    const distance = height / 2 / Math.tan((FOV * Math.PI) / 360);
    this.camera.aspect = width / height;
    this.camera.near = distance * 0.3;
    this.camera.far = distance * 2.2;
    this.camera.updateProjectionMatrix();
    this.camera.position.z = distance;
    const fine = this.opts.glow;
    this.glowTarget?.setSize(Math.max(4, Math.round(width * fine)), Math.max(4, Math.round(height * fine)));
  }

  /** Distance at which one world unit is one CSS pixel. */
  get distance() {
    return this.camera.position.z;
  }

  scrollTo(top: number) {
    this.top = top;
    this.camera.position.x = this.width / 2;
    this.camera.position.y = -(top + this.height / 2);
    this.camera.updateMatrixWorld();
  }

  /** Page position under a point of the window, on the plane at depth z. */
  unproject(clientX: number, clientY: number, z = 0): THREE.Vector3 {
    const k = 1 - z / this.distance;
    return new THREE.Vector3(
      this.width / 2 + (clientX - this.width / 2) * k,
      this.camera.position.y - (clientY - this.height / 2) * k,
      z,
    );
  }

  /** Draw another scene once, out of sight, and hand back its pixels. */
  picture(scene: THREE.Scene, width: number, height: number): ImageData {
    const { scene: own, width: w, height: h, top } = this;
    const target = new THREE.WebGLRenderTarget(width, height, { samples: 4 });
    const { uShadowOn } = light;
    const shadows = uShadowOn.value;
    this.scene = scene;
    this.frame(width, height);
    this.scrollTo(0);
    uShadowOn.value = 1;
    this.render(target);
    const raw = new Uint8Array(width * height * 4);
    this.renderer.readRenderTargetPixels(target, 0, 0, width, height, raw);
    this.renderer.setRenderTarget(null);
    target.dispose();
    uShadowOn.value = shadows;
    this.scene = own;
    this.frame(w, h);
    this.scrollTo(top);
    const out = new ImageData(width, height);
    for (let y = 0; y < height; y++) out.data.set(raw.subarray((height - 1 - y) * width * 4, (height - y) * width * 4), y * width * 4);
    return out;
  }

  render(target: THREE.WebGLRenderTarget | null = null) {
    if (light.uShadowOn.value > 0.5) this.renderShadow();
    if (this.glowTarget && light.uGlowOn.value > 0.5) this.renderGlow(this.glowTarget);
    this.renderer.setRenderTarget(target);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
  }

  /** Draw only what brings its own material of this sort. */
  private pass(which: 'depth' | 'glow', camera: THREE.Camera, target: THREE.WebGLRenderTarget) {
    const swapped: { mesh: Prop; material: THREE.Material | THREE.Material[] }[] = [];
    const hidden: THREE.Object3D[] = [];
    this.scene.traverseVisible((o) => {
      const mesh = o as Prop;
      if (!mesh.isMesh) return;
      const m = mesh.userData[which];
      if (m) {
        swapped.push({ mesh, material: mesh.material });
        mesh.material = m;
        if (which === 'glow') mesh.geometry.setDrawRange(0, (mesh.userData.bright ?? Infinity) * 3);
      } else {
        // Only this one: what hangs from it may still be wanted.
        hidden.push(o);
        o.layers.disableAll();
      }
    });
    this.renderer.setRenderTarget(target);
    this.renderer.clear();
    this.renderer.render(this.scene, camera);
    for (const { mesh, material } of swapped) {
      mesh.material = material;
      mesh.geometry.setDrawRange(0, Infinity);
    }
    for (const o of hidden) o.layers.enable(0);
  }

  /** The silver throws the sun back onto the wall. */
  private renderGlow(target: THREE.WebGLRenderTarget) {
    const k = 1 - light.uWallZ.value / this.distance;
    const w = this.width * k;
    const h = this.height * k;
    light.uView.value.set(this.camera.position.x - w / 2, this.camera.position.y - h / 2, w, h);
    glowTexel.value = (w / target.width) * (h / target.height);
    this.pass('glow', this.camera, target);
  }

  private renderShadow() {
    const cam = this.lightCamera;
    const size = this.opts.shadowSize;
    cam.position.copy(light.uSun.value).multiplyScalar(1000);
    cam.up.set(0, 1, 0);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    // As tight as the window allows, so that thin wire keeps a crisp shadow.
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    const mid = this.camera.position;
    const k = 0.5 - light.uWallZ.value / this.distance / 2;
    for (let i = 0; i < 8; i++) {
      const p = this.corner.set(mid.x + (i & 1 ? k : -k) * this.width, mid.y + (i & 2 ? k : -k) * this.height, i & 4 ? this.front : light.uWallZ.value);
      p.applyMatrix4(cam.matrixWorldInverse);
      [p.x, p.y, p.z].forEach((v, a) => {
        lo[a] = Math.min(lo[a]!, v);
        hi[a] = Math.max(hi[a]!, v);
      });
    }
    // Move in whole texels, so edges do not crawl while the page scrolls.
    const tx = (hi[0]! - lo[0]!) / (size - 2);
    const ty = (hi[1]! - lo[1]!) / (size - 2);
    cam.left = Math.floor(lo[0]! / tx) * tx;
    cam.right = cam.left + tx * size;
    cam.bottom = Math.floor(lo[1]! / ty) * ty;
    cam.top = cam.bottom + ty * size;
    cam.near = -hi[2]! - 10;
    cam.far = -lo[2]! + 10;
    cam.updateProjectionMatrix();
    light.uShadowMatrix.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.pass('depth', cam, this.shadowTarget);
  }
}
