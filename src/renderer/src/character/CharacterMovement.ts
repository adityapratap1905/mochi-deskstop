/** Approximate a natural Mixamo stride from one full walk-cycle's duration. */
export function calculateWalkSpeed(characterHeightPixels: number, cycleDurationSeconds: number | undefined): number {
  const stridePixels = characterHeightPixels * 0.72
  if (!Number.isFinite(cycleDurationSeconds) || !cycleDurationSeconds || cycleDurationSeconds <= 0) {
    return Math.max(80, Math.min(180, stridePixels))
  }
  return Math.max(70, Math.min(220, stridePixels / cycleDurationSeconds))
}

/** Slow or speed up the authored clip when desktop travel hits a configured speed bound. */
export function calculateWalkPlaybackRate(
  characterHeightPixels: number,
  cycleDurationSeconds: number | undefined,
  travelSpeedPixelsPerSecond: number
): number {
  if (!Number.isFinite(cycleDurationSeconds) || !cycleDurationSeconds || cycleDurationSeconds <= 0) return 1
  const authoredCycleSpeed = (characterHeightPixels * 0.72) / cycleDurationSeconds
  if (authoredCycleSpeed <= 0) return 1
  return Math.max(0.5, Math.min(1.6, travelSpeedPixelsPerSecond / authoredCycleSpeed))
}

export function approachAngle(current: number, target: number, delta: number, responsiveness = 5): number {
  const difference = Math.atan2(Math.sin(target - current), Math.cos(target - current))
  return current + difference * (1 - Math.exp(-responsiveness * delta))
}

