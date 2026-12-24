import {
  AprilTagWaypoint,
  MAZE_HALF_SIZE_M,
  REAL_CALIBRATION,
} from './apriltagData';

import {
  DEFAULT_OBSTACLES,
  MazeObstacle,
  resolveRobotCollisions,
  sampleRangeSectors,
} from './obstacleSystem';

export type MazePhase =
  | 'idle'
  | 'scan'
  | 'approach'
  | 'avoid'
  | 'pause'
  | 'completed'
  | 'failed';

export interface TagDetectionState {
  seen: boolean;
  tag_id: number;
  center_x: number; // 0..640 pixel space
  center_y: number; // 0..480 pixel space
  x_m: number; // lateral offset (+ right, - left in camera frame)
  y_m: number;
  z_m: number; // forward distance from camera
  dist_m: number; // Euclidean norm of (x, y, z)
  cornersNorm?: Array<{ x: number; y: number }>; // decoded quad corners in normalized [0..1] camera image coords
}

export interface LogEntry {
  id: number;
  time: number;
  tag: 'scan' | 'approach' | 'maze' | 'system';
  text: string;
}

export interface SimSnapshot {
  phase: MazePhase;
  stepIndex: number;
  targetTagId: number | null;
  elapsedSec: number;
  stepElapsedSec: number;
  leftMotor: number;
  rightMotor: number;
  tagState: TagDetectionState;
  visibleTags: TagDetectionState[];
  robotX: number;
  robotZ: number;
  robotYaw: number;
  completedTags: number[];
}

// Convert Jetson/JetBot normalized motor command (-1..+1) into physical simulation speed
const LINEAR_SCALE = 1.65; // m/s per 1.0 motor command (realistic brisk visual pace matching 0.20 -> ~0.33 m/s)
const ANGULAR_SCALE = 14.5; // rad/s differential turn rate per 1.0 motor diff (so 0.06 scan speed ~ 1.7 rad/s -> crisp sweep)
const ROBOT_RADIUS_M = 0.135;

export class JetBotSimulationEngine {
  x = 0.0;
  z = 0.0;
  yaw = 0.35; // slight starting offset so robot actively scans to TAG 0
  leftMotor = 0;
  rightMotor = 0;
  leftWheelAngle = 0;
  rightWheelAngle = 0;

  phase: MazePhase = 'idle';
  stepIndex = 0;
  elapsedSec = 0;
  stepElapsedSec = 0;
  scanTotalSec = 0;
  pauseTimer = 0;
  lostTimer = 0;
  avoidTimer = 0;
  avoidTurnDir = 1; // +1 left, -1 right
  avoidSubphase: 'turn' | 'bypass' = 'turn';
  logThrottle = 0;
  logSeq = 0;
  completedTags: number[] = [];
  collided = false;

  trail: Array<{ x: number; z: number }> = [{ x: 0, z: 0 }];
  trailAccum = 0;

  tagState: TagDetectionState = {
    seen: false,
    tag_id: -1,
    center_x: 0,
    center_y: 0,
    x_m: 0,
    y_m: 0,
    z_m: 0,
    dist_m: 0,
  };
  visibleTags: TagDetectionState[] = [];

  private useExternalDetections = false;
  private obstacles: MazeObstacle[] = DEFAULT_OBSTACLES;
  private waypoints: AprilTagWaypoint[];
  private onLog: (entry: LogEntry) => void;
  private onComplete?: (success: boolean, totalSec: number, failedTag: number | null) => void;

  constructor(
    waypoints: AprilTagWaypoint[],
    onLog: (entry: LogEntry) => void,
    onComplete?: (success: boolean, totalSec: number, failedTag: number | null) => void
  ) {
    this.waypoints = waypoints;
    this.onLog = onLog;
    this.onComplete = onComplete;
  }

  setWaypoints(waypoints: AprilTagWaypoint[]) {
    this.waypoints = waypoints;
  }

  setObstacles(obstacles: MazeObstacle[]) {
    this.obstacles = obstacles;
  }

