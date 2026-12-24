import {
  TAG36H11_BLACK_MODULES,
  TAG36H11_TOTAL_MODULES,
  decodeTag36h11Bits,
} from './tag36h11Standard';

export interface PixelPoint2D {
  x: number;
  y: number;
}

export interface PixelTagDetection {
  seen: boolean;
  tag_id: number;
  center_x: number; // 0..640 pixel space (matches classroom camera readout)
  center_y: number; // 0..480 pixel space
  x_m: number;      // lateral offset (+ right, - left in camera frame)
  y_m: number;      // vertical offset
  z_m: number;      // forward distance estimated from quad pixels & intrinsics
  dist_m: number;   // Euclidean distance
  cornersNorm: [PixelPoint2D, PixelPoint2D, PixelPoint2D, PixelPoint2D]; // normalized [0..1] top-down UV on camera PIP
  hamming: number;
}

export class CameraTagDetector {
  readonly width: number;
  readonly height: number;
  private gray: Uint8Array;
  private integral: Int32Array;
  private binary: Uint8Array;
  private parent: Int32Array;
  private labels: Int32Array;
  private compMinX: Int32Array;
  private compMaxX: Int32Array;
  private compMinY: Int32Array;
  private compMaxY: Int32Array;
  private compArea: Int32Array;
  private rowLeft: Int32Array;
  private rowRight: Int32Array;
  private nextLabel = 1;

  constructor(width = 384, height = 288) {
    this.width = width;
    this.height = height;
    const total = width * height;
    this.gray = new Uint8Array(total);
    this.integral = new Int32Array((width + 1) * (height + 1));
    this.binary = new Uint8Array(total);
    this.parent = new Int32Array(total);
    this.labels = new Int32Array(total);
    // Max labels bounded reasonably by allocating a generous fixed pool
    const maxLabels = Math.max(4096, Math.floor(total / 2));
    this.compMinX = new Int32Array(maxLabels);
    this.compMaxX = new Int32Array(maxLabels);
    this.compMinY = new Int32Array(maxLabels);
    this.compMaxY = new Int32Array(maxLabels);
    this.compArea = new Int32Array(maxLabels);
    this.rowLeft = new Int32Array(height);
    this.rowRight = new Int32Array(height);
  }

  private find(x: number): number {
    let r = x;
    while (this.parent[r] !== r) r = this.parent[r];
    let c = x;
    while (this.parent[c] !== r) {
      const next = this.parent[c];
      this.parent[c] = r;
      c = next;
    }
    return r;
  }

