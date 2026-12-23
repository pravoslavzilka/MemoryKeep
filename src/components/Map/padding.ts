export interface Padding {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** Shrinks padding so at least `min` px of map stay visible in each direction. */
export function clampPadding(p: Padding, width: number, height: number, min = 80): Padding {
  const scaleV = p.top + p.bottom > height - min ? Math.max(0, height - min) / (p.top + p.bottom) : 1;
  const scaleH = p.left + p.right > width - min ? Math.max(0, width - min) / (p.left + p.right) : 1;
  return { top: p.top * scaleV, bottom: p.bottom * scaleV, left: p.left * scaleH, right: p.right * scaleH };
}
