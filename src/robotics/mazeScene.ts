import * as THREE from 'three';
import {
  AprilTagWaypoint,
  MAZE_HALF_SIZE_M,
  SCENE_SCALE,
  TAG_SIZE_M,
} from './apriltagData';
import { ProceduralTextureSet } from './proceduralTextures';

import {
  DEFAULT_OBSTACLES,
  INTERIOR_WALLS,
  MazeObstacle,
  raycastMazeRange,
} from './obstacleSystem';

export interface MazeArena {
  group: THREE.Group;
  tagMeshes: Map<number, THREE.Mesh>;
  tagHolders: Map<number, THREE.Group>;
  tagCenterWorld: Map<number, THREE.Vector3>;
  tagWorldCorners: Map<number, THREE.Vector3[]>;
  obstacleMeshes: Map<string, THREE.Group>;
  interactiveObjects: THREE.Object3D[];
  pathLine: THREE.Line;
  lidarLines: THREE.LineSegments;
  lidarPoints: THREE.Points;
  fovCone: THREE.LineSegments;
  targetBeam: THREE.Line;
  updatePath: (points: Array<{ x: number; z: number }>) => void;
  updateTagPose: (tagId: number, worldX: number, worldZ: number, facingYaw: number) => void;
  updateObstacles: (obstacles: MazeObstacle[]) => void;
  updateLidarScan: (
    originX: number,
    originY: number,
    originZ: number,
    yaw: number,
    visible: boolean,
    obstacles?: MazeObstacle[]
  ) => void;
  updateFovCone: (camWorldPos: THREE.Vector3, camWorldQuat: THREE.Quaternion, visible: boolean) => void;
  updateTargetBeam: (from: THREE.Vector3 | null, to: THREE.Vector3 | null) => void;
  highlightTag: (tagId: number | null) => void;
  dispose: () => void;
}

const MAX_TRAIL_POINTS = 600;
const LIDAR_RAY_COUNT = 72; // clean 5° angular resolution

