import { MAZE_HALF_SIZE_M } from './apriltagData';

export type ObstacleShape = 'box' | 'cylinder';

export interface MazeObstacle {
  id: string;
  label: string;
  shape: ObstacleShape;
  // Center position in meters (arena center = 0, 0)
  x: number;
  z: number;
  // Dimensions in meters
  width: number;  // X span for box; diameter for cylinder
  depth: number;  // Z span for box; diameter for cylinder
  height: number; // Y height (tall enough to block IMX219 lens at ~0.138m)
  color: number;
  draggable: boolean;
}

// Interior maze partition walls (in meters) for the 3.0m x 3.0m arena.
// Forms 4 structured outer corner L-bays so the arena looks like a real corridor maze
// while keeping clear sightlines between the central spawn and consecutive stations 0 -> 1 -> 2 -> 3.
export const INTERIOR_WALLS: MazeObstacle[] = [
  // North-East corner L-bay
  {
    id: 'wall-ne-h',
    label: 'Vách góc Đông-Bắc (ngang)',
    shape: 'box',
    x: 1.06,
    z: -0.96,
    width: 0.56,
    depth: 0.06,
    height: 0.30,
    color: 0xc5d0dc,
    draggable: false,
  },
  {
    id: 'wall-ne-v',
    label: 'Vách góc Đông-Bắc (dọc)',
    shape: 'box',
    x: 0.78,
    z: -1.16,
    width: 0.06,
    depth: 0.42,
    height: 0.30,
    color: 0xc5d0dc,
    draggable: false,
  },
  // South-East corner L-bay
  {
    id: 'wall-se-v',
    label: 'Vách góc Đông-Nam (dọc)',
    shape: 'box',
    x: 0.96,
    z: 1.06,
    width: 0.06,
    depth: 0.56,
    height: 0.30,
    color: 0xc5d0dc,
    draggable: false,
  },
  {
    id: 'wall-se-h',
    label: 'Vách góc Đông-Nam (ngang)',
    shape: 'box',
    x: 1.16,
    z: 0.78,
    width: 0.42,
    depth: 0.06,
    height: 0.30,
    color: 0xc5d0dc,
    draggable: false,
  },
  // South-West corner L-bay
  {
    id: 'wall-sw-h',
    label: 'Vách góc Tây-Nam (ngang)',
    shape: 'box',
    x: -1.06,
    z: 0.96,
    width: 0.56,
    depth: 0.06,
    height: 0.30,
    color: 0xc5d0dc,
    draggable: false,
  },
  {
    id: 'wall-sw-v',
    label: 'Vách góc Tây-Nam (dọc)',
    shape: 'box',
    x: -0.78,
    z: 1.16,
    width: 0.06,
    depth: 0.42,
    height: 0.30,
    color: 0xc5d0dc,
    draggable: false,
  },
  // North-West corner L-bay
  {
    id: 'wall-nw-v',
    label: 'Vách góc Tây-Bắc (dọc)',
    shape: 'box',
    x: -0.96,
    z: -1.06,
    width: 0.06,
    depth: 0.56,
    height: 0.30,
    color: 0xc5d0dc,
    draggable: false,
  },
  {
    id: 'wall-nw-h',
    label: 'Vách góc Tây-Bắc (ngang)',
    shape: 'box',
    x: -1.16,
    z: -0.78,
    width: 0.42,
    depth: 0.06,
    height: 0.30,
    color: 0xc5d0dc,
    draggable: false,
  },
];

