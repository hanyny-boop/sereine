// Every room gets a complete reading interval, including the first and last.
export function roomAtProgress(progress, count, current = 0) {
  if (count < 2) return 0
  const position = Math.max(0, Math.min(1, progress)) * count
  const next = Math.min(count - 1, Math.floor(position))
  // A narrow dead band prevents flickering when a trackpad rests on a boundary.
  if (next > current && position < next + .06) return current
  if (next < current && position > next + 1 - .06) return current
  return next
}

export function roomReadingPosition(index, count) {
  return (Math.max(0, Math.min(count - 1, index)) + .5) / count
}