  /**
   * Feeds detections decoded strictly from the rendered virtual camera image.
   * When active, the engine never reads ground-truth tag positions or IDs from the scene.
   */
  setExternalDetections(detections: TagDetectionState[]) {
    this.useExternalDetections = true;
    this.visibleTags = detections;
    if (detections.length > 0) {
      const targetWp = this.waypoints[this.stepIndex];
      const targetHit = targetWp
        ? detections.find((d) => d.tag_id === targetWp.tag_id)
        : undefined;
      const primary =
        targetHit ??
        detections.reduce((best, cur) => (cur.z_m < best.z_m ? cur : best), detections[0]);
      this.tagState = { ...primary };
    } else {
      this.tagState = {
        seen: false,
        tag_id: -1,
        center_x: 0,
        center_y: 0,
        x_m: 0,
        y_m: 0,
        z_m: 0,
        dist_m: 0,
      };
    }
  }

  private emit(tag: LogEntry['tag'], text: string) {
    this.logSeq += 1;
    this.onLog({ id: this.logSeq, time: this.elapsedSec, tag, text });
  }

  resetPose(clearLogs = false) {
    this.x = 0.0;
    this.z = 0.0;
    // Start facing slightly rotated away from TAG 0 (+Z is front when yaw=0, TAG 0 is at -Z)
    this.yaw = Math.PI - 0.55;
    this.leftMotor = 0;
    this.rightMotor = 0;
    this.phase = 'idle';
    this.stepIndex = 0;
    this.elapsedSec = 0;
    this.stepElapsedSec = 0;
    this.scanTotalSec = 0;
    this.pauseTimer = 0;
    this.lostTimer = 0;
    this.avoidTimer = 0;
    this.avoidSubphase = 'turn';
    this.collided = false;
    this.completedTags = [];
    this.trail = [{ x: this.x, z: this.z }];
    this.trailAccum = 0;
    if (!this.useExternalDetections) {
      this.detectAprilTags();
    }
    if (clearLogs) {
      this.emit('system', 'Đã đặt lại JetBot về vị trí xuất phát [START].');
    }
  }

  startMaze() {
    this.x = 0.0;
    this.z = 0.0;
    this.yaw = Math.PI - 0.55;
    this.stepIndex = 0;
    this.elapsedSec = 0;
    this.stepElapsedSec = 0;
    this.scanTotalSec = 0;
    this.pauseTimer = 0;
    this.lostTimer = 0;
    this.avoidTimer = 0;
    this.avoidSubphase = 'turn';
    this.collided = false;
    this.logThrottle = 0;
    this.completedTags = [];
    this.trail = [{ x: this.x, z: this.z }];
    this.phase = 'scan';
    this.emit('maze', 'BẮT ĐẦU THỬ THÁCH MÊ CUNG! Lộ trình: TAG 0 → TAG 1 → TAG 2 → TAG 3');
    const wp = this.waypoints[0];
    this.emit('scan', `[Bước 1/${this.waypoints.length}] Đang tìm TAG ${wp.tag_id}, xoay ${wp.direction}, tốc độ ${wp.turn_speed_scan.toFixed(2)}`);
  }

  stop() {
    this.leftMotor = 0;
    this.rightMotor = 0;
    if (
      this.phase === 'scan' ||
      this.phase === 'approach' ||
      this.phase === 'avoid' ||
      this.phase === 'pause'
    ) {
      this.phase = 'idle';
      this.emit('system', 'Đã dừng motor robot.');
    }
  }

  /**
   * Highest-priority emergency stop (SPACE key / STOP button / focus loss).
   */
  emergencyStop(reason = 'STOP khẩn cấp — đã dừng động cơ.') {
    this.leftMotor = 0;
    this.rightMotor = 0;
    if (
      this.phase === 'scan' ||
      this.phase === 'approach' ||
      this.phase === 'avoid' ||
      this.phase === 'pause'
    ) {
      this.phase = 'idle';
    }
    this.emit('system', reason);
  }

