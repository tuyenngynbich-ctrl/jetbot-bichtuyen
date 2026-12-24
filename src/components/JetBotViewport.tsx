import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AprilTagWaypoint, SCENE_SCALE, TAG_SIZE_M } from '../robotics/apriltagData';
import { createProceduralTextures } from '../robotics/proceduralTextures';
import { buildJetBotModel, JetBotModel } from '../robotics/jetbotModel';
import { buildMazeArena, MazeArena } from '../robotics/mazeScene';
import { JetBotSimulationEngine, SimSnapshot, TagDetectionState } from '../robotics/simulationEngine';
import { MazeObstacle } from '../robotics/obstacleSystem';
import { CameraTagDetector } from '../robotics/cameraTagDetector';
import { attachTagDragController } from '../robotics/tagInteraction';

export type AppMode = 'inspect' | 'maze' | 'manual' | 'gesture';
export type InspectCameraPreset = 'iso' | 'front' | 'top' | 'side' | 'back' | 'bottom';
export type MazeCameraPreset = 'orbit' | 'top' | 'follow' | 'fpv';
export type StudioTheme = 'light' | 'dark';

export interface ManualInputState {
  forward: number;
  turn: number;
}

export interface ViewportProps {
  mode: AppMode;
  studioTheme: StudioTheme;
  transparentBg: boolean;
  explodeTarget: number;
  lidarEnabled: boolean;
  showLidarRays: boolean;
  showFovCone: boolean;
  showCamPip: boolean;
  simSpeed: number;
  inspectPreset: InspectCameraPreset;
  inspectPresetNonce: number;
  mazePreset: MazeCameraPreset;
  selectedPartId: string | null;
  waypoints: AprilTagWaypoint[];
  obstacles: MazeObstacle[];
  engineRef: React.MutableRefObject<JetBotSimulationEngine | null>;
  manualInputRef: React.MutableRefObject<ManualInputState>;
  gestureInputRef?: React.MutableRefObject<ManualInputState>;
  manualSpeedScale?: number;
  onSelectPart: (partId: string | null) => void;
  onUpdateWaypoint: (tagId: number, patch: Partial<AprilTagWaypoint>) => void;
  onMoveObstacle: (obstacleId: string, x: number, z: number) => void;
  onSnapshot: (snap: SimSnapshot) => void;
}

// Pre-allocated math objects to avoid GC pressure in render loop
const _camPos = new THREE.Vector3();
const _camQuat = new THREE.Quaternion();
const _camFwd = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _lidarWorld = new THREE.Vector3();
const _proj = new THREE.Vector3();
const _pointer = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();
_raycaster.layers.set(1);

const PIP_W = 248;
const PIP_H = 186;
const PIP_MARGIN = 16;
const DET_W = 512;
const DET_H = 384;
const CSI_VFOV_DEG = 56;

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function getInspectCameraPose(preset: InspectCameraPreset): { pos: [number, number, number]; target: [number, number, number] } {
  switch (preset) {
    case 'front':
      return { pos: [0, 1.45, 4.9], target: [0, 0.95, 0] };
    case 'top':
      return { pos: [0, 5.6, 0.08], target: [0, 0.65, 0] };
    case 'side':
      return { pos: [-4.9, 1.45, 0.05], target: [0, 0.95, 0] };
    case 'back':
      return { pos: [0, 1.65, -4.9], target: [0, 0.95, 0] };
    case 'bottom':
      return { pos: [0.3, -3.5, 2.2], target: [0, 0.35, 0] };
    case 'iso':
    default:
      return { pos: [-3.4, 2.85, 3.65], target: [0, 0.92, 0] };
  }
}

