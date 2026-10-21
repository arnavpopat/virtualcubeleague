// three.js cube renderer (browser only). See docs/CUBE_ENGINE.md § 8–9.
//
// Cubies never leave their home positions. A turn temporarily parents the
// affected layer to a pivot and rotates the pivot; when the turn ends (or the
// next move interrupts it) the pivot snaps back to identity and every sticker
// is recolored from the new state. Float drift can't accumulate, and the
// screen is never more than one move behind the engine.
import * as THREE from "three";
import {
  type CubeState, type Move, type MoveGeometry,
  STICKER_NORMALS, STICKER_POSITIONS, applyInPlace, moveGeometry,
} from "@/engine";
import { DEFAULT_ANIMATION_MS, DEFAULT_COLORS, MAX_ANIMATION_MS } from "./constants";


export interface CubeRendererOptions {
  animationMs?: number;
  colors?: readonly string[];
  /** Called once per drawn frame, after rendering, with the rAF timestamp. */
  onFrame?: (now: number) => void;
}

interface Movable {
  object: THREE.Object3D;
  pos: readonly [number, number, number];
}

const AXES = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
// Ease-in-out (sine): starts and ends gently instead of jumping most of the way in the first frame.
const ease = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * t);

export class CubeRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  // Narrow FOV from further back: same angle, much less perspective distortion.
  private readonly camera = new THREE.PerspectiveCamera(18, 1, 0.1, 100);
  private readonly root = new THREE.Group();
  private readonly pivot = new THREE.Group();
  private readonly movables: Movable[] = [];
  private readonly stickers: THREE.Mesh[] = [];
  private readonly faceMaterials: THREE.MeshBasicMaterial[];
  private readonly resizeObserver: ResizeObserver;

  /** What the screen shows when no turn is in flight. Kept in sync with the engine by enqueue(). */
  private readonly shown: Uint8Array;
  private readonly scratch = new Uint8Array(54);

  // In-flight turn. Reused fields, no per-move allocation.
  private animMove: Move | null = null;
  private animGeometry: MoveGeometry | null = null;
  private animStart = 0;
  private readonly animAxis = new THREE.Vector3();

  private animationMs: number;
  private continuous = false;
  private rafId = 0;
  private disposed = false;
  onFrame?: (now: number) => void;

  constructor(private readonly canvas: HTMLCanvasElement, state: CubeState, opts: CubeRendererOptions = {}) {
    this.animationMs = clampAnimation(opts.animationMs ?? DEFAULT_ANIMATION_MS);
    this.onFrame = opts.onFrame;
    this.shown = state.slice();

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance", alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x000000, 0);

    // Straight in front of F, raised 45°: exactly between the F and U faces, so both
    // show at the same size. L and R are hidden.
    this.camera.position.set(0, 11, 11);
    this.camera.lookAt(0, 0, 0);
    this.scene.add(this.root, this.pivot);

    this.faceMaterials = (opts.colors ?? DEFAULT_COLORS).map((c) => new THREE.MeshBasicMaterial({ color: c }));
    const bodyMaterial = new THREE.MeshBasicMaterial({ color: 0x111111 });
    const bodyGeometry = new THREE.BoxGeometry(0.97, 0.97, 0.97);
    for (let x = -1; x <= 1; x++) {
      for (let y = -1; y <= 1; y++) {
        for (let z = -1; z <= 1; z++) {
          if (x === 0 && y === 0 && z === 0) continue;
          const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
          body.position.set(x, y, z);
          this.root.add(body);
          this.movables.push({ object: body, pos: [x, y, z] });
        }
      }
    }

    const stickerGeometry = new THREE.PlaneGeometry(0.84, 0.84);
    const forward = new THREE.Vector3(0, 0, 1);
    for (let i = 0; i < 54; i++) {
      const p = STICKER_POSITIONS[i];
      const n = STICKER_NORMALS[i];
      const sticker = new THREE.Mesh(stickerGeometry, this.faceMaterials[this.shown[i]]);
      sticker.position.set(p[0] + n[0] * 0.49, p[1] + n[1] * 0.49, p[2] + n[2] * 0.49);
      sticker.quaternion.setFromUnitVectors(forward, new THREE.Vector3(n[0], n[1], n[2]));
      this.root.add(sticker);
      this.stickers.push(sticker);
      this.movables.push({ object: sticker, pos: p });
    }

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    document.addEventListener("visibilitychange", this.onVisibility);
    this.resize();
  }

  /** Hard-set the cube (scramble reveal, replay seek). Cancels any turn in flight. */
  setState(state: CubeState): void {
    this.cancelTurn();
    this.shown.set(state);
    this.recolor();
    this.requestRender();
  }

  /**
   * Show a move the engine has already applied. Interrupts, never queues: a
   * turn in flight is snapped to its end and the new one starts this frame.
   */
  enqueue(move: Move): void {
    if (this.animMove !== null) this.finishTurn();
    if (this.animationMs === 0) {
      applyInPlace(this.shown, move, this.scratch);
      this.recolor();
      this.requestRender();
      return;
    }
    const g = moveGeometry(move);
    for (const m of this.movables) {
      if (g.depths.includes(g.sign * m.pos[g.axis])) this.pivot.add(m.object);
    }
    this.animMove = move;
    this.animGeometry = g;
    this.animStart = performance.now();
    this.animAxis.copy(AXES[g.axis]).multiplyScalar(g.sign);
    this.requestRender();
  }

  setAnimationMs(ms: number): void {
    this.animationMs = clampAnimation(ms);
  }

  setColors(colors: readonly string[]): void {
    colors.forEach((c, i) => this.faceMaterials[i]?.color.set(c));
    this.requestRender();
  }

  /** Keep drawing every frame (timer visible) instead of only on change. */
  setContinuous(on: boolean): void {
    this.continuous = on;
    if (on) this.requestRender();
  }

  requestRender(): void {
    if (this.rafId === 0 && !this.disposed && !document.hidden) {
      this.rafId = requestAnimationFrame(this.frame);
    }
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.faceMaterials.forEach((m) => m.dispose());
    this.renderer.dispose();
  }

  private frame = (now: number): void => {
    this.rafId = 0;
    if (this.animMove !== null && this.animGeometry !== null) {
      const t = (performance.now() - this.animStart) / this.animationMs;
      if (t >= 1) this.finishTurn();
      else this.pivot.quaternion.setFromAxisAngle(this.animAxis, (-Math.PI / 2) * this.animGeometry.turns * ease(t));
    }
    this.renderer.render(this.scene, this.camera);
    this.onFrame?.(now);
    if (this.animMove !== null || this.continuous) this.requestRender();
  };

  private finishTurn(): void {
    const move = this.animMove as Move;
    this.cancelTurn();
    applyInPlace(this.shown, move, this.scratch);
    this.recolor();
  }

  /** Snap the pivot back and return its layer to the root (no state change). */
  private cancelTurn(): void {
    this.pivot.quaternion.identity();
    while (this.pivot.children.length > 0) this.root.add(this.pivot.children[0]);
    this.animMove = null;
    this.animGeometry = null;
  }

  private recolor(): void {
    for (let i = 0; i < 54; i++) this.stickers[i].material = this.faceMaterials[this.shown[i]];
  }

  private resize(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w === 0 || h === 0) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.requestRender();
  }

  private onVisibility = (): void => {
    if (document.hidden) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    } else {
      this.requestRender();
    }
  };
}

function clampAnimation(ms: number): number {
  return Number.isFinite(ms) ? Math.min(MAX_ANIMATION_MS, Math.max(0, Math.round(ms))) : DEFAULT_ANIMATION_MS;
}
