import { TOWER_LIST, type TowerId } from '../data/towers';
import type { SceneManager } from './SceneManager';

export interface InputCallbacks {
  onTogglePause: () => void;
  onToggleSpeed: () => void;
  onSelectBuildTower: (towerId: TowerId | null) => void;
  onGridTap: (x: number, z: number) => void;
  onGridHover: (x: number | null, z: number | null) => void;
  onUpgradeSelected: () => void;
  onSellSelected: () => void;
  onCyclePriority: () => void;
  onTriggerActiveSlot: (index: number) => void;
  onTriggerResonancePower: () => void;
  onUserGesture: () => void;
  isModalOpen: () => boolean;
}

export class InputController {
  private readonly sceneMgr: SceneManager;
  private readonly cb: InputCallbacks;
  private readonly canvas: HTMLCanvasElement;

  private activePointers = new Map<number, { x: number; y: number }>();
  private draggingRight = false;
  private dragStart = { x: 0, y: 0 };
  private lastPan = { x: 0, y: 0 };
  private lastPinchDist: number | null = null;
  private tapMoved = false;

  constructor(sceneMgr: SceneManager, cb: InputCallbacks) {
    this.sceneMgr = sceneMgr;
    this.cb = cb;
    this.canvas = sceneMgr.renderer.domElement;

    window.addEventListener('keydown', this.handleKeyDown);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
  }

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.cb.onUserGesture();
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (this.cb.isModalOpen()) return;

    if (e.code === 'Space') {
      e.preventDefault();
      this.cb.onTogglePause();
      return;
    }

    const key = e.key.toLowerCase();
    const towerMatch = TOWER_LIST.find((t) => t.hotkey === key);
    if (towerMatch) {
      this.cb.onSelectBuildTower(towerMatch.id);
    } else if (key === 'escape') {
      this.cb.onSelectBuildTower(null);
    } else if (key === 'q') {
      this.sceneMgr.rotateYaw(Math.PI / 2);
    } else if (key === 'e') {
      this.sceneMgr.rotateYaw(-Math.PI / 2);
    } else if (key === 'f') {
      this.cb.onToggleSpeed();
    } else if (key === 'u') {
      this.cb.onUpgradeSelected();
    } else if (key === 's') {
      this.cb.onSellSelected();
    } else if (key === 't') {
      this.cb.onCyclePriority();
    } else if (key === 'r') {
      this.cb.onTriggerResonancePower();
    } else if (key === 'z') {
      this.cb.onTriggerActiveSlot(0);
    } else if (key === 'x') {
      this.cb.onTriggerActiveSlot(1);
    } else if (key === 'c') {
      this.cb.onTriggerActiveSlot(2);
    } else if (key === 'v') {
      this.cb.onTriggerActiveSlot(3);
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.cb.onUserGesture();
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.tapMoved = false;

    if (e.button === 2) {
      this.draggingRight = true;
      this.lastPan = { x: e.clientX, y: e.clientY };
      return;
    }

    this.dragStart = { x: e.clientX, y: e.clientY };
    this.lastPan = { x: e.clientX, y: e.clientY };

    if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      this.lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.activePointers.has(e.pointerId)) {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (this.activePointers.size === 2) {
      // Tablet two-finger pinch zoom & drag pan
      const pts = Array.from(this.activePointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (this.lastPinchDist !== null) {
        this.sceneMgr.zoomBy((this.lastPinchDist - dist) * 0.06);
      }
      this.lastPinchDist = dist;
      this.tapMoved = true;
      return;
    }

    if (this.draggingRight || (this.activePointers.size === 1 && e.buttons === 1)) {
      const moved = Math.hypot(e.clientX - this.dragStart.x, e.clientY - this.dragStart.y);
      if (moved > 8 || this.draggingRight) {
        this.tapMoved = true;
        this.sceneMgr.panByScreenDelta(e.clientX - this.lastPan.x, e.clientY - this.lastPan.y);
        this.lastPan = { x: e.clientX, y: e.clientY };
        return;
      }
    }

    const tile = this.sceneMgr.screenToGrid(e.clientX, e.clientY);
    this.cb.onGridHover(tile?.x ?? null, tile?.z ?? null);
  };

  private handlePointerUp = (e: PointerEvent): void => {
    const wasRight = e.button === 2;
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size < 2) this.lastPinchDist = null;
    if (wasRight) {
      this.draggingRight = false;
      this.cb.onSelectBuildTower(null);
      return;
    }

    if (!this.tapMoved && e.target === this.canvas && e.button === 0) {
      const tile = this.sceneMgr.screenToGrid(e.clientX, e.clientY);
      if (tile) {
        this.cb.onGridTap(tile.x, tile.z);
      }
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.sceneMgr.zoomBy(e.deltaY * 0.015);
  };

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.canvas.removeEventListener('wheel', this.handleWheel);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
  }
}