  /**
   * Restarts the AprilTag search & recognition sequence (0 -> 1 -> 2 -> 3)
   * cleanly from the robot's current pose when handing over from MANUAL to AUTO mode.
   */
  restartAutoSearch() {
    this.leftMotor = 0;
    this.rightMotor = 0;
    this.stepIndex = 0;
    this.elapsedSec = 0;
    this.stepElapsedSec = 0;
    this.scanTotalSec = 0;
    this.pauseTimer = 0;
    this.lostTimer = 0;
    this.avoidTimer = 0;
    this.avoidSubphase = 'turn';
    this.collided = false;
    this.completedTags = [];
    this.trail = [{ x: this.x, z: this.z }];
    this.phase = 'scan';
    const wp = this.waypoints[0];
    this.emit('maze', 'Chuyển sang AUTO MODE — khởi động lại quy trình tìm kiếm AprilTag (0 → 1 → 2 → 3).');
    if (wp) {
      this.emit('scan', `[Bước 1/${this.waypoints.length}] Đang tìm TAG ${wp.tag_id}, xoay ${wp.direction}`);
    }
  }

  // Fallback geometric projection (only used before external WebGL pixel detector attaches)
  detectAprilTags() {
    if (this.useExternalDetections) return;
    const camOffsetFwd = 0.088; // camera mounted ~8.8cm ahead of robot center
    const camX = this.x + Math.sin(this.yaw) * camOffsetFwd;
    const camZ = this.z + Math.cos(this.yaw) * camOffsetFwd;

    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    // In Three.js right-handed coords (+Y up, +Z forward), left is +X and right is -X
    const rightX = -Math.cos(this.yaw);
    const rightZ = Math.sin(this.yaw);

    const detected: TagDetectionState[] = [];
    const maxHAngle = 0.62; // ~71° horizontal FOV for IMX219 wide-ish CSI camera

    for (const wp of this.waypoints) {
      const dx = wp.worldX - camX;
      const dz = wp.worldZ - camZ;

      const z_m = dx * fwdX + dz * fwdZ; // forward distance
      const x_m = dx * rightX + dz * rightZ; // lateral offset (+ right, - left)

      if (z_m <= 0.08 || z_m > 2.4) continue;

      // Check camera FOV
      const bearing = Math.atan2(x_m, z_m);
      if (Math.abs(bearing) > maxHAngle) continue;

      // Check tag front-face visibility (camera must be in front of the wall tag)
      const faceX = Math.sin(wp.facingYaw);
      const faceZ = Math.cos(wp.facingYaw);
      const toCamDot = faceX * (camX - wp.worldX) + faceZ * (camZ - wp.worldZ);
      if (toCamDot <= 0.04) continue;

      const center_x = REAL_CALIBRATION.cx + (x_m / z_m) * REAL_CALIBRATION.fx;
      const center_y = REAL_CALIBRATION.cy - (0.02 / z_m) * REAL_CALIBRATION.fy;
      const dist_m = Math.hypot(x_m, 0.02, z_m);

      detected.push({
        seen: true,
        tag_id: wp.tag_id,
        center_x,
        center_y,
        x_m,
        y_m: -0.02,
        z_m,
        dist_m,
      });
    }

    this.visibleTags = detected;

    // Pick largest (nearest) tag as primary TagState — exact same logic as AprilTagPerception.process_frame()
    if (detected.length > 0) {
      const primary = detected.reduce((best, cur) => (cur.z_m < best.z_m ? cur : best), detected[0]);
      this.tagState = { ...primary };
    } else {
      this.tagState = {
        seen: false,
        tag_id: -1,
        center_x: 0,
        center_y: 0,
        x_m: 0,
        y_m: 0,
        z_m: 0,
        dist_m: 0,
      };
    }
  }