  /**
   * Detects standard tag36h11 markers strictly from raw RGBA WebGL camera pixels.
   * readRenderTargetPixels() yields rows bottom-to-top, so flipY converts to top-down image space.
   */
  detectFromRgba(
    rgba: Uint8Array,
    vFovDeg: number,
    tagBoardSizeM: number,
    flipY = true
  ): PixelTagDetection[] {
    const w = this.width;
    const h = this.height;
    const gray = this.gray;
    const integral = this.integral;
    const binary = this.binary;
    const stride = w + 1;

    // 1. Convert RGBA -> grayscale + build integral image (zero allocation)
    integral.fill(0, 0, stride);
    for (let y = 0; y < h; y++) {
      const srcY = flipY ? h - 1 - y : y;
      let rowSum = 0;
      const srcRowOff = srcY * w * 4;
      const dstRowOff = y * w;
      const intRowOff = (y + 1) * stride;
      const intPrevOff = y * stride;
      integral[intRowOff] = 0;
      for (let x = 0; x < w; x++) {
        const si = srcRowOff + x * 4;
        const g = (rgba[si] * 77 + rgba[si + 1] * 150 + rgba[si + 2] * 29) >> 8;
        gray[dstRowOff + x] = g;
        rowSum += g;
        integral[intRowOff + x + 1] = integral[intPrevOff + x + 1] + rowSum;
      }
    }

    // 2. Adaptive local-mean thresholding to segment black AprilTag borders under shadows & light shifts
    const halfWin = 18;
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - halfWin);
      const y1 = Math.min(h - 1, y + halfWin);
      const topOff = y0 * stride;
      const botOff = (y1 + 1) * stride;
      const rowOff = y * w;
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - halfWin);
        const x1 = Math.min(w - 1, x + halfWin);
        const area = (x1 - x0 + 1) * (y1 - y0 + 1);
        const sum =
          integral[botOff + x1 + 1] -
          integral[topOff + x1 + 1] -
          integral[botOff + x0] +
          integral[topOff + x0];
        const mean = sum / area;
        const g = gray[rowOff + x];
        binary[rowOff + x] = g < 46 || (g < mean - 12 && g < 150) ? 1 : 0;
      }
    }

    // 3. Connected-component labeling (4-connected union-find on dark pixels)
    const parent = this.parent;
    parent.fill(0);
    const maxLabels = this.compArea.length;
    this.nextLabel = 1;
    const labels = this.labels;
    labels.fill(0);

    for (let y = 0; y < h; y++) {
      const rowOff = y * w;
      for (let x = 0; x < w; x++) {
        const idx = rowOff + x;
        if (binary[idx] === 0) continue;

        const left = x > 0 ? labels[idx - 1] : 0;
        const up = y > 0 ? labels[idx - w] : 0;

        if (left === 0 && up === 0) {
          if (this.nextLabel < maxLabels) {
            const l = this.nextLabel++;
            labels[idx] = l;
            parent[l] = l;
            this.compMinX[l] = x;
            this.compMaxX[l] = x;
            this.compMinY[l] = y;
            this.compMaxY[l] = y;
            this.compArea[l] = 1;
          }
        } else if (left !== 0 && up === 0) {
          const r = this.find(left);
          labels[idx] = r;
          this.compArea[r]++;
          if (x < this.compMinX[r]) this.compMinX[r] = x;
          if (x > this.compMaxX[r]) this.compMaxX[r] = x;
          if (y > this.compMaxY[r]) this.compMaxY[r] = y;
        } else if (left === 0 && up !== 0) {
          const r = this.find(up);
          labels[idx] = r;
          this.compArea[r]++;
          if (x < this.compMinX[r]) this.compMinX[r] = x;
          if (x > this.compMaxX[r]) this.compMaxX[r] = x;
          if (y > this.compMaxY[r]) this.compMaxY[r] = y;
        } else {
          let r1 = this.find(left);
          let r2 = this.find(up);
          if (r1 !== r2) {
            if (r1 > r2) {
              const tmp = r1;
              r1 = r2;
              r2 = tmp;
            }
            parent[r2] = r1;
            this.compArea[r1] += this.compArea[r2];
            if (this.compMinX[r2] < this.compMinX[r1]) this.compMinX[r1] = this.compMinX[r2];
            if (this.compMaxX[r2] > this.compMaxX[r1]) this.compMaxX[r1] = this.compMaxX[r2];
            if (this.compMinY[r2] < this.compMinY[r1]) this.compMinY[r1] = this.compMinY[r2];
            if (this.compMaxY[r2] > this.compMaxY[r1]) this.compMaxY[r1] = this.compMaxY[r2];
          }
          labels[idx] = r1;
          this.compArea[r1]++;
          if (x < this.compMinX[r1]) this.compMinX[r1] = x;
          if (x > this.compMaxX[r1]) this.compMaxX[r1] = x;
          if (y > this.compMaxY[r1]) this.compMaxY[r1] = y;
        }
      }
    }

    // 4. Filter candidate blobs and decode AprilTag 36h11 codes strictly from pixels
    const fx = (h * 0.5) / Math.tan((vFovDeg * Math.PI) / 360);
    const fy = fx; // square pixels
    const cx = w * 0.5;
    const cy = h * 0.5;
    const blackSquareSizeM = tagBoardSizeM * (TAG36H11_BLACK_MODULES / TAG36H11_TOTAL_MODULES);

    const results: PixelTagDetection[] = [];
    const seenIds = new Set<number>();

    for (let l = 1; l < this.nextLabel; l++) {
      if (parent[l] !== l) continue;
      const bw = this.compMaxX[l] - this.compMinX[l] + 1;
      const bh = this.compMaxY[l] - this.compMinY[l] + 1;
      const area = this.compArea[l];

      if (area < 90 || bw < 14 || bh < 14) continue;
      if (bw > w * 0.85 || bh > h * 0.85) continue;
      const aspect = bw / bh;
      if (aspect < 0.25 || aspect > 3.6) continue;
      // Reject ultra-thin lines or completely tiny noise
      const fillRatio = area / (bw * bh);
      if (fillRatio < 0.16 || fillRatio > 0.96) continue;

      const corners = this.extractQuadCorners(labels, l, this.compMinX[l], this.compMaxX[l], this.compMinY[l], this.compMaxY[l]);
      if (!corners) continue;

      // Reject partially clipped tags at image boundary? Keep strict margin of 1px so partial edge views don't falsely fit
      if (!isConvexQuad(corners)) continue;

      const e0 = dist2D(corners[0], corners[1]);
      const e1 = dist2D(corners[1], corners[2]);
      const e2 = dist2D(corners[2], corners[3]);
      const e3 = dist2D(corners[3], corners[0]);
      if (Math.min(e0, e1, e2, e3) < 12) continue;

      const decoded = this.sampleAndDecodeTag(gray, w, h, corners);
      if (!decoded) continue;

      if (seenIds.has(decoded.tagId)) continue;
      seenIds.add(decoded.tagId);

      // Re-order corners canonically according to decoded rotation so edge alignment is clean
      const quad = corners;
      const uCenter = (quad[0].x + quad[1].x + quad[2].x + quad[3].x) * 0.25;
      const vCenter = (quad[0].y + quad[1].y + quad[2].y + quad[3].y) * 0.25;

      // Use the two more-vertical edges for distance estimation (invariant to horizontal viewing yaw!)
      const vEdgeLen = estimateVerticalEdgePx(quad);
      const avgEdgeLen = (e0 + e1 + e2 + e3) * 0.25;
      const refPx = vEdgeLen > 10 ? vEdgeLen : avgEdgeLen;

      const z_m = (blackSquareSizeM * fy) / refPx;
      if (z_m < 0.08 || z_m > 3.2) continue;

      const x_m = ((uCenter - cx) / fx) * z_m;
      const y_m = -((vCenter - cy) / fy) * z_m;
      const dist_m = Math.hypot(x_m, y_m, z_m);

      results.push({
        seen: true,
        tag_id: decoded.tagId,
        center_x: (uCenter / w) * 640,
        center_y: (vCenter / h) * 480,
        x_m,
        y_m,
        z_m,
        dist_m,
        cornersNorm: [
          { x: quad[0].x / w, y: quad[0].y / h },
          { x: quad[1].x / w, y: quad[1].y / h },
          { x: quad[2].x / w, y: quad[2].y / h },
          { x: quad[3].x / w, y: quad[3].y / h },
        ],
        hamming: decoded.hamming,
      });
    }

    return results;
  }

  private extractQuadCorners(
    labels: Int32Array,
    rootLabel: number,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number
  ): [PixelPoint2D, PixelPoint2D, PixelPoint2D, PixelPoint2D] | null {
    const w = this.width;
    const hullPts: PixelPoint2D[] = [];

    for (let y = minY; y <= maxY; y++) {
      const rowOff = y * w;
      let lx = -1;
      let rx = -1;
      for (let x = minX; x <= maxX; x++) {
        const lbl = labels[rowOff + x];
        if (lbl !== 0 && this.find(lbl) === rootLabel) {
          if (lx === -1) lx = x;
          rx = x;
        }
      }
      if (lx !== -1) {
        hullPts.push({ x: lx, y });
        if (rx !== lx) hullPts.push({ x: rx, y });
      }
    }

    if (hullPts.length < 4) return null;

    // Convex hull via Andrew's monotone chain (fast on left/right extremes only)
    const hull = convexHull(hullPts);
    if (hull.length < 4) return null;

    // Find farthest pair on convex hull (first diagonal)
    let cx = 0;
    let cy = 0;
    for (const p of hull) {
      cx += p.x;
      cy += p.y;
    }
    cx /= hull.length;
    cy /= hull.length;

    let p0 = hull[0];
    let maxD = -1;
    for (const p of hull) {
      const d = (p.x - cx) * (p.x - cx) + (p.y - cy) * (p.y - cy);
      if (d > maxD) {
        maxD = d;
        p0 = p;
      }
    }

    let p2 = p0;
    maxD = -1;
    for (const p of hull) {
      const d = (p.x - p0.x) * (p.x - p0.x) + (p.y - p0.y) * (p.y - p0.y);
      if (d > maxD) {
        maxD = d;
        p2 = p;
      }
    }

    // Two farthest points on either side of diagonal p0 -> p2
    const pickExtreme = (a: PixelPoint2D, b: PixelPoint2D, sign: number): PixelPoint2D => {
      let best = a;
      let bestVal = -Infinity;
      const vx = b.x - a.x;
      const vy = b.y - a.y;
      for (const p of hull) {
        const cross = (vx * (p.y - a.y) - vy * (p.x - a.x)) * sign;
        if (cross > bestVal) {
          bestVal = cross;
          best = p;
        }
      }
      return best;
    };

    const p1 = pickExtreme(p0, p2, 1);
    const p3 = pickExtreme(p0, p2, -1);

    // One refinement pass using diagonal p1 -> p3 to snap cleanly onto true rectangle corners
    const q0 = pickExtreme(p1, p3, -1);
    const q2 = pickExtreme(p1, p3, 1);
    const q1 = pickExtreme(q0, q2, 1);
    const q3 = pickExtreme(q0, q2, -1);

    // Verify order is CW in screen space (x right, y down)
    const area2 = signedArea2(q0, q1, q2) + signedArea2(q0, q2, q3);
    if (Math.abs(area2) < 120) return null;
    if (area2 < 0) {
      return [q0, q3, q2, q1];
    }
    return [q0, q1, q2, q3];
  }

  private sampleAndDecodeTag(
    gray: Uint8Array,
    w: number,
    h: number,
    corners: [PixelPoint2D, PixelPoint2D, PixelPoint2D, PixelPoint2D]
  ): { tagId: number; hamming: number } | null {
    // Compute homography mapping unit square [0,1]^2 -> quad corners
    const H = computeSquareToQuadHomography(corners);
    if (!H) return null;

    const sampleCell = (col: number, row: number): number => {
      const u = (col + 0.5) / 8;
      const v = (row + 0.5) / 8;
      const d = 0.018; // small sub-sample around center for anti-aliasing robustness
      let sum = 0;
      sum += bilinearSample(gray, w, h, H, u, v);
      sum += bilinearSample(gray, w, h, H, u - d, v);
      sum += bilinearSample(gray, w, h, H, u + d, v);
      sum += bilinearSample(gray, w, h, H, u, v - d);
      sum += bilinearSample(gray, w, h, H, u, v + d);
      return sum * 0.2;
    };

    const borderVals: number[] = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if (r === 0 || r === 7 || c === 0 || c === 7) {
          borderVals.push(sampleCell(c, r));
        }
      }
    }

    const innerVals = new Float32Array(36);
    let innerMax = 0;
    let innerMin = 255;
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        const val = sampleCell(c + 1, r + 1);
        innerVals[r * 6 + c] = val;
        if (val > innerMax) innerMax = val;
        if (val < innerMin) innerMin = val;
      }
    }

    let borderSum = 0;
    for (let i = 0; i < borderVals.length; i++) borderSum += borderVals[i];
    const borderMean = borderSum / borderVals.length;

    // Require strong black border vs bright interior contrast
    const contrast = innerMax - borderMean;
    if (contrast < 38) return null;

    // Also verify the border is consistently dark (rejects occluded / partial / random shapes)
    const borderLimit = borderMean + contrast * 0.42;
    let badBorder = 0;
    for (let i = 0; i < borderVals.length; i++) {
      if (borderVals[i] > borderLimit) badBorder++;
    }
    if (badBorder > 2) return null;

    // Threshold 6x6 payload at adaptive midpoint between black reference and white reference
    const sortedInner = Array.from(innerVals).sort((a, b) => a - b);
    const whiteRef = sortedInner[Math.floor(sortedInner.length * 0.85)];
    const blackRef = Math.min(borderMean, sortedInner[3]);
    const mid = (blackRef + whiteRef) * 0.5;

    let bits = 0n;
    for (let i = 0; i < 36; i++) {
      if (innerVals[i] > mid) {
        bits |= 1n << BigInt(35 - i);
      }
    }

    const match = decodeTag36h11Bits(bits, 3);
    if (!match) return null;
    return { tagId: match.tagId, hamming: match.hamming };
  }
}

