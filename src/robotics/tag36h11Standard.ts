// Official AprilRobotics tag36h11 36-bit codewords (AprilRobotics/apriltag tag36h11.c)
// Bit convention in AprilTag codedata: 1 = WHITE, 0 = BLACK, row-major MSB -> LSB in 6x6 payload.
export const TAG36H11_CODEWORDS: Record<number, bigint> = {
  0: 0x0000000d7e00984bn,
  1: 0x0000000dda664ca7n,
  2: 0x0000000dc4a1c821n,
  3: 0x0000000e17b470e9n,
};

// Grid proportions of standard 10x10 tag36h11 print:
// 1-cell white quiet zone + 1-cell black outer border + 6x6 data payload + 1-cell black border + 1-cell white quiet zone.
export const TAG36H11_TOTAL_MODULES = 10;
export const TAG36H11_BLACK_MODULES = 8;
export const TAG36H11_DATA_MODULES = 6;

// Build 6x6 inner matrix using local texture convention: 1 = BLACK, 0 = WHITE
export function codewordToBlackMatrix(codeword: bigint): number[][] {
  const matrix: number[][] = [];
  for (let r = 0; r < TAG36H11_DATA_MODULES; r++) {
    const row: number[] = [];
    for (let c = 0; c < TAG36H11_DATA_MODULES; c++) {
      const bitIndex = 35 - (r * TAG36H11_DATA_MODULES + c);
      const isWhite = Number((codeword >> BigInt(bitIndex)) & 1n) === 1;
      row.push(isWhite ? 0 : 1);
    }
    matrix.push(row);
  }
  return matrix;
}

export const TAG36H11_STANDARD_MATRICES: Record<number, number[][]> = {
  0: codewordToBlackMatrix(TAG36H11_CODEWORDS[0]),
  1: codewordToBlackMatrix(TAG36H11_CODEWORDS[1]),
  2: codewordToBlackMatrix(TAG36H11_CODEWORDS[2]),
  3: codewordToBlackMatrix(TAG36H11_CODEWORDS[3]),
};

// Precompute all 4 90-degree CW rotations (in 1=WHITE bit space) for fast decoding
function rotate36CW(bits: bigint): bigint {
  let out = 0n;
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      const srcBit = Number((bits >> BigInt(35 - (r * 6 + c))) & 1n);
      const nr = c;
      const nc = 5 - r;
      if (srcBit === 1) {
        out |= 1n << BigInt(35 - (nr * 6 + nc));
      }
    }
  }
  return out;
}

interface PrecomputedTagCode {
  tagId: number;
  rotation: number; // 0, 1, 2, 3 (number of 90-deg CW rotations)
  bits: bigint;
}

const PRECOMPUTED_CODES: PrecomputedTagCode[] = [];
for (const [idStr, code] of Object.entries(TAG36H11_CODEWORDS)) {
  const tagId = Number(idStr);
  let cur = code;
  for (let rot = 0; rot < 4; rot++) {
    PRECOMPUTED_CODES.push({ tagId, rotation: rot, bits: cur });
    cur = rotate36CW(cur);
  }
}

function popcount64(v: bigint): number {
  let x = v;
  let count = 0;
  while (x > 0n) {
    x &= x - 1n;
    count++;
  }
  return count;
}

export interface TagDecodeMatch {
  tagId: number;
  rotation: number;
  hamming: number;
}

/**
 * Decodes a 36-bit row-major payload (1 = WHITE, 0 = BLACK) against standard tag36h11 IDs 0..3.
 * Returns null if Hamming distance exceeds maxHamming or the match is ambiguous.
 */
export function decodeTag36h11Bits(bits: bigint, maxHamming = 3): TagDecodeMatch | null {
  let best: TagDecodeMatch | null = null;
  let secondBest = 99;

  for (const entry of PRECOMPUTED_CODES) {
    const dist = popcount64(bits ^ entry.bits);
    if (!best || dist < best.hamming) {
      if (best && best.tagId !== entry.tagId) {
        secondBest = Math.min(secondBest, best.hamming);
      }
      best = { tagId: entry.tagId, rotation: entry.rotation, hamming: dist };
    } else if (entry.tagId !== best.tagId && dist < secondBest) {
      secondBest = dist;
    }
  }

  if (!best || best.hamming > maxHamming) return null;
  // Require clear margin against any other tag ID (tag36h11 has min Hamming = 11)
  if (secondBest - best.hamming < 2) return null;
  return best;
}
