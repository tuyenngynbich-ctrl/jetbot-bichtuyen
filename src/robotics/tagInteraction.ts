import * as THREE from 'three';
import { MAZE_HALF_SIZE_M, SCENE_SCALE } from './apriltagData';

export type DragTarget =
  | { kind: 'tag'; tagId: number }
  | { kind: 'obstacle'; obstacleId: string };

export interface TagDragControllerOptions {
  domElement: HTMLElement;
  camera: THREE.PerspectiveCamera;
  getInteractiveObjects: () => THREE.Object3D[];
  isActive: () => boolean;
  onDragStateChange: (dragging: boolean) => void;
  onMoveTag: (tagId: number, worldX: number, worldZ: number, facingYaw: number) => void;
  onMoveObstacle: (obstacleId: string, worldX: number, worldZ: number) => void;
}

/**
 * Mouse drag-and-drop controller for moving AprilTag boards and 3D obstacles
 * freely inside the maze arena without fighting OrbitControls.
 */
export function attachTagDragController(opts: TagDragControllerOptions): () => void {
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPoint = new THREE.Vector3();

  let activeDrag: DragTarget | null = null;
  let dragOffsetX = 0;
  let dragOffsetZ = 0;

  const updatePointer = (e: PointerEvent) => {
    const rect = opts.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  };

  const computeTagFacing = (wx: number, wz: number): number => {
    // Snap cleanly inward when close to a perimeter wall; otherwise face arena center
    const wallSnap = MAZE_HALF_SIZE_M - 0.14;
    if (wz <= -wallSnap) return 0;               // North wall -> face +Z
    if (wz >= wallSnap) return Math.PI;          // South wall -> face -Z
    if (wx >= wallSnap) return -Math.PI / 2;     // East wall -> face -X
    if (wx <= -wallSnap) return Math.PI / 2;     // West wall -> face +X
    // Freestanding board faces toward center (0, 0) so camera scanning from center sees front clearly
    return Math.atan2(-wx, -wz);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (!opts.isActive() || e.button !== 0) return;
    updatePointer(e);
    raycaster.setFromCamera(pointer, opts.camera);
    const hits = raycaster.intersectObjects(opts.getInteractiveObjects(), true);
    if (hits.length === 0) return;

    let obj: THREE.Object3D | null = hits[0].object;
    let found: DragTarget | null = null;
    while (obj) {
      if (obj.userData.dragTagId !== undefined) {
        found = { kind: 'tag', tagId: obj.userData.dragTagId as number };
        break;
      }
      if (obj.userData.dragObstacleId !== undefined) {
        found = { kind: 'obstacle', obstacleId: obj.userData.dragObstacleId as string };
        break;
      }
      obj = obj.parent;
    }
    if (!found) return;

    // Set horizontal drag plane at the hit height
    dragPlane.set(new THREE.Vector3(0, 1, 0), -hits[0].point.y);
    if (raycaster.ray.intersectPlane(dragPlane, hitPoint)) {
      activeDrag = found;
      const rootPos = obj!.getWorldPosition(new THREE.Vector3());
      dragOffsetX = rootPos.x - hitPoint.x;
      dragOffsetZ = rootPos.z - hitPoint.z;
      opts.domElement.style.cursor = 'grabbing';
      opts.domElement.setPointerCapture?.(e.pointerId);
      opts.onDragStateChange(true);
      e.stopPropagation();
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!opts.isActive()) {
      if (activeDrag) endDrag(e.pointerId);
      return;
    }

    updatePointer(e);
    raycaster.setFromCamera(pointer, opts.camera);

    if (!activeDrag) {
      const hits = raycaster.intersectObjects(opts.getInteractiveObjects(), true);
      opts.domElement.style.cursor = hits.length > 0 ? 'grab' : '';
      return;
    }

    if (!raycaster.ray.intersectPlane(dragPlane, hitPoint)) return;

    const rawX = (hitPoint.x + dragOffsetX) / SCENE_SCALE;
    const rawZ = (hitPoint.z + dragOffsetZ) / SCENE_SCALE;

    if (activeDrag.kind === 'tag') {
      const limit = MAZE_HALF_SIZE_M - 0.03;
      const wx = Math.max(-limit, Math.min(limit, rawX));
      const wz = Math.max(-limit, Math.min(limit, rawZ));
      const facing = computeTagFacing(wx, wz);
      opts.onMoveTag(activeDrag.tagId, wx, wz, facing);
    } else {
      const limit = MAZE_HALF_SIZE_M - 0.09;
      const wx = Math.max(-limit, Math.min(limit, rawX));
      const wz = Math.max(-limit, Math.min(limit, rawZ));
      opts.onMoveObstacle(activeDrag.obstacleId, wx, wz);
    }
  };

  const endDrag = (pointerId?: number) => {
    if (!activeDrag) return;
    activeDrag = null;
    opts.domElement.style.cursor = '';
    if (pointerId !== undefined) {
      try {
        opts.domElement.releasePointerCapture?.(pointerId);
      } catch {
        // ignore if not captured
      }
    }
    opts.onDragStateChange(false);
  };

  const onPointerUp = (e: PointerEvent) => endDrag(e.pointerId);
  const onPointerCancel = (e: PointerEvent) => endDrag(e.pointerId);

  opts.domElement.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerCancel);

  return () => {
    opts.domElement.removeEventListener('pointerdown', onPointerDown, true);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerCancel);
    opts.domElement.style.cursor = '';
  };
}