// 8 movable 3D classroom obstacles placed across all 4 quadrants of the 3.0m x 3.0m maze.
// Inner obstacles sit inside the diagonal sightlines; outer obstacles sit inside the corner bays.
// Students can drag any obstacle directly in front of a tag for Test 3.
export const DEFAULT_OBSTACLES: MazeObstacle[] = [
  {
    id: 'obs-crate-1',
    label: 'Thùng gỗ 1',
    shape: 'box',
    x: 0.40,
    z: -0.38,
    width: 0.17,
    depth: 0.15,
    height: 0.25,
    color: 0xb47b44,
    draggable: true,
  },
  {
    id: 'obs-barrel-1',
    label: 'Cọc trụ an toàn 1',
    shape: 'cylinder',
    x: -0.40,
    z: 0.38,
    width: 0.14,
    depth: 0.14,
    height: 0.28,
    color: 0xd96b27,
    draggable: true,
  },
  {
    id: 'obs-box-2',
    label: 'Hộp cản 1',
    shape: 'box',
    x: 0.38,
    z: 0.40,
    width: 0.16,
    depth: 0.16,
    height: 0.24,
    color: 0x475569,
    draggable: true,
  },
  {
    id: 'obs-barrel-2',
    label: 'Cọc trụ an toàn 2',
    shape: 'cylinder',
    x: -0.42,
    z: -0.42,
    width: 0.14,
    depth: 0.14,
    height: 0.28,
    color: 0xea580c,
    draggable: true,
  },
  {
    id: 'obs-crate-2',
    label: 'Thùng gỗ 2',
    shape: 'box',
    x: 1.18,
    z: -1.18,
    width: 0.22,
    depth: 0.18,
    height: 0.26,
    color: 0x9a6330,
    draggable: true,
  },
  {
    id: 'obs-box-3',
    label: 'Khối kỹ thuật xanh',
    shape: 'box',
    x: 1.16,
    z: 1.16,
    width: 0.20,
    depth: 0.20,
    height: 0.25,
    color: 0x2563eb,
    draggable: true,
  },
  {
    id: 'obs-crate-3',
    label: 'Thùng cản xám',
    shape: 'box',
    x: -1.18,
    z: 1.18,
    width: 0.22,
    depth: 0.18,
    height: 0.25,
    color: 0x334155,
    draggable: true,
  },
  {
    id: 'obs-barrel-3',
    label: 'Trụ cản vàng',
    shape: 'cylinder',
    x: -1.16,
    z: -1.16,
    width: 0.16,
    depth: 0.16,
    height: 0.29,
    color: 0xca8a04,
    draggable: true,
  },
];

export function getAllBlockers(obstacles: MazeObstacle[]): MazeObstacle[] {
  return [...INTERIOR_WALLS, ...obstacles];
}

/**
 * Resolves collisions between a circular robot body and all arena walls + obstacles.
 * Returns clamped (x, z) in meters and whether contact occurred.
 */
export function resolveRobotCollisions(
  x: number,
  z: number,
  radiusM: number,
  obstacles: MazeObstacle[]
): { x: number; z: number; collided: boolean } {
  let rx = x;
  let rz = z;
  let collided = false;

  const blockers = getAllBlockers(obstacles);
  for (const obs of blockers) {
    if (obs.shape === 'cylinder') {
      const obsR = obs.width * 0.5;
      const dx = rx - obs.x;
      const dz = rz - obs.z;
      const dist = Math.hypot(dx, dz);
      const minDist = radiusM + obsR;
      if (dist < minDist) {
        collided = true;
        if (dist > 1e-5) {
          const push = minDist - dist;
          rx += (dx / dist) * push;
          rz += (dz / dist) * push;
        } else {
          rx += minDist;
        }
      }
    } else {
      const hw = obs.width * 0.5;
      const hd = obs.depth * 0.5;
      const closestX = Math.max(obs.x - hw, Math.min(obs.x + hw, rx));
      const closestZ = Math.max(obs.z - hd, Math.min(obs.z + hd, rz));
      const dx = rx - closestX;
      const dz = rz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radiusM * radiusM) {
        collided = true;
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = radiusM - dist;
          rx += (dx / dist) * push;
          rz += (dz / dist) * push;
        } else {
          // Center inside AABB — push out along shallowest axis
          const penLeft = Math.abs(rx - (obs.x - hw));
          const penRight = Math.abs(obs.x + hw - rx);
          const penTop = Math.abs(rz - (obs.z - hd));
          const penBottom = Math.abs(obs.z + hd - rz);
          const minPen = Math.min(penLeft, penRight, penTop, penBottom);
          if (minPen === penLeft) rx = obs.x - hw - radiusM;
          else if (minPen === penRight) rx = obs.x + hw + radiusM;
          else if (minPen === penTop) rz = obs.z - hd - radiusM;
          else rz = obs.z + hd + radiusM;
        }
      }
    }
  }

  // Clamp cleanly inside outer perimeter walls
  const maxBound = MAZE_HALF_SIZE_M - radiusM - 0.015;
  if (rx > maxBound) {
    rx = maxBound;
    collided = true;
  } else if (rx < -maxBound) {
    rx = -maxBound;
    collided = true;
  }
  if (rz > maxBound) {
    rz = maxBound;
    collided = true;
  } else if (rz < -maxBound) {
    rz = -maxBound;
    collided = true;
  }

  return { x: rx, z: rz, collided };
}