  // Advance autonomous AprilTag maze state machine
  stepAutonomous(dt: number) {
    this.detectAprilTags();

    if (this.phase === 'idle' || this.phase === 'completed' || this.phase === 'failed') {
      this.leftMotor = 0;
      this.rightMotor = 0;
      return;
    }

    const wp = this.waypoints[this.stepIndex];
    if (!wp) return;

    this.elapsedSec += dt;
    this.stepElapsedSec += dt;
    this.logThrottle += dt;

    if (this.phase === 'scan') {
      this.scanTotalSec += dt;
      const targetHit = this.visibleTags.find((t) => t.tag_id === wp.tag_id);
      if (targetHit) {
        this.tagState = { ...targetHit };
        this.leftMotor = 0;
        this.rightMotor = 0;
        this.phase = 'approach';
        this.lostTimer = 0;
        this.stepElapsedSec = 0;
        this.scanTotalSec = 0;
        this.logThrottle = 0;
        this.emit('scan', `Camera thấy TAG ${wp.tag_id}! z=${targetHit.z_m.toFixed(3)}m · chuyển sang approach`);
        return;
      }

      if (this.scanTotalSec > wp.scan_timeout) {
        this.leftMotor = 0;
        this.rightMotor = 0;
        this.phase = 'failed';
        this.emit('maze', `Hết thời gian scan TAG ${wp.tag_id}! Dừng lại.`);
        this.onComplete?.(false, this.elapsedSec, wp.tag_id);
        return;
      }

      // After completing a full ~360° scan without seeing the tag (e.g., occluded behind an obstacle),
      // steer briefly into the clearest open corridor using LiDAR ranges to gain a new viewpoint.
      if (this.stepElapsedSec > 4.2) {
        const sectors = sampleRangeSectors(this.x, this.z, this.yaw, this.obstacles);
        this.avoidTurnDir =
          sectors.left + sectors.frontLeft >= sectors.right + sectors.frontRight ? 1 : -1;
        this.phase = 'avoid';
        this.avoidSubphase = sectors.front > 0.45 ? 'bypass' : 'turn';
        this.avoidTimer = 0;
        this.stepElapsedSec = 0;
        this.emit('maze', `Chưa thấy TAG ${wp.tag_id} sau 1 vòng quét — đổi góc quan sát qua phía thoáng.`);
        return;
      }

      if (wp.direction === 'left') {
        this.leftMotor = -wp.turn_speed_scan;
        this.rightMotor = wp.turn_speed_scan;
      } else {
        this.leftMotor = wp.turn_speed_scan;
        this.rightMotor = -wp.turn_speed_scan;
      }
    } else if (this.phase === 'approach') {
      const targetHit = this.visibleTags.find((t) => t.tag_id === wp.tag_id);
      if (!targetHit) {
        // Honest camera-only tracking: NO peeking at ground-truth tag coordinates!
        // If lost briefly, wait; if still missing (moved or occluded), re-enter scan phase.
        this.lostTimer += dt;
        this.leftMotor = 0;
        this.rightMotor = 0;
        if (this.lostTimer >= 0.45) {
          this.phase = 'scan';
          this.lostTimer = 0;
          this.stepElapsedSec = 0;
          this.emit('scan', `Mất dấu TAG ${wp.tag_id} trên camera — quay lại xoay quét tìm mục tiêu.`);
        } else if (this.logThrottle >= 0.35) {
          this.logThrottle = 0;
          this.emit('approach', `Mất dấu TAG ${wp.tag_id} — kiểm tra lại khung hình...`);
        }
        return;
      }

      this.lostTimer = 0;
      this.tagState = { ...targetHit };
      const s = targetHit;
      const zErr = s.z_m - wp.desired_z_m;
      const xErr = s.x_m;

      if (this.logThrottle >= 0.35) {
        this.logThrottle = 0;
        this.emit('approach', `z=${s.z_m.toFixed(3)}m  z_err=${zErr >= 0 ? '+' : ''}${zErr.toFixed(3)}  x_err=${xErr >= 0 ? '+' : ''}${xErr.toFixed(3)}`);
      }

      // 1. Stop condition (exact order from apriltag_jetbot.py)
      if (Math.abs(zErr) <= wp.stop_tolerance && Math.abs(xErr) <= wp.center_margin) {
        this.leftMotor = 0;
        this.rightMotor = 0;
        this.completedTags = [...this.completedTags, wp.tag_id];
        this.emit('approach', `Đã dừng tại TAG ${wp.tag_id} (z=${s.z_m.toFixed(3)}m).`);

        if (this.stepIndex >= this.waypoints.length - 1) {
          this.phase = 'completed';
          this.emit('maze', `HOÀN THÀNH MÊ CUNG! Tổng thời gian: ${this.elapsedSec.toFixed(2)}s`);
          this.onComplete?.(true, this.elapsedSec, null);
        } else {
          this.phase = 'pause';
          this.pauseTimer = wp.pause_after;
        }
        return;
      }

      if (this.stepElapsedSec > wp.approach_timeout) {
        this.leftMotor = 0;
        this.rightMotor = 0;
        this.phase = 'failed';
        this.emit('maze', `Hết thời gian approach TAG ${wp.tag_id}! Dừng lại.`);
        this.onComplete?.(false, this.elapsedSec, wp.tag_id);
        return;
      }

      // Check real obstacle clearance ahead before driving forward
      const sectors = sampleRangeSectors(this.x, this.z, this.yaw, this.obstacles);
      if (zErr > wp.stop_tolerance && sectors.front < 0.27 && sectors.front < s.z_m - 0.08) {
        this.phase = 'avoid';
        this.avoidSubphase = 'turn';
        this.avoidTimer = 0;
        this.avoidTurnDir = (sectors.left + sectors.frontLeft) >= (sectors.right + sectors.frontRight) ? 1 : -1;
        this.leftMotor = 0;
        this.rightMotor = 0;
        this.emit('maze', `Phát hiện vật cản (${sectors.front.toFixed(2)}m) — né sang ${this.avoidTurnDir > 0 ? 'trái' : 'phải'}.`);
        return;
      }

      // 2. Align laterally first before driving forward
      if (Math.abs(xErr) > wp.center_margin) {
        if (xErr > 0) {
          this.leftMotor = wp.approach_turn;
          this.rightMotor = -wp.approach_turn; // turn right
        } else {
          this.leftMotor = -wp.approach_turn;
          this.rightMotor = wp.approach_turn; // turn left
        }
      } else if (zErr > 0) {
        // 3. Drive forward (or back up at half speed if too close)
        this.leftMotor = wp.forward_speed;
        this.rightMotor = wp.forward_speed;
      } else {
        this.leftMotor = -wp.forward_speed * 0.5;
        this.rightMotor = -wp.forward_speed * 0.5;
      }
    } else if (this.phase === 'avoid') {
      // LiDAR obstacle-avoidance maneuver: turn toward clearer side, advance past obstacle, then re-scan
      const sectors = sampleRangeSectors(this.x, this.z, this.yaw, this.obstacles);
      this.avoidTimer += dt;

      if (this.avoidSubphase === 'turn') {
        const turnSpd = Math.max(0.06, wp.turn_speed_scan);
        this.leftMotor = this.avoidTurnDir > 0 ? -turnSpd : turnSpd;
        this.rightMotor = -this.leftMotor;
        if (sectors.front > 0.42 || this.avoidTimer > 1.2) {
          this.avoidSubphase = 'bypass';
          this.avoidTimer = 0;
        }
      } else {
        if (sectors.front < 0.24) {
          // Blocked again — pivot toward open side and resume scan
          this.phase = 'scan';
          this.stepElapsedSec = 0;
          this.emit('scan', `Đường vòng bị chặn — xoay quét tìm lại TAG ${wp.tag_id}.`);
        } else {
          this.leftMotor = wp.forward_speed * 0.78;
          this.rightMotor = wp.forward_speed * 0.78;
          if (this.avoidTimer > 0.85) {
            this.phase = 'scan';
            this.stepElapsedSec = 0;
            this.emit('scan', `Đã vòng qua vật cản — quét tìm lại TAG ${wp.tag_id}.`);
          }
        }
      }
    } else if (this.phase === 'pause') {
      this.leftMotor = 0;
      this.rightMotor = 0;
      this.pauseTimer -= dt;
      if (this.pauseTimer <= 0) {
        this.stepIndex += 1;
        this.stepElapsedSec = 0;
        this.logThrottle = 0;
        this.phase = 'scan';
        const nextWp = this.waypoints[this.stepIndex];
        this.emit('scan', `[Bước ${this.stepIndex + 1}/${this.waypoints.length}] Đang tìm TAG ${nextWp.tag_id}, xoay ${nextWp.direction}, tốc độ ${nextWp.turn_speed_scan.toFixed(2)}`);
      }
    }

    this.integratePhysics(dt);
  }

