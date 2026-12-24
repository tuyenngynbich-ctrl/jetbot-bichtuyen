export interface HandLandmark {
  x: number;
  y: number;
  z: number;
}

export type GestureKind =
  | 'no_hand'
  | 'index_up'      // Giơ ngón trỏ (1 ngón) -> Tiến
  | 'index_middle'  // Giơ ngón trỏ + ngón giữa (2 ngón) -> Lùi
  | 'thumb_only'    // Giơ ngón cái -> Quay phải
  | 'pinky_only'    // Giơ ngón út -> Quay trái
  | 'open_palm'     // Xòe cả 5 ngón tay -> Dừng
  | 'other';        // Khác / nắm tay -> Dừng an toàn

export type RobotGestureCommand = 'FORWARD' | 'BACKWARD' | 'RIGHT' | 'LEFT' | 'STOP';

export interface GestureClassification {
  gesture: GestureKind;
  command: RobotGestureCommand;
  statusText: string; // Tiếng Việt ngắn gọn: Tiến / Lùi / Quay phải / Quay trái / Dừng
  label: string;      // Mô tả cử chỉ chi tiết
}

export const COMMAND_STATUS_VI: Record<RobotGestureCommand, string> = {
  FORWARD: 'Tiến',
  BACKWARD: 'Lùi',
  RIGHT: 'Quay phải',
  LEFT: 'Quay trái',
  STOP: 'Dừng',
};

export const GESTURE_LABELS: Record<GestureKind, string> = {
  no_hand: 'Không thấy tay',
  index_up: 'Ngón trỏ (1 ngón)',
  index_middle: 'Trỏ + giữa (2 ngón)',
  thumb_only: 'Giơ ngón cái',
  pinky_only: 'Giơ ngón út',
  open_palm: 'Xòe 5 ngón tay',
  other: 'Cử chỉ chưa gán',
};