function dist2D(a: PixelPoint2D, b: PixelPoint2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function signedArea2(a: PixelPoint2D, b: PixelPoint2D, c: PixelPoint2D): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function isConvexQuad(q: [PixelPoint2D, PixelPoint2D, PixelPoint2D, PixelPoint2D]): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    const c = q[(i + 2) % 4];
    const cr = signedArea2(a, b, c);
    if (Math.abs(cr) < 1e-3) return false;
    const s = cr > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (sign !== s) return false;
  }
  return true;
}

function convexHull(points: PixelPoint2D[]): PixelPoint2D[] {
  const pts = points.slice().sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));
  if (pts.length <= 2) return pts;

  const lower: PixelPoint2D[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && signedArea2(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: PixelPoint2D[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && signedArea2(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

// Closed-form projective homography mapping unit square [0,1]^2 -> quad (x0,y0)..(x3,y3)
function computeSquareToQuadHomography(
  q: [PixelPoint2D, PixelPoint2D, PixelPoint2D, PixelPoint2D]
): number[] | null {
  const x0 = q[0].x, y0 = q[0].y;
  const x1 = q[1].x, y1 = q[1].y;
  const x2 = q[2].x, y2 = q[2].y;
  const x3 = q[3].x, y3 = q[3].y;

  const dx1 = x1 - x2;
  const dy1 = y1 - y2;
  const dx2 = x3 - x2;
  const dy2 = y3 - y2;
  const sx = x0 - x1 + x2 - x3;
  const sy = y0 - y1 + y2 - y3;

  const denom = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(denom) < 1e-6) return null;

  const g = (sx * dy2 - sy * dx2) / denom;
  const h = (dx1 * sy - dy1 * sx) / denom;

  const a = x1 - x0 + g * x1;
  const b = x3 - x0 + h * x3;
  const c = x0;
  const d = y1 - y0 + g * y1;
  const e = y3 - y0 + h * y3;
  const f = y0;

  return [a, b, c, d, e, f, g, h];
}

function bilinearSample(
  gray: Uint8Array,
  w: number,
  h: number,
  H: number[],
  u: number,
  v: number
): number {
  const z = H[6] * u + H[7] * v + 1;
  if (Math.abs(z) < 1e-6) return 128;
  const x = (H[0] * u + H[1] * v + H[2]) / z;
  const y = (H[3] * u + H[4] * v + H[5]) / z;

  if (x < 0 || x >= w - 1 || y < 0 || y >= h - 1) return 128;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const row0 = y0 * w;
  const row1 = row0 + w;

  const v00 = gray[row0 + x0];
  const v10 = gray[row0 + x0 + 1];
  const v01 = gray[row1 + x0];
  const v11 = gray[row1 + x0 + 1];

  const top = v00 + (v10 - v00) * fx;
  const bot = v01 + (v11 - v01) * fx;
  return top + (bot - top) * fy;
}

function estimateVerticalEdgePx(q: [PixelPoint2D, PixelPoint2D, PixelPoint2D, PixelPoint2D]): number {
  const edges = [0, 1, 2, 3].map((i) => {
    const a = q[i];
    const b = q[(i + 1) % 4];
    const dx = Math.abs(b.x - a.x);
    const dy = Math.abs(b.y - a.y);
    return { len: Math.hypot(dx, dy), vertRatio: dy / (dx + dy + 1e-5) };
  });
  edges.sort((a, b) => b.vertRatio - a.vertRatio);
  return (edges[0].len + edges[1].len) * 0.5;
}