  // Advance manual differential-drive control (WASD / Arrow keys / touch buttons)
  // Camera pixel detection runs concurrently; hitting a wall/obstacle stops forward drive safely.
  stepManual(dt: number, throttle: number, steer: number, speedScale = 1) {
    if (throttle === 0 && steer === 0) {
      this.leftMotor = 0;
      this.rightMotor = 0;
      this.collided = false;
      if (!this.useExternalDetections) {
        this.detectAprilTags();
      }
      return;
    }

    const clampedScale = Math.max(0.2, Math.min(1.0, speedScale));
    const baseFwd = throttle * 0.30 * clampedScale;
    const baseTurn = steer * 0.085 * clampedScale;
    this.leftMotor = baseFwd - baseTurn;
    this.rightMotor = baseFwd + baseTurn;

    const prevX = this.x;
    const prevZ = this.z;
    this.integratePhysics(dt);

    // If driving straight into an obstacle/wall and forward progress was blocked, stop motors safely
    const fwdProgress =
      (this.x - prevX) * Math.sin(this.yaw) + (this.z - prevZ) * Math.cos(this.yaw);
    if (this.collided && throttle > 0 && fwdProgress < 0.0005) {
      this.leftMotor = 0;
      this.rightMotor = 0;
    }
    if (!this.useExternalDetections) {
      this.detectAprilTags();
    }
  }