function dist2(a: HandLandmark, b: HandLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Pure MediaPipe 21-landmark classifier for single-hand JetBot control:
 * - Index only (1 finger)      -> FORWARD  (Tiến)
 * - Index + Middle (2 fingers) -> BACKWARD (Lùi)
 * - Thumb only                 -> RIGHT    (Quay phải)
 * - Pinky only                 -> LEFT     (Quay trái)
 * - All 5 fingers open         -> STOP     (Dừng)
 * - No hand / ambiguous        -> STOP     (Dừng an toàn)
 */
export function classifyHandLandmarks(
  landmarks: HandLandmark[] | null | undefined
): GestureClassification {
  if (!landmarks || landmarks.length < 21) {
    return {
      gesture: 'no_hand',
      command: 'STOP',
      statusText: COMMAND_STATUS_VI.STOP,
      label: GESTURE_LABELS.no_hand,
    };
  }

  const wrist = landmarks[0];
  const thumbMcp = landmarks[2];
  const thumbIp = landmarks[3];
  const thumbTip = landmarks[4];

  const indexMcp = landmarks[5];
  const indexPip = landmarks[6];
  const indexTip = landmarks[8];

  const middleMcp = landmarks[9];
  const middlePip = landmarks[10];
  const middleTip = landmarks[12];

  const ringMcp = landmarks[13];
  const ringPip = landmarks[14];
  const ringTip = landmarks[16];

  const pinkyMcp = landmarks[17];
  const pinkyPip = landmarks[18];
  const pinkyTip = landmarks[20];

  // Distance-invariant scale reference (wrist -> middle MCP)
  const handScale = Math.max(0.05, dist2(wrist, middleMcp));

  // Four main fingers: compare wrist->tip distance against wrist->PIP & vertical extension
  const isFingerExtended = (tip: HandLandmark, pip: HandLandmark, mcp: HandLandmark) => {
    const tipDist = dist2(wrist, tip);
    const pipDist = dist2(wrist, pip);
    return tipDist > pipDist * 1.12 && tipDist > handScale * 1.25 && tip.y < mcp.y + handScale * 0.4;
  };

  const isFingerCurled = (tip: HandLandmark, pip: HandLandmark) => {
    return dist2(wrist, tip) < dist2(wrist, pip) * 1.08;
  };

  const indexExt = isFingerExtended(indexTip, indexPip, indexMcp);
  const middleExt = isFingerExtended(middleTip, middlePip, middleMcp);
  const ringExt = isFingerExtended(ringTip, ringPip, ringMcp);
  const pinkyExt = isFingerExtended(pinkyTip, pinkyPip, pinkyMcp);

  const indexCurl = isFingerCurled(indexTip, indexPip);
  const middleCurl = isFingerCurled(middleTip, middlePip);
  const ringCurl = isFingerCurled(ringTip, ringPip);
  const pinkyCurl = isFingerCurled(pinkyTip, pinkyPip);

  // Thumb extended checks (works for left or right hand, pointing up or sideways)
  const thumbTipToIndexMcp = dist2(thumbTip, indexMcp);
  const thumbIpToIndexMcp = dist2(thumbIp, indexMcp);
  const thumbTipToPinkyMcp = dist2(thumbTip, pinkyMcp);
  const thumbMcpToPinkyMcp = dist2(thumbMcp, pinkyMcp);
  const thumbExt =
    thumbTipToIndexMcp > handScale * 0.60 &&
    thumbTipToIndexMcp > thumbIpToIndexMcp * 1.05 &&
    thumbTipToPinkyMcp > thumbMcpToPinkyMcp * 1.08;

  const mainExtCount = [indexExt, middleExt, ringExt, pinkyExt].filter(Boolean).length;
  const mainCurlCount = [indexCurl, middleCurl, ringCurl, pinkyCurl].filter(Boolean).length;

  // 1. Highest safety priority: All 5 fingers open (xòe bàn tay) -> STOP (Dừng)
  if (mainExtCount === 4 && thumbExt) {
    return {
      gesture: 'open_palm',
      command: 'STOP',
      statusText: COMMAND_STATUS_VI.STOP,
      label: GESTURE_LABELS.open_palm,
    };
  }

  // 2. Index only (1 finger) -> FORWARD (Tiến)
  if (indexExt && !middleExt && !ringExt && !pinkyExt && !thumbExt && middleCurl && ringCurl && pinkyCurl) {
    return {
      gesture: 'index_up',
      command: 'FORWARD',
      statusText: COMMAND_STATUS_VI.FORWARD,
      label: GESTURE_LABELS.index_up,
    };
  }

  // 3. Index + Middle (2 fingers) -> BACKWARD (Lùi)
  if (indexExt && middleExt && !ringExt && !pinkyExt && !thumbExt && ringCurl && pinkyCurl) {
    return {
      gesture: 'index_middle',
      command: 'BACKWARD',
      statusText: COMMAND_STATUS_VI.BACKWARD,
      label: GESTURE_LABELS.index_middle,
    };
  }

  // 4. Thumb only -> RIGHT (Quay phải)
  if (thumbExt && mainExtCount === 0 && mainCurlCount >= 3) {
    return {
      gesture: 'thumb_only',
      command: 'RIGHT',
      statusText: COMMAND_STATUS_VI.RIGHT,
      label: GESTURE_LABELS.thumb_only,
    };
  }

  // 5. Pinky only -> LEFT (Quay trái)
  if (pinkyExt && !indexExt && !middleExt && !ringExt && !thumbExt && indexCurl && middleCurl && ringCurl) {
    return {
      gesture: 'pinky_only',
      command: 'LEFT',
      statusText: COMMAND_STATUS_VI.LEFT,
      label: GESTURE_LABELS.pinky_only,
    };
  }

  // Default safe STOP for fist, unknown, or transitional hand poses
  return {
    gesture: 'other',
    command: 'STOP',
    statusText: COMMAND_STATUS_VI.STOP,
    label: GESTURE_LABELS.other,
  };
}

/**
 * Safety debounce filter:
 * - STOP commands apply IMMEDIATELY (0 frame delay).
 * - Motion commands (FORWARD/BACKWARD/LEFT/RIGHT) require `confirmFrames` consecutive matches.
 */
export class GestureStabilityFilter {
  private candidate: RobotGestureCommand = 'STOP';
  private streak = 0;
  private output: RobotGestureCommand = 'STOP';
  private readonly confirmFrames: number;

  constructor(confirmFrames = 2) {
    this.confirmFrames = confirmFrames;
  }

  update(raw: RobotGestureCommand): RobotGestureCommand {
    if (raw === 'STOP') {
      this.candidate = 'STOP';
      this.streak = 0;
      this.output = 'STOP';
      return 'STOP';
    }
    if (raw === this.candidate) {
      this.streak += 1;
    } else {
      this.candidate = raw;
      this.streak = 1;
    }
    if (this.streak >= this.confirmFrames) {
      this.output = this.candidate;
    }
    return this.output;
  }

  reset() {
    this.candidate = 'STOP';
    this.streak = 0;
    this.output = 'STOP';
  }
}