export function buildMazeArena(
  waypoints: AprilTagWaypoint[],
  textures: ProceduralTextureSet,
  initialObstacles: MazeObstacle[] = DEFAULT_OBSTACLES
): MazeArena {
  const group = new THREE.Group();
  group.name = 'apriltag_maze_arena';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const localTextures: THREE.CanvasTexture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const half = MAZE_HALF_SIZE_M * SCENE_SCALE; // 9.0 units
  const wallThick = 0.25;
  const wallH = 3.2;

  const matWall = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8dee6,
      roughness: 0.78,
      metalness: 0.05,
    })
  );

  const matWallTrim = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262d35,
      roughness: 0.52,
      metalness: 0.28,
    })
  );

  // Outer perimeter walls (4 sides around the 1.8m x 1.8m tabletop arena)
  const wallConfigs: Array<{ x: number; z: number; w: number; d: number }> = [
    { x: 0, z: -half - wallThick / 2, w: half * 2 + wallThick * 2, d: wallThick }, // North (TAG 0)
    { x: 0, z: half + wallThick / 2, w: half * 2 + wallThick * 2, d: wallThick }, // South (TAG 2)
    { x: half + wallThick / 2, z: 0, w: wallThick, d: half * 2 }, // East (TAG 1)
    { x: -half - wallThick / 2, z: 0, w: wallThick, d: half * 2 }, // West (TAG 3)
  ];

  wallConfigs.forEach(({ x, z, w, d }) => {
    const wall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, wallH, d)), matWall);
    wall.position.set(x, wallH / 2, z);
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);

    const trim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.04, 0.12, d + 0.04)), matWallTrim);
    trim.position.set(x, wallH + 0.06, z);
    group.add(trim);
  });

  // Dedicated matte maze floor slab (stays crisp even when outer studio floor is hidden for transparent background mode)
  const mazeFloor = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(half * 2, 0.03, half * 2)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe6ecf2,
        roughness: 0.9,
        metalness: 0.02,
      })
    )
  );
  mazeFloor.position.set(0, -0.008, 0);
  mazeFloor.receiveShadow = true;
  group.add(mazeFloor);

  // Subtle floor arena markings (start circle + metric crosshairs, raised Y=0.015 with polygonOffset)
  const startMatGeo = trackGeo(new THREE.RingGeometry(1.12, 1.24, 48));
  startMatGeo.rotateX(-Math.PI / 2);
  const startMat = new THREE.Mesh(
    startMatGeo,
    trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x2e9b4b,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    )
  );
  startMat.position.set(0, 0.02, 0);
  group.add(startMat);

  // Inner reference square showing stop zone (~0.40 m from walls)
  const guideMat = trackMat(
    new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.35 })
  );
  const guidePts = [
    new THREE.Vector3(-half + 4.0, 0.025, -half + 4.0),
    new THREE.Vector3(half - 4.0, 0.025, -half + 4.0),
    new THREE.Vector3(half - 4.0, 0.025, half - 4.0),
    new THREE.Vector3(-half + 4.0, 0.025, half - 4.0),
    new THREE.Vector3(-half + 4.0, 0.025, -half + 4.0),
  ];
  group.add(new THREE.Line(trackGeo(new THREE.BufferGeometry().setFromPoints(guidePts)), guideMat));

  // Mount the 4 AprilTag 36h11 markers on walls (with movable tabletop stand when dragged off walls)
  const tagMeshes = new Map<number, THREE.Mesh>();
  const tagHolders = new Map<number, THREE.Group>();
  const tagStands = new Map<number, THREE.Group>();
  const tagCenterWorld = new Map<number, THREE.Vector3>();
  const tagWorldCorners = new Map<number, THREE.Vector3[]>();
  const interactiveObjects: THREE.Object3D[] = [];

  // Exact 0.15 m x 0.15 m physical printed AprilTag board (1.50 x 1.50 scene units)
  const tagBoardSize = TAG_SIZE_M * SCENE_SCALE;
  const tagCenterY = 1.38; // ~13.8 cm height aligned with JetBot IMX219 lens
  const halfCode = (TAG_SIZE_M * SCENE_SCALE * 0.8) / 2; // exact 8x8 black square inside 10x10 board

  const matHighlightFrame = trackMat(
    new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide })
  );
  const matStand = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.35 })
  );
  const highlightFrames = new Map<number, THREE.Mesh>();

  const updateTagCornersForHolder = (tagId: number, holder: THREE.Group, wx: number, wz: number) => {
    holder.updateMatrixWorld(true);
    const localCorners = [
      new THREE.Vector3(-halfCode, halfCode, 0.015),
      new THREE.Vector3(halfCode, halfCode, 0.015),
      new THREE.Vector3(halfCode, -halfCode, 0.015),
      new THREE.Vector3(-halfCode, -halfCode, 0.015),
    ];
    const worldCorners = localCorners.map((c) => c.clone().applyMatrix4(holder.matrixWorld));
    tagCenterWorld.set(tagId, new THREE.Vector3(wx, tagCenterY, wz));
    tagWorldCorners.set(tagId, worldCorners);
  };

  waypoints.forEach((wp) => {
    const holder = new THREE.Group();
    holder.userData.dragTagId = wp.tag_id;
    const wx = wp.worldX * SCENE_SCALE;
    const wz = wp.worldZ * SCENE_SCALE;
    holder.position.set(wx, tagCenterY, wz);
    holder.rotation.y = wp.facingYaw;

    // Backing board matching exact 0.15m x 0.15m square footprint (zero distortion)
    const back = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(tagBoardSize, tagBoardSize, 0.06)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 }))
    );
    back.position.z = -0.031;
    holder.add(back);

    // Highlight border visible when this waypoint is active
    const frameMesh = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(tagBoardSize + 0.18, tagBoardSize + 0.18)),
      matHighlightFrame
    );
    frameMesh.position.z = -0.004;
    frameMesh.visible = false;
    holder.add(frameMesh);
    highlightFrames.set(wp.tag_id, frameMesh);

    // Crisp standard tag36h11 front face (exact square 0.15 x 0.15 m, unlit white contrast for clean camera decoding)
    const tagTex = textures.tagTextures[wp.tag_id] ?? textures.tagTextures[0];
    const tagMesh = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(tagBoardSize, tagBoardSize)),
      trackMat(
        new THREE.MeshBasicMaterial({
          map: tagTex,
          color: 0xffffff,
        })
      )
    );
    tagMesh.position.z = 0.008;
    holder.add(tagMesh);

    // Freestanding weighted tabletop stand (shown automatically when dragged away from walls)
    const stand = new THREE.Group();
    const pole = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.14, tagCenterY - tagBoardSize / 2 + 0.04, 0.09)),
      matStand
    );
    pole.position.set(0, -(tagCenterY + tagBoardSize / 2) * 0.5 + 0.02, -0.04);
    const base = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.86, 0.07, 0.52)),
      matStand
    );
    base.position.set(0, -tagCenterY + 0.035, -0.02);
    stand.add(pole, base);
    const nearWall = Math.abs(wx) >= half - 1.0 || Math.abs(wz) >= half - 1.0;
    stand.visible = !nearWall;
    holder.add(stand);
    tagStands.set(wp.tag_id, stand);

    // Overhead subtle waypoint placard sign
    const signCanvas = document.createElement('canvas');
    signCanvas.width = 256;
    signCanvas.height = 64;
    const sCtx = signCanvas.getContext('2d')!;
    sCtx.fillStyle = wp.tag_id === 3 ? '#1e5b34' : '#1e293b';
    sCtx.fillRect(0, 0, 256, 64);
    sCtx.fillStyle = '#f8fafc';
    sCtx.font = 'bold 26px "JetBrains Mono", monospace';
    sCtx.textAlign = 'center';
    sCtx.textBaseline = 'middle';
    sCtx.fillText(wp.tag_id === 3 ? `TAG ${wp.tag_id} · ĐÍCH` : `TAG ${wp.tag_id}`, 128, 33);
    const signTex = new THREE.CanvasTexture(signCanvas);
    signTex.colorSpace = THREE.SRGBColorSpace;
    localTextures.push(signTex);
    const sign = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(1.42, 0.34)),
      trackMat(new THREE.MeshBasicMaterial({ map: signTex }))
    );
    sign.position.set(0, tagBoardSize / 2 + 0.30, 0.01);
    holder.add(sign);

    tagMeshes.set(wp.tag_id, tagMesh);
    tagHolders.set(wp.tag_id, holder);
    interactiveObjects.push(holder);
    updateTagCornersForHolder(wp.tag_id, holder, wx, wz);

    group.add(holder);
  });

  // Interior maze partition walls (fixed, non-draggable)
  const matInteriorWall = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc5d0dc,
      roughness: 0.72,
      metalness: 0.08,
    })
  );
  INTERIOR_WALLS.forEach((wall) => {
    const wMesh = new THREE.Mesh(
      trackGeo(
        new THREE.BoxGeometry(
          wall.width * SCENE_SCALE,
          wall.height * SCENE_SCALE,
          wall.depth * SCENE_SCALE
        )
      ),
      matInteriorWall
    );
    wMesh.position.set(
      wall.x * SCENE_SCALE,
      (wall.height * SCENE_SCALE) / 2,
      wall.z * SCENE_SCALE
    );
    wMesh.castShadow = true;
    wMesh.receiveShadow = true;
    group.add(wMesh);

    const cap = new THREE.Mesh(
      trackGeo(
        new THREE.BoxGeometry(
          wall.width * SCENE_SCALE + 0.04,
          0.08,
          wall.depth * SCENE_SCALE + 0.04
        )
      ),
      matWallTrim
    );
    cap.position.set(
      wall.x * SCENE_SCALE,
      wall.height * SCENE_SCALE + 0.04,
      wall.z * SCENE_SCALE
    );
    group.add(cap);
  });

  // Realistic movable 3D classroom obstacles (crates, safety bollard, barrier box)
  const obstacleMeshes = new Map<string, THREE.Group>();
  const stripeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 })
  );

  initialObstacles.forEach((obs) => {
    const obsGroup = new THREE.Group();
    obsGroup.userData.dragObstacleId = obs.id;
    const h = obs.height * SCENE_SCALE;

    const bodyMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: obs.color,
        roughness: obs.shape === 'cylinder' ? 0.48 : 0.78,
        metalness: 0.08,
      })
    );

    if (obs.shape === 'cylinder') {
      const r = (obs.width * SCENE_SCALE) * 0.5;
      const body = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(r * 0.88, r, h, 24)), bodyMat);
      body.position.y = h / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      obsGroup.add(body);

      const band = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(r * 0.93, r * 0.95, 0.28, 24)), stripeMat);
      band.position.y = h * 0.62;
      obsGroup.add(band);

      const base = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(r * 2.25, 0.12, r * 2.25)),
        matWallTrim
      );
      base.position.y = 0.06;
      obsGroup.add(base);
    } else {
      const w = obs.width * SCENE_SCALE;
      const d = obs.depth * SCENE_SCALE;
      const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), bodyMat);
      body.position.y = h / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      obsGroup.add(body);

      const trim = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w + 0.05, 0.14, d + 0.05)),
        matWallTrim
      );
      trim.position.y = h - 0.07;
      obsGroup.add(trim);
    }

    obsGroup.position.set(obs.x * SCENE_SCALE, 0, obs.z * SCENE_SCALE);
    obstacleMeshes.set(obs.id, obsGroup);
    if (obs.draggable) interactiveObjects.push(obsGroup);
    group.add(obsGroup);
  });

  // Dynamic robot trajectory path line
  const pathPositions = new Float32Array(MAX_TRAIL_POINTS * 3);
  const pathGeo = trackGeo(new THREE.BufferGeometry());
  pathGeo.setAttribute('position', new THREE.BufferAttribute(pathPositions, 3));
  pathGeo.setDrawRange(0, 0);
  const pathLine = new THREE.Line(
    pathGeo,
    trackMat(new THREE.LineBasicMaterial({ color: 0x16a34a, transparent: true, opacity: 0.9 }))
  );
  pathLine.frustumCulled = false;
  group.add(pathLine);

  // 360° RPLIDAR Laser Scan rays & hit points
  const lidarLinePos = new Float32Array(LIDAR_RAY_COUNT * 2 * 3);
  const lidarLineGeo = trackGeo(new THREE.BufferGeometry());
  lidarLineGeo.setAttribute('position', new THREE.BufferAttribute(lidarLinePos, 3));
  const lidarLines = new THREE.LineSegments(
    lidarLineGeo,
    trackMat(new THREE.LineBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.24 }))
  );
  lidarLines.frustumCulled = false;
  lidarLines.visible = false;
  group.add(lidarLines);

  const lidarPtPos = new Float32Array(LIDAR_RAY_COUNT * 3);
  const lidarPtGeo = trackGeo(new THREE.BufferGeometry());
  lidarPtGeo.setAttribute('position', new THREE.BufferAttribute(lidarPtPos, 3));
  const lidarPoints = new THREE.Points(
    lidarPtGeo,
    trackMat(new THREE.PointsMaterial({ color: 0xef4444, size: 0.16, sizeAttenuation: true }))
  );
  lidarPoints.frustumCulled = false;
  lidarPoints.visible = false;
  group.add(lidarPoints);

  // IMX219 horizontal FOV cone lines
  const fovPos = new Float32Array(8 * 2 * 3);
  const fovGeo = trackGeo(new THREE.BufferGeometry());
  fovGeo.setAttribute('position', new THREE.BufferAttribute(fovPos, 3));
  const fovCone = new THREE.LineSegments(
    fovGeo,
    trackMat(new THREE.LineBasicMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.45 }))
  );
  fovCone.frustumCulled = false;
  fovCone.visible = false;
  group.add(fovCone);

  // Target lock beam connecting camera to detected AprilTag
  const beamPos = new Float32Array(2 * 3);
  const beamGeo = trackGeo(new THREE.BufferGeometry());
  beamGeo.setAttribute('position', new THREE.BufferAttribute(beamPos, 3));
  const targetBeam = new THREE.Line(
    beamGeo,
    trackMat(new THREE.LineBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.85 }))
  );
  targetBeam.frustumCulled = false;
  targetBeam.visible = false;
  group.add(targetBeam);

  // Reusable math vectors for zero GC
  const _c0 = new THREE.Vector3();
  const _c1 = new THREE.Vector3();
  const _c2 = new THREE.Vector3();
  const _c3 = new THREE.Vector3();
  const _tmp = new THREE.Vector3();

  const updatePath = (points: Array<{ x: number; z: number }>) => {
    const count = Math.min(points.length, MAX_TRAIL_POINTS);
    const attr = pathGeo.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < count; i++) {
      arr[i * 3] = points[i].x * SCENE_SCALE;
      arr[i * 3 + 1] = 0.05;
      arr[i * 3 + 2] = points[i].z * SCENE_SCALE;
    }
    attr.needsUpdate = true;
    pathGeo.setDrawRange(0, count);
  };

  const updateTagPose = (tagId: number, worldX: number, worldZ: number, facingYaw: number) => {
    const holder = tagHolders.get(tagId);
    if (!holder) return;
    const wx = worldX * SCENE_SCALE;
    const wz = worldZ * SCENE_SCALE;
    holder.position.set(wx, tagCenterY, wz);
    holder.rotation.y = facingYaw;
    const stand = tagStands.get(tagId);
    if (stand) {
      stand.visible = Math.abs(wx) < half - 1.0 && Math.abs(wz) < half - 1.0;
    }
    updateTagCornersForHolder(tagId, holder, wx, wz);
  };

  const updateObstacles = (obstacles: MazeObstacle[]) => {
    for (const obs of obstacles) {
      const m = obstacleMeshes.get(obs.id);
      if (m) m.position.set(obs.x * SCENE_SCALE, 0, obs.z * SCENE_SCALE);
    }
  };

  // Analytic ray vs square arena boundary [-half, +half] AND interior/movable obstacles
  const updateLidarScan = (
    originX: number,
    originY: number,
    originZ: number,
    yaw: number,
    visible: boolean,
    obstacles: MazeObstacle[] = initialObstacles
  ) => {
    lidarLines.visible = visible;
    lidarPoints.visible = visible;
    if (!visible) return;

    const lAttr = lidarLineGeo.getAttribute('position') as THREE.BufferAttribute;
    const pAttr = lidarPtGeo.getAttribute('position') as THREE.BufferAttribute;
    const lArr = lAttr.array as Float32Array;
    const pArr = pAttr.array as Float32Array;

    const oxM = originX / SCENE_SCALE;
    const ozM = originZ / SCENE_SCALE;

    for (let i = 0; i < LIDAR_RAY_COUNT; i++) {
      const ang = yaw + (i * Math.PI * 2) / LIDAR_RAY_COUNT;
      const dx = Math.sin(ang);
      const dz = Math.cos(ang);

      const distM = raycastMazeRange(oxM, ozM, dx, dz, 4.5, obstacles);
      const tMin = distM * SCENE_SCALE;

      const hx = originX + dx * tMin;
      const hz = originZ + dz * tMin;

      const li = i * 6;
      lArr[li] = originX;
      lArr[li + 1] = originY;
      lArr[li + 2] = originZ;
      lArr[li + 3] = hx;
      lArr[li + 4] = originY;
      lArr[li + 5] = hz;

      const pi = i * 3;
      pArr[pi] = hx;
      pArr[pi + 1] = originY;
      pArr[pi + 2] = hz;
    }

    lAttr.needsUpdate = true;
    pAttr.needsUpdate = true;
  };

  const updateFovCone = (camPos: THREE.Vector3, camQuat: THREE.Quaternion, visible: boolean) => {
    fovCone.visible = visible;
    if (!visible) return;

    const dist = 8.0;
    const hHalf = Math.tan(THREE.MathUtils.degToRad(34)) * dist;
    const vHalf = hHalf * 0.72;

    _c0.set(-hHalf, vHalf, dist).applyQuaternion(camQuat).add(camPos);
    _c1.set(hHalf, vHalf, dist).applyQuaternion(camQuat).add(camPos);
    _c2.set(hHalf, -vHalf, dist).applyQuaternion(camQuat).add(camPos);
    _c3.set(-hHalf, -vHalf, dist).applyQuaternion(camQuat).add(camPos);

    const attr = fovGeo.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const pairs: Array<[THREE.Vector3, THREE.Vector3]> = [
      [camPos, _c0],
      [camPos, _c1],
      [camPos, _c2],
      [camPos, _c3],
      [_c0, _c1],
      [_c1, _c2],
      [_c2, _c3],
      [_c3, _c0],
    ];
    pairs.forEach(([a, b], idx) => {
      const i = idx * 6;
      arr[i] = a.x;
      arr[i + 1] = a.y;
      arr[i + 2] = a.z;
      arr[i + 3] = b.x;
      arr[i + 4] = b.y;
      arr[i + 5] = b.z;
    });
    attr.needsUpdate = true;
  };

  const updateTargetBeam = (from: THREE.Vector3 | null, to: THREE.Vector3 | null) => {
    if (!from || !to) {
      targetBeam.visible = false;
      return;
    }
    targetBeam.visible = true;
    const attr = beamGeo.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    _tmp.copy(from);
    arr[0] = _tmp.x;
    arr[1] = _tmp.y;
    arr[2] = _tmp.z;
    arr[3] = to.x;
    arr[4] = to.y;
    arr[5] = to.z;
    attr.needsUpdate = true;
  };

  const highlightTag = (tagId: number | null) => {
    highlightFrames.forEach((mesh, id) => {
      mesh.visible = id === tagId;
    });
  };

  const dispose = () => {
    localTextures.forEach((t) => t.dispose());
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };

  return {
    group,
    tagMeshes,
    tagHolders,
    tagCenterWorld,
    tagWorldCorners,
    obstacleMeshes,
    interactiveObjects,
    pathLine,
    lidarLines,
    lidarPoints,
    fovCone,
    targetBeam,
    updatePath,
    updateTagPose,
    updateObstacles,
    updateLidarScan,
    updateFovCone,
    updateTargetBeam,
    highlightTag,
    dispose,
  };
}
