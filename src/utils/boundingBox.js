export function getBoundingBoxStyle(bbox) {
  if (!bbox) return null;

  const x = Number(bbox.x);
  const y = Number(bbox.y);
  const width = Number(bbox.width);
  const height = Number(bbox.height ?? bbox.width);
  const values = [x, y, width, height];

  if (values.some(value => !Number.isFinite(value) || value < 0 || value > 1)) return null;
  if (width === 0 || height === 0 || x >= 1 || y >= 1) return null;

  return {
    left: `${x * 100}%`,
    top: `${y * 100}%`,
    width: `${Math.min(width, 1 - x) * 100}%`,
    height: `${Math.min(height, 1 - y) * 100}%`,
  };
}