export const JetBotViewport: React.FC<ViewportProps> = ({
  mode,
  studioTheme,
  transparentBg,
  explodeTarget,
  lidarEnabled,
  showLidarRays,
  showFovCone,
  showCamPip,
  simSpeed,
  inspectPreset,
  inspectPresetNonce,
  mazePreset,
  selectedPartId,
  waypoints,
  obstacles,
  engineRef,
  manualInputRef,
  gestureInputRef,
  manualSpeedScale = 1,
  onSelectPart,
  onUpdateWaypoint,
  onMoveObstacle,
  onSnapshot,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const pipOverlayRef = useRef<HTMLCanvasElement | null>(null);
  const fpvOverlayRef = useRef<HTMLCanvasElement | null>(null);

  // Mirror latest React props into refs so WebGL effect never tears down
  const propsRef = useRef({
    mode,
    studioTheme,
    transparentBg,
    explodeTarget,
    lidarEnabled,
    showLidarRays,
    showFovCone,
    showCamPip,
    simSpeed,
    manualSpeedScale,
    inspectPreset,
    inspectPresetNonce,
    mazePreset,
    selectedPartId,
    waypoints,
    obstacles,
    onSelectPart,
    onUpdateWaypoint,
    onMoveObstacle,
    onSnapshot,
  });

  propsRef.current = {
    mode,
    studioTheme,
    transparentBg,
    explodeTarget,
    lidarEnabled,
    showLidarRays,
    showFovCone,
    showCamPip,
    simSpeed,
    manualSpeedScale,
    inspectPreset,
    inspectPresetNonce,
    mazePreset,
    selectedPartId,
    waypoints,
    obstacles,
    onSelectPart,
    onUpdateWaypoint,
    onMoveObstacle,
    onSnapshot,
  };

  // Trigger camera transition flags
  const cameraTransitionRef = useRef<{
    active: boolean;
    pos: THREE.Vector3;
    target: THREE.Vector3;
  }>({
    active: false,
    pos: new THREE.Vector3(-3.4, 2.85, 3.65),
    target: new THREE.Vector3(0, 0.92, 0),
  });

  const lastModeRef = useRef<AppMode>(mode);
  const lastPresetNonceRef = useRef<number>(inspectPresetNonce);

  useEffect(() => {
    if (mode === 'inspect' && (lastModeRef.current !== 'inspect' || lastPresetNonceRef.current !== inspectPresetNonce)) {
      const p = getInspectCameraPose(inspectPreset);
      cameraTransitionRef.current.pos.set(...p.pos);
      cameraTransitionRef.current.target.set(...p.target);
      cameraTransitionRef.current.active = true;
    } else if (mode !== 'inspect' && lastModeRef.current === 'inspect') {
      cameraTransitionRef.current.pos.set(-21.5, 22.0, 25.0);
      cameraTransitionRef.current.target.set(0, 0.8, 0);
      cameraTransitionRef.current.active = true;
    }
    lastModeRef.current = mode;
    lastPresetNonceRef.current = inspectPresetNonce;
  }, [mode, inspectPreset, inspectPresetNonce]);

  useEffect(() => {
    if (mode !== 'inspect' && mazePreset === 'top') {
      cameraTransitionRef.current.pos.set(0, 42.0, 0.8);
      cameraTransitionRef.current.target.set(0, 0, 0);
      cameraTransitionRef.current.active = true;
    } else if (mode !== 'inspect' && mazePreset === 'orbit') {
      cameraTransitionRef.current.pos.set(-21.5, 22.0, 25.0);
      cameraTransitionRef.current.target.set(0, 0.8, 0);
      cameraTransitionRef.current.active = true;
    }
  }, [mode, mazePreset]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.autoClear = false;
    renderer.setClearColor(0x000000, 0);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const bgColor = new THREE.Color(0xe6ebf0);
    const fogObj = new THREE.Fog(0xe6ebf0, 32, 75);
    scene.background = bgColor;
    scene.fog = fogObj;

    // Studio RoomEnvironment PMREM reflections (zero external assets, on every device)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 140);
    camera.position.set(-3.4, 2.85, 3.65);

    // Secondary camera attached physically to the JetBot's IMX219 lens
    const csiCamera = new THREE.PerspectiveCamera(CSI_VFOV_DEG, PIP_W / PIP_H, 0.05, 60);

    // Offscreen render target + genuine pixel-based tag36h11 detector
    const detTarget = new THREE.WebGLRenderTarget(DET_W, DET_H, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
    });
    const detPixels = new Uint8Array(DET_W * DET_H * 4);
    const tagDetector = new CameraTagDetector(DET_W, DET_H);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxDistance = 72;
    controls.minDistance = 1.4;
    controls.maxPolarAngle = Math.PI * 0.92; // allow underside view in Inspect mode!
    controls.target.set(0, 0.92, 0);
    controls.update();

    const onControlStart = () => {
      cameraTransitionRef.current.active = false;
    };
    controls.addEventListener('start', onControlStart);

    // 3-Point Warm/Cool Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xf0f6ff, 0x8b95a2, 0.95);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.1);
    keyLight.position.set(10, 18, 12);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 48;
    const d = 14;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xd2e6ff, 0.95);
    rimLight.position.set(-12, 10, -14);
    scene.add(rimLight);

    // Procedural Textures
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const textures = createProceduralTextures(maxAniso);

    // Studio floor disc (clean matte lab tabletop grid)
    const floorGeo = new THREE.PlaneGeometry(120, 120);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.studioFloorMap,
      roughness: 0.88,
      metalness: 0.04,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    // Ground contact shadow directly under the JetBot (moves with robot)
    const shadowGeo = new THREE.PlaneGeometry(3.2, 3.2);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    });
    const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    contactShadow.position.y = 0.012;
    scene.add(contactShadow);

    // Build high-detail composite JetBot 3D hardware model
    const jetbot: JetBotModel = buildJetBotModel(textures);
    scene.add(jetbot.root);

    // Build AprilTag Maze Challenge Arena with movable 3D obstacles
    const maze: MazeArena = buildMazeArena(
      propsRef.current.waypoints,
      textures,
      propsRef.current.obstacles
    );
    maze.group.visible = propsRef.current.mode !== 'inspect';
    scene.add(maze.group);

    // Keep live mutable copies synced for instant zero-lag dragging & collision
    const liveObstacles = propsRef.current.obstacles.map((o) => ({ ...o }));
    const laserRaysObj = jetbot.lidarTurret.getObjectByName('turret_laser_rays') ?? null;

    // Attach mouse drag-and-drop controller for AprilTag boards & 3D obstacles
    const detachDrag = attachTagDragController({
      domElement: renderer.domElement,
      camera,
      getInteractiveObjects: () => maze.interactiveObjects,
      isActive: () => propsRef.current.mode !== 'inspect' && propsRef.current.mazePreset !== 'fpv',
      onDragStateChange: (dragging) => {
        controls.enabled = !dragging;
        if (dragging) cameraTransitionRef.current.active = false;
      },
      onMoveTag: (tagId, wx, wz, facingYaw) => {
        maze.updateTagPose(tagId, wx, wz, facingYaw);
        propsRef.current.onUpdateWaypoint(tagId, { worldX: wx, worldZ: wz, facingYaw });
      },
      onMoveObstacle: (obsId, wx, wz) => {
        const obs = liveObstacles.find((o) => o.id === obsId);
        if (obs) {
          obs.x = wx;
          obs.z = wz;
          maze.updateObstacles(liveObstacles);
          engineRef.current?.setObstacles(liveObstacles);
        }
        propsRef.current.onMoveObstacle(obsId, wx, wz);
      },
    });

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Track context loss gracefully
    const onContextLost = (e: Event) => {
      e.preventDefault();
    };
    const onContextRestored = () => {
      // Scene resources remain valid unless driver wiped them
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // Click raycasting for inspecting JetBot hardware parts (ignores camera drags)
    let downX = 0;
    let downY = 0;
    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (propsRef.current.mode !== 'inspect') return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;

      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      _raycaster.setFromCamera(_pointer, camera);
      const hits = _raycaster.intersectObjects(jetbot.raycastTargets, false);
      if (hits.length > 0) {
        const pid = hits[0].object.userData.partId as string | undefined;
        if (pid) {
          propsRef.current.onSelectPart(pid === propsRef.current.selectedPartId ? null : pid);
          return;
        }
      }
      propsRef.current.onSelectPart(null);
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Resize listener
    const onResize = () => {
      const nw = container.clientWidth || window.innerWidth;
      const nh = container.clientHeight || window.innerHeight;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    window.addEventListener('resize', onResize);

    // Minimal 2D overlay renderer shared by both PIP (4:3) and full-screen FPV camera views
    const drawCameraOverlay = (
      canvas: HTMLCanvasElement | null,
      snap: SimSnapshot,
      visible: boolean,
      isFullFpv: boolean
    ) => {
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      if (!visible) return;

      // Subtle crosshair at camera optical center
      const cxPx = w * 0.5;
      const cyPx = h * 0.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.32)';
      ctx.lineWidth = isFullFpv ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(cxPx - 10, cyPx);
      ctx.lineTo(cxPx + 10, cyPx);
      ctx.moveTo(cxPx, cyPx - 10);
      ctx.lineTo(cxPx, cyPx + 10);
      ctx.stroke();

      const detAspect = DET_W / DET_H;
      const viewAspect = w / h;
      const mapX = (nx: number) =>
        isFullFpv ? (0.5 + (nx - 0.5) * (detAspect / viewAspect)) * w : nx * w;

      const foundCount = snap.visibleTags.length;
      const isFound = foundCount > 0;

      // Draw REAL decoded AprilTag pixel corners directly from the virtual camera image detector
      for (const det of snap.visibleTags) {
        let pts: Array<{ x: number; y: number }> | null = null;
        if (det.cornersNorm && det.cornersNorm.length === 4) {
          pts = det.cornersNorm.map((c) => ({ x: mapX(c.x), y: c.y * h }));
        } else {
          const corners = maze.tagWorldCorners.get(det.tag_id);
          if (!corners) continue;
          const projPts: Array<{ x: number; y: number }> = [];
          let ok = true;
          for (const wc of corners) {
            _proj.copy(wc).project(csiCamera);
            if (_proj.z > 1 || _proj.z < -1) {
              ok = false;
              break;
            }
            projPts.push({
              x: (_proj.x * 0.5 + 0.5) * w,
              y: (-_proj.y * 0.5 + 0.5) * h,
            });
          }
          if (ok) pts = projPts;
        }
        if (!pts) continue;

        ctx.strokeStyle = '#00ff6a';
        ctx.lineWidth = isFullFpv ? 2.5 : 2;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.closePath();
        ctx.stroke();

        const tx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) * 0.25;
        const ty = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) * 0.25;

        ctx.fillStyle = '#ff2b2b';
        ctx.beginPath();
        ctx.arc(tx, ty, isFullFpv ? 4.5 : 3.5, 0, Math.PI * 2);
        ctx.fill();

        const relX = Math.round(det.center_x - 320);
        const relY = Math.round(det.center_y - 240);

        ctx.font = `bold ${isFullFpv ? 13 : 10}px "JetBrains Mono", monospace`;
        ctx.fillStyle = '#00ff6a';
        ctx.fillText(`ID ${det.tag_id}`, pts[0].x, Math.max(isFullFpv ? 24 : 20, pts[0].y - 5));
        ctx.fillStyle = '#7dd3fc';
        ctx.fillText(
          `X:${relX >= 0 ? '+' : ''}${relX} Y:${relY >= 0 ? '+' : ''}${relY}`,
          tx - (isFullFpv ? 48 : 34),
          ty + (isFullFpv ? 20 : 14)
        );
      }

      // Minimal bottom readout bar: FOUND/LOST, all detected IDs, primary relative (X, Y)
      const barH = isFullFpv ? 28 : 22;
      ctx.fillStyle = 'rgba(10, 12, 14, 0.86)';
      ctx.fillRect(0, h - barH, w, barH);
      ctx.font = `bold ${isFullFpv ? 12 : 10}px "JetBrains Mono", monospace`;
      ctx.fillStyle = isFound ? '#00ff88' : '#f87171';
      ctx.fillText(isFound ? 'FOUND' : 'LOST', 7, h - (isFullFpv ? 9 : 7));

      ctx.font = `${isFullFpv ? 12 : 10}px "JetBrains Mono", monospace`;
      if (isFound) {
        const ids = snap.visibleTags.map((t) => t.tag_id).join(',');
        const primary = snap.tagState.seen ? snap.tagState : snap.visibleTags[0];
        const rx = Math.round(primary.center_x - 320);
        const ry = Math.round(primary.center_y - 240);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(
          `ID:${ids}  X:${rx >= 0 ? '+' : ''}${rx} Y:${ry >= 0 ? '+' : ''}${ry}`,
          isFullFpv ? 62 : 46,
          h - (isFullFpv ? 9 : 7)
        );
      } else {
        ctx.fillStyle = '#94a3b8';
        ctx.fillText('NO TAG IN VIEW', isFullFpv ? 62 : 46, h - (isFullFpv ? 9 : 7));
      }
    };

    // Animated state
    let explodeCurrent = propsRef.current.explodeTarget;
    let lidarMountCurrent = propsRef.current.lidarEnabled ? 1 : 0;
    let lastTime = performance.now();
    let uiEmitTimer = 0;
    let detectTimer = 0.2;
    let lastTransparent = !propsRef.current.transparentBg;
    let lastTheme: StudioTheme | null = null;
    let lastWaypointsRef = propsRef.current.waypoints;
    let lastObstaclesRef = propsRef.current.obstacles;
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const runPixelAprilTagDetection = (engine: JetBotSimulationEngine) => {
      // Hide visual-only overlay lines & spinning red rays during offscreen camera capture
      // so laser/FOV graphics never occlude or corrupt AprilTag bits in the image.
      const prevFov = maze.fovCone.visible;
      const prevBeam = maze.targetBeam.visible;
      const prevLidarL = maze.lidarLines.visible;
      const prevLidarP = maze.lidarPoints.visible;
      const prevLaser = laserRaysObj ? laserRaysObj.visible : false;

      maze.fovCone.visible = false;
      maze.targetBeam.visible = false;
      maze.lidarLines.visible = false;
      maze.lidarPoints.visible = false;
      if (laserRaysObj) laserRaysObj.visible = false;

      // Use a neutral opaque clear color strictly for the offscreen camera pixel pass
      // so background transparency never creates false black regions near tag borders.
      const restoreTransparentClear = propsRef.current.transparentBg || propsRef.current.studioTheme === 'dark';
      const restoreBgHex = propsRef.current.studioTheme === 'light' ? 0xe6ebf0 : 0x1b222c;
      renderer.setClearColor(0x9aa6b4, 1);

      renderer.setScissorTest(false);
      renderer.setRenderTarget(detTarget);
      renderer.clear(true, true, false);
      renderer.render(scene, csiCamera);
      renderer.readRenderTargetPixels(detTarget, 0, 0, DET_W, DET_H, detPixels);
      renderer.setRenderTarget(null);

      renderer.setClearColor(restoreTransparentClear ? 0x000000 : restoreBgHex, restoreTransparentClear ? 0 : 1);

      maze.fovCone.visible = prevFov;
      maze.targetBeam.visible = prevBeam;
      maze.lidarLines.visible = prevLidarL;
      maze.lidarPoints.visible = prevLidarP;
      if (laserRaysObj) laserRaysObj.visible = prevLaser;

      const rawDets = tagDetector.detectFromRgba(detPixels, CSI_VFOV_DEG, TAG_SIZE_M, true);
      const mapped: TagDetectionState[] = rawDets.map((d) => ({
        seen: d.seen,
        tag_id: d.tag_id,
        center_x: d.center_x,
        center_y: d.center_y,
        x_m: d.x_m,
        y_m: d.y_m,
        z_m: d.z_m,
        dist_m: d.dist_m,
        cornersNorm: d.cornersNorm,
      }));
      engine.setExternalDetections(mapped);
    };

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const rawDt = Math.min((now - lastTime) / 1000, 0.08);
      lastTime = now;

      const p = propsRef.current;

      // Sync transparent background & studio theme cleanly
      if (p.transparentBg !== lastTransparent || p.studioTheme !== lastTheme) {
        lastTransparent = p.transparentBg;
        lastTheme = p.studioTheme;
        const bgTarget = p.studioTheme === 'light' ? 0xe6ebf0 : 0x1b222c;
        bgColor.setHex(bgTarget);
        fogObj.color.setHex(bgTarget);
        if (p.transparentBg) {
          scene.background = null;
          scene.fog = null;
          floorMesh.visible = false;
          renderer.setClearColor(0x000000, 0);
        } else if (p.studioTheme === 'dark') {
          // Reveal the slightly-dark architectural backdrop image behind the 3D scene
          scene.background = null;
          scene.fog = null;
          floorMesh.visible = true;
          floorMat.transparent = true;
          floorMat.opacity = 0.24;
          floorMat.color.setHex(0x1f2833);
          floorMat.needsUpdate = true;
          renderer.setClearColor(0x000000, 0);
        } else {
          scene.background = bgColor;
          scene.fog = fogObj;
          floorMesh.visible = true;
          floorMat.transparent = false;
          floorMat.opacity = 1;
          floorMat.color.setHex(0xffffff);
          floorMat.needsUpdate = true;
          renderer.setClearColor(bgTarget, 1);
        }
        hemiLight.intensity = p.studioTheme === 'light' ? 0.95 : 0.85;
        keyLight.intensity = p.studioTheme === 'light' ? 2.1 : 2.35;
        shadowMat.opacity = p.studioTheme === 'light' ? 0.62 : 0.78;
      }

      // Sync waypoints & obstacles only when React replaces the array reference (prevents drag flicker)
      if (p.waypoints !== lastWaypointsRef) {
        lastWaypointsRef = p.waypoints;
        for (const wp of p.waypoints) {
          maze.updateTagPose(wp.tag_id, wp.worldX, wp.worldZ, wp.facingYaw);
        }
      }
      if (p.obstacles !== lastObstaclesRef) {
        lastObstaclesRef = p.obstacles;
        for (let i = 0; i < p.obstacles.length && i < liveObstacles.length; i++) {
          liveObstacles[i].x = p.obstacles[i].x;
          liveObstacles[i].z = p.obstacles[i].z;
        }
        maze.updateObstacles(liveObstacles);
      }

      // Smoothly damp exploded view & removable RPLIDAR A1 mount
      const effExplodeTarget = p.mode === 'inspect' ? p.explodeTarget : 0;
      explodeCurrent = THREE.MathUtils.damp(explodeCurrent, effExplodeTarget, 7.5, rawDt);
      jetbot.applyExplode(explodeCurrent);

      lidarMountCurrent = THREE.MathUtils.damp(lidarMountCurrent, p.lidarEnabled ? 1 : 0, 7.5, rawDt);
      jetbot.setLidarMountOffset(lidarMountCurrent);

      jetbot.setSelectedPart(p.mode === 'inspect' ? p.selectedPartId : null);

      // Continuous realistic mechanical spin (40mm cooling fan + RPLIDAR belt turret)
      jetbot.fanBlades.rotation.y += rawDt * 24.0;
      if (p.lidarEnabled) {
        const lidarSpin = p.mode === 'inspect' ? 2.6 : 6.5;
        jetbot.lidarTurret.rotation.y += rawDt * lidarSpin;
        jetbot.lidarPulley.rotation.y += rawDt * lidarSpin * 3.8;
      }

      // Visibility of Maze arena
      const inMaze = p.mode !== 'inspect';
      maze.group.visible = inMaze;

      const engine = engineRef.current;
      if (inMaze && engine) {
        engine.setWaypoints(p.waypoints);
        engine.setObstacles(liveObstacles);

        // Apply latest physical pose before capturing camera image
        jetbot.root.position.set(engine.x * SCENE_SCALE, 0, engine.z * SCENE_SCALE);
        jetbot.root.rotation.y = engine.yaw;
        jetbot.root.updateMatrixWorld(true);

        // Update IMX219 secondary camera transform from physical lens anchor
        jetbot.csiCameraAnchor.getWorldPosition(_camPos);
        jetbot.csiCameraAnchor.getWorldQuaternion(_camQuat);
        _camFwd.set(0, 0, 1).applyQuaternion(_camQuat);
        _camLook.copy(_camPos).add(_camFwd);
        csiCamera.position.copy(_camPos);
        csiCamera.lookAt(_camLook);
        csiCamera.updateMatrixWorld(true);

        // Run REAL pixel-based AprilTag detection on virtual camera image (~12 Hz HW, every frame SW)
        detectTimer += rawDt;
        if (isSoftwareGl || detectTimer >= 0.08) {
          detectTimer = 0;
          runPixelAprilTagDetection(engine);
        }

        if (p.mode === 'maze') {
          engine.stepAutonomous(rawDt * p.simSpeed);
        } else if (p.mode === 'manual') {
          const kbFwd = manualInputRef.current.forward;
          const kbTurn = manualInputRef.current.turn;
          const hasKb = kbFwd !== 0 || kbTurn !== 0;
          const fwd = hasKb ? kbFwd : (gestureInputRef?.current.forward ?? 0);
          const turn = hasKb ? kbTurn : (gestureInputRef?.current.turn ?? 0);
          engine.stepManual(rawDt, fwd, turn, p.manualSpeedScale);
        } else if (p.mode === 'gesture') {
          const gFwd = gestureInputRef?.current.forward ?? 0;
          const gTurn = gestureInputRef?.current.turn ?? 0;
          engine.stepManual(rawDt, gFwd, gTurn, p.manualSpeedScale);
        }

        // Apply updated physical pose to 3D JetBot model
        jetbot.root.position.set(engine.x * SCENE_SCALE, 0, engine.z * SCENE_SCALE);
        jetbot.root.rotation.y = engine.yaw;
        contactShadow.position.set(engine.x * SCENE_SCALE, 0.012, engine.z * SCENE_SCALE);

        jetbot.leftWheel.rotation.x = engine.leftWheelAngle;
        jetbot.rightWheel.rotation.x = engine.rightWheelAngle;

        const moving = Math.abs(engine.leftMotor) + Math.abs(engine.rightMotor) > 0.005;
        if (moving) {
          const turnRatio = THREE.MathUtils.clamp((engine.rightMotor - engine.leftMotor) * 8, -0.9, 0.9);
          jetbot.frontCasterFork.rotation.y = THREE.MathUtils.damp(jetbot.frontCasterFork.rotation.y, turnRatio, 8, rawDt);
          jetbot.rearCasterFork.rotation.y = THREE.MathUtils.damp(jetbot.rearCasterFork.rotation.y, -turnRatio, 8, rawDt);
        }

        // Update arena trail & active target highlight
        maze.updatePath(engine.trail);
        const activeWp = p.waypoints[engine.stepIndex];
        maze.highlightTag(activeWp ? activeWp.tag_id : null);

        // Update dynamic OLED readout on back of JetBot
        const oledLine1 =
          p.mode === 'gesture'
            ? 'MODE: GESTURE'
            : p.mode === 'manual'
            ? 'MODE: MANUAL WASD'
            : `STEP ${engine.stepIndex + 1}/4  T${activeWp?.tag_id ?? '-'} ${engine.phase.toUpperCase()}`;
        const oledLine2 = engine.tagState.seen
          ? `TAG ${engine.tagState.tag_id}: z=${engine.tagState.z_m.toFixed(2)}m`
          : 'TAG: SEARCHING...';
        const oledLine3 = `L:${engine.leftMotor.toFixed(2)} R:${engine.rightMotor.toFixed(2)}`;
        textures.updateOled([oledLine1, oledLine2, oledLine3]);

        // Refresh camera anchor after step for accurate PIP / FOV rendering
        jetbot.root.updateMatrixWorld(true);
        jetbot.csiCameraAnchor.getWorldPosition(_camPos);
        jetbot.csiCameraAnchor.getWorldQuaternion(_camQuat);
        _camFwd.set(0, 0, 1).applyQuaternion(_camQuat);
        _camLook.copy(_camPos).add(_camFwd);
        csiCamera.position.copy(_camPos);
        csiCamera.lookAt(_camLook);
        csiCamera.updateMatrixWorld(true);

        // Optional FOV cone & target lock beam
        maze.updateFovCone(_camPos, _camQuat, p.showFovCone);
        if (engine.tagState.seen) {
          const tc = maze.tagCenterWorld.get(engine.tagState.tag_id);
          maze.updateTargetBeam(_camPos, tc ?? null);
        } else {
          maze.updateTargetBeam(null, null);
        }

        // Optional real 360° RPLIDAR ray fan intersecting maze walls AND obstacles
        jetbot.lidarOriginAnchor.getWorldPosition(_lidarWorld);
        maze.updateLidarScan(
          _lidarWorld.x,
          _lidarWorld.y,
          _lidarWorld.z,
          engine.yaw,
          p.lidarEnabled && p.showLidarRays,
          liveObstacles
        );

        // Follow camera choreography in Maze mode
        if (p.mazePreset === 'follow' && !cameraTransitionRef.current.active) {
          const backDist = 7.2;
          _targetPos.set(
            engine.x * SCENE_SCALE - Math.sin(engine.yaw) * backDist,
            4.8,
            engine.z * SCENE_SCALE - Math.cos(engine.yaw) * backDist
          );
          _targetLook.set(
            engine.x * SCENE_SCALE + Math.sin(engine.yaw) * 2.5,
            1.1,
            engine.z * SCENE_SCALE + Math.cos(engine.yaw) * 2.5
          );
          camera.position.lerp(_targetPos, 1 - Math.exp(-5 * rawDt));
          controls.target.lerp(_targetLook, 1 - Math.exp(-6 * rawDt));
        }

        // Emit snapshot to React UI at ~10Hz
        uiEmitTimer += rawDt;
        if (uiEmitTimer >= 0.1) {
          uiEmitTimer = 0;
          p.onSnapshot(engine.snapshot());
        }
      } else {
        jetbot.root.position.set(0, 0, 0);
        jetbot.root.rotation.y = 0;
        contactShadow.position.set(0, 0.012, 0);
        maze.updateLidarScan(0, 0, 0, 0, false);
        maze.updateFovCone(_camPos, _camQuat, false);
        maze.updateTargetBeam(null, null);
        textures.updateOled([
          'IP: 192.168.1.42',
          p.lidarEnabled ? 'BAT: 12.1V  A1: ON' : 'BAT: 12.1V  A1: OFF',
          'MODE: 3D STUDIO',
        ]);
      }

      // Smooth scripted camera preset transition (cancels on user drag or arrival)
      if (cameraTransitionRef.current.active) {
        const k = 1 - Math.exp(-6.5 * rawDt);
        camera.position.lerp(cameraTransitionRef.current.pos, k);
        controls.target.lerp(cameraTransitionRef.current.target, k);
        if (
          camera.position.distanceTo(cameraTransitionRef.current.pos) < 0.04 &&
          controls.target.distanceTo(cameraTransitionRef.current.target) < 0.04
        ) {
          cameraTransitionRef.current.active = false;
        }
      }

      controls.update();

      const rw = container.clientWidth || window.innerWidth;
      const rh = container.clientHeight || window.innerHeight;

      // Primary full-viewport pass (either Orbit/Top/Follow camera OR full-screen FPV camera!)
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, rw, rh);
      renderer.clear();

      const fullFpvActive = inMaze && p.mazePreset === 'fpv';
      if (fullFpvActive) {
        csiCamera.aspect = rw / rh;
        csiCamera.updateProjectionMatrix();
        renderer.render(scene, csiCamera);
        csiCamera.aspect = PIP_W / PIP_H;
        csiCamera.updateProjectionMatrix();
      } else {
        renderer.render(scene, camera);
      }

      const emptySnap = { visibleTags: [], tagState: { seen: false, center_x: 320, center_y: 240 } } as unknown as SimSnapshot;
      const curSnap = engine ? engine.snapshot() : emptySnap;

      // Full-screen FPV detection overlay
      const fpvCanvas = fpvOverlayRef.current;
      if (fpvCanvas && fullFpvActive) {
        if (fpvCanvas.width !== rw || fpvCanvas.height !== rh) {
          fpvCanvas.width = rw;
          fpvCanvas.height = rh;
        }
        drawCameraOverlay(fpvCanvas, curSnap, p.showCamPip, true);
      } else if (fpvCanvas) {
        drawCameraOverlay(fpvCanvas, emptySnap, false, true);
      }

      // Secondary real WebGL IMX219 CSI Camera PIP pass (top-right corner)
      const renderPip = inMaze && p.showCamPip && !fullFpvActive && rw > 540;
      if (renderPip && engine) {
        const vx = rw - PIP_W - PIP_MARGIN;
        const vy = rh - PIP_H - PIP_MARGIN;
        renderer.setScissorTest(true);
        renderer.setScissor(vx, vy, PIP_W, PIP_H);
        renderer.setViewport(vx, vy, PIP_W, PIP_H);
        renderer.clearDepth();
        renderer.render(scene, csiCamera);
        renderer.setScissorTest(false);
        drawCameraOverlay(pipOverlayRef.current, curSnap, true, false);
      } else {
        drawCameraOverlay(pipOverlayRef.current, emptySnap, false, false);
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      controls.removeEventListener('start', onControlStart);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      detachDrag();
      controls.dispose();
      detTarget.dispose();
      jetbot.dispose();
      maze.dispose();
      textures.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [engineRef, manualInputRef, gestureInputRef]);

  const showPipFrame = mode !== 'inspect' && showCamPip && mazePreset !== 'fpv';

  const showDarkBackdrop = !transparentBg && studioTheme === 'dark';

  return (
    <div className="relative w-full h-full overflow-hidden">
      {/* Subtle slightly-dark studio backdrop image shown behind alpha WebGL canvas */}
      {showDarkBackdrop && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 bg-cover bg-center"
          style={{
            backgroundImage: 'url(/src/assets/images/dark_studio_backdrop_1798082530102.jpg)',
          }}
        />
      )}
      <div ref={mountRef} className="relative z-[1] w-full h-full" />

      {/* Full-screen FPV camera AprilTag overlay */}
      <canvas
        ref={fpvOverlayRef}
        className={`pointer-events-none fixed inset-0 z-10 w-full h-full ${
          mode !== 'inspect' && mazePreset === 'fpv' && showCamPip ? 'block' : 'hidden'
        }`}
      />

      {/* Crisp frame & 2D AprilTag detection overlay aligned identically over WebGL scissor PIP */}
      <div
        className={`pointer-events-none fixed top-4 right-4 z-10 hidden sm:block transition-opacity duration-200 ${
          showPipFrame ? 'opacity-100' : 'opacity-0'
        }`}
        style={{ width: PIP_W, height: PIP_H }}
      >
        <div className="relative w-full h-full border border-white/30 shadow-lg rounded-sm overflow-hidden">
          <div className="absolute top-0 left-0 right-0 flex items-center justify-between px-2 py-0.5 bg-[#0a0d10]/85 text-[10px] font-mono-num text-slate-200">
            <span>CAM · IMX219</span>
            <span>tag36h11</span>
          </div>
          <canvas
            ref={pipOverlayRef}
            width={PIP_W}
            height={PIP_H}
            className="w-full h-full block"
          />
        </div>
      </div>
    </div>
  );
};