/**
 * Analytic 2D raycast (in meters) against arena perimeter walls and all obstacles.
 * Used both for accurate RPLIDAR ray rendering and for obstacle avoidance range queries.
 */
export function raycastMazeRange(
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  maxDistM: number,
  obstacles: MazeObstacle[]
): number {
  let tMin = maxDistM;
  const half = MAZE_HALF_SIZE_M;

  // Outer perimeter walls
  if (Math.abs(dx) > 1e-6) {
    const tx = ((dx > 0 ? half : -half) - ox) / dx;
    if (tx > 0 && tx < tMin) tMin = tx;
  }
  if (Math.abs(dz) > 1e-6) {
    const tz = ((dz > 0 ? half : -half) - oz) / dz;
    if (tz > 0 && tz < tMin) tMin = tz;
  }

  const blockers = getAllBlockers(obstacles);
  for (const obs of blockers) {
    if (obs.shape === 'cylinder') {
      const r = obs.width * 0.5;
      const fx = ox - obs.x;
      const fz = oz - obs.z;
      const a = dx * dx + dz * dz;
      const b = 2 * (fx * dx + fz * dz);
      const c = fx * fx + fz * fz - r * r;
      let disc = b * b - 4 * a * c;
      if (disc >= 0) {
        disc = Math.sqrt(disc);
        const t1 = (-b - disc) / (2 * a);
        const t2 = (-b + disc) / (2 * a);
        if (t1 > 0.001 && t1 < tMin) tMin = t1;
        else if (t2 > 0.001 && t2 < tMin) tMin = t2;
      }
    } else {
      const minX = obs.x - obs.width * 0.5;
      const maxX = obs.x + obs.width * 0.5;
      const minZ = obs.z - obs.depth * 0.5;
      const maxZ = obs.z + obs.depth * 0.5;

      let tEnter = 0;
      let tExit = tMin;

      if (Math.abs(dx) < 1e-6) {
        if (ox < minX || ox > maxX) continue;
      } else {
        const inv = 1 / dx;
        let t1 = (minX - ox) * inv;
        let t2 = (maxX - ox) * inv;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tEnter = Math.max(tEnter, t1);
        tExit = Math.min(tExit, t2);
        if (tEnter > tExit) continue;
      }

      if (Math.abs(dz) < 1e-6) {
        if (oz < minZ || oz > maxZ) continue;
      } else {
        const inv = 1 / dz;
        let t1 = (minZ - oz) * inv;
        let t2 = (maxZ - oz) * inv;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tEnter = Math.max(tEnter, t1);
        tExit = Math.min(tExit, t2);
        if (tEnter > tExit) continue;
      }

      if (tEnter > 0.001 && tEnter < tMin) {
        tMin = tEnter;
      }
    }
  }

  return tMin;
}

/**
 * Computes obstacle clearance sectors (in meters) around the robot heading using raycasting.
 * Positive angle is LEFT (+X in robot frame when facing +Z).
 */
export function sampleRangeSectors(
  robotX: number,
  robotZ: number,
  robotYaw: number,
  obstacles: MazeObstacle[]
): { front: number; left: number; right: number; frontLeft: number; frontRight: number } {
  const probe = (relAngle: number) => {
    const a = robotYaw + relAngle;
    return raycastMazeRange(robotX, robotZ, Math.sin(a), Math.cos(a), 1.6, obstacles);
  };
  const front = Math.min(probe(0), probe(0.16), probe(-0.16));
  const frontLeft = probe(0.45);
  const frontRight = probe(-0.45);
  const left = Math.min(probe(0.95), probe(1.35));
  const right = Math.min(probe(-0.95), probe(-1.35));
  return { front, left, right, frontLeft, frontRight };
}
