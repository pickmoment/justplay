// All values are in audio-clock seconds. Keep a slightly late attack, but
// advance past older steps without shifting the phase of the pattern.
export function missedSteps(lateness: number, interval: number, tolerance = 0.025) {
  return Math.max(0, Math.ceil((lateness - tolerance) / interval))
}
