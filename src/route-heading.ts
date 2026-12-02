import { sampleAtDistance, type RouteArcLengthPath } from './route-arc-length';
import { Vector3 } from 'three';

/**
 * Route heading (radyan), Three.js XZ düzleminde.
 * `atan2(dx, dz)` — 0 ≈ dünya +Z, +π/2 ≈ +X.
 *
 * Map → world: `(x, y) → (x, -, -y)`. Map +Y (plan “kuzey”) → world −Z.
 * Bu yüzden map +Y yürüyüşü heading ≈ π üretir; kamera −Z’ye bakarken heading-up doğru hizalanır.
 */

const TMP_CUR = new Vector3();
const TMP_LOOK = new Vector3();
const TMP_TAN = new Vector3();
const TMP_LOOK_TAN = new Vector3();

export interface SmoothHeadingOptions {
  /** derece/saniye üst sınırı */
  maxRotationSpeed: number;
  /** 0–1 yumuşatma katsayısı (yüksek = daha hızlı yaklaşır) */
  smoothing: number;
  /** Bu açıdan küçük değişimler yok sayılır (derece) */
  deadZoneDegrees: number;
}

/** Açıyı (−π, π] aralığına getir. */
export function normalizeAngle(radians: number): number {
  if (!Number.isFinite(radians)) return 0;
  let a = radians;
  while (a <= -Math.PI) a += Math.PI * 2;
  while (a > Math.PI) a -= Math.PI * 2;
  return a;
}

/** `to − from` en kısa yol (radyan, (−π, π]). */
export function shortestAngleDelta(from: number, to: number): number {
  return normalizeAngle(to - from);
}

/**
 * Arc-length mesafesinde look-ahead bearing.
 * Sıfır/tekrar segmentlerde güvenli fallback (son geçerli teğet veya 0).
 */
export function computeRouteHeading(
  path: RouteArcLengthPath,
  distance: number,
  lookAheadDistance: number,
  fallbackHeading = 0
): number {
  if (!path.points.length) return normalizeAngle(fallbackHeading);
  if (path.totalLength <= 1e-8 || path.points.length < 2) {
    const t = path.samples[0]?.tangent;
    if (t && t.lengthSq() > 1e-10) return normalizeAngle(Math.atan2(t.x, t.z));
    return normalizeAngle(fallbackHeading);
  }

  const d0 = Math.min(Math.max(distance, 0), path.totalLength);
  const ahead = Math.max(lookAheadDistance, 0.35);
  const d1 = Math.min(path.totalLength, d0 + ahead);

  sampleAtDistance(path, d0, TMP_CUR, TMP_TAN);
  sampleAtDistance(path, d1, TMP_LOOK, TMP_LOOK_TAN);

  const dx = TMP_LOOK.x - TMP_CUR.x;
  const dz = TMP_LOOK.z - TMP_CUR.z;
  if (dx * dx + dz * dz < 1e-10) {
    // Look-ahead çöktü — teğet kullan
    if (TMP_TAN.lengthSq() > 1e-10) return normalizeAngle(Math.atan2(TMP_TAN.x, TMP_TAN.z));
    return normalizeAngle(fallbackHeading);
  }
  return normalizeAngle(Math.atan2(dx, dz));
}

/**
 * Frame-rate bağımsız yumuşak heading.
 * Dead-zone altı titreşim yok; maxRotationSpeed ile anlık sıçrama engellenir.
 */
export function smoothHeading(
  current: number,
  target: number,
  deltaSeconds: number,
  options: SmoothHeadingOptions
): number {
  const dt = Math.min(Math.max(deltaSeconds, 0), 0.05);
  if (dt <= 0) return normalizeAngle(current);

  const delta = shortestAngleDelta(current, target);
  const dead = (Math.max(0, options.deadZoneDegrees) * Math.PI) / 180;
  if (Math.abs(delta) <= dead) return normalizeAngle(current);

  const smoothing = Math.min(Math.max(options.smoothing, 0.02), 1);
  // Exp yaklaşım — dt bağımsız hissedilir
  const alpha = 1 - Math.exp(-smoothing * 12 * dt);
  let step = delta * alpha;

  const maxRad = (Math.max(1, options.maxRotationSpeed) * Math.PI) / 180 * dt;
  if (Math.abs(step) > maxRad) step = Math.sign(step) * maxRad;

  return normalizeAngle(current + step);
}

/**
 * Heading-up: hedeften kameraya yön vektörü (fitBounds `direction`).
 * Yürüme yönünün gerisinde + güvenli pitch.
 * `camera.up` (0,1,0) korunur — roll yok.
 */
export function headingToCameraDirection(
  heading: number,
  pitchDeg: number,
  out: Vector3
): Vector3 {
  const pitch = (Math.min(62, Math.max(28, pitchDeg)) * Math.PI) / 180;
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  // Kameranın target’a göre konumu: yürüyüşün gerisi
  out.set(-Math.sin(heading) * cosP, sinP, -Math.cos(heading) * cosP);
  if (out.lengthSq() < 1e-10) out.set(0.7, 0.5, 0.7);
  else out.normalize();
  return out;
}

/** Dünya −Z = plan kuzeyi (map +Y). */
export function northHeading(): number {
  return Math.PI; // atan2(0, -1)
}

/** Kamera bakış azimutundan pusula iğnesi CSS dönüşü (derece). */
export function compassRotationDegrees(cameraAzimuth: number): number {
  // İğne, ekranda kuzeyi göstersin: north − cameraLook
  const delta = shortestAngleDelta(cameraAzimuth, northHeading());
  return (-delta * 180) / Math.PI;
}

/** Kamera→target vektöründen bakış azimutu (atan2(dx,dz)). */
export function cameraLookAzimuth(cameraX: number, cameraZ: number, targetX: number, targetZ: number): number {
  const dx = targetX - cameraX;
  const dz = targetZ - cameraZ;
  if (dx * dx + dz * dz < 1e-10) return 0;
  return normalizeAngle(Math.atan2(dx, dz));
}

/**
 * Dönüşe yaklaşırken look-ahead’i artır (turn anticipation).
 * `turnAnticipation` 0–1; proximity wide’da daha düşük hassasiyet için dışarıdan küçültülür.
 */
export function effectiveLookAhead(
  baseLookAhead: number,
  turnAnticipation: number,
  proximityScale = 1
): number {
  const ant = Math.min(Math.max(turnAnticipation, 0), 1.5);
  return Math.max(0.5, baseLookAhead * (0.55 + ant * 0.7) * proximityScale);
}