  private integratePhysics(dt: number) {
    const v = ((this.leftMotor + this.rightMotor) * 0.5) * LINEAR_SCALE;
    const omega = (this.rightMotor - this.leftMotor) * ANGULAR_SCALE;

    this.yaw = normalizeAngle(this.yaw + omega * dt);
    const nx = this.x + Math.sin(this.yaw) * v * dt;
    const nz = this.z + Math.cos(this.yaw) * v * dt;

    // Resolve collisions against outer walls, interior partitions, and movable 3D obstacles
    const resolved = resolveRobotCollisions(nx, nz, ROBOT_RADIUS_M, this.obstacles);
    this.x = resolved.x;
    this.z = resolved.z;
    this.collided = resolved.collided;

    // Wheel visual rotation radians (radius = 0.034 m)
    const wheelR = 0.034;
    this.leftWheelAngle += ((this.leftMotor * LINEAR_SCALE) / wheelR) * dt;
    this.rightWheelAngle += ((this.rightMotor * LINEAR_SCALE) / wheelR) * dt;

    this.trailAccum += dt;
    if (this.trailAccum >= 0.08) {
      this.trailAccum = 0;
      const last = this.trail[this.trail.length - 1];
      if (!last || Math.hypot(this.x - last.x, this.z - last.z) > 0.015) {
        this.trail.push({ x: this.x, z: this.z });
        if (this.trail.length > 600) this.trail.shift();
      }
    }
  }

  snapshot(): SimSnapshot {
    const wp = this.waypoints[this.stepIndex];
    return {
      phase: this.phase,
      stepIndex: this.stepIndex,
      targetTagId: wp ? wp.tag_id : null,
      elapsedSec: this.elapsedSec,
      stepElapsedSec: this.stepElapsedSec,
      leftMotor: this.leftMotor,
      rightMotor: this.rightMotor,
      tagState: { ...this.tagState },
      visibleTags: this.visibleTags.map((t) => ({ ...t })),
      robotX: this.x,
      robotZ: this.z,
      robotYaw: this.yaw,
      completedTags: [...this.completedTags],
    };
  }
}

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}
