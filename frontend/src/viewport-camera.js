// Match the vertical scale at the orbit target when changing projection.
export const ORTHO_HALF_HEIGHT = 100
const tangent = Math.tan(35 * Math.PI / 360)
const clampZoom = zoom => Math.max(0.00001, Math.min(10000, zoom))
export const zoomForDistance = distance => clampZoom(ORTHO_HALF_HEIGHT / (distance * tangent))
export const distanceForZoom = zoom => ORTHO_HALF_HEIGHT / (clampZoom(zoom) * tangent)

export function projectionCamera({ PerspectiveCamera, OrthographicCamera }, source, target, aspect, orthographic) {
  const offset = source.position.clone().sub(target)
  const next = orthographic
    ? new OrthographicCamera(-ORTHO_HALF_HEIGHT * aspect, ORTHO_HALF_HEIGHT * aspect,
      ORTHO_HALF_HEIGHT, -ORTHO_HALF_HEIGHT, source.near, source.far)
    : new PerspectiveCamera(35, aspect, source.near, source.far)
  next.up.copy(source.up)
  next.quaternion.copy(source.quaternion)
  if (orthographic) next.zoom = zoomForDistance(offset.length())
  else {
    const distance = distanceForZoom(source.zoom)
    offset.setLength(distance)
    next.near = Math.max(0.05, distance / 1000)
    next.far = distance * 50
  }
  next.position.copy(target).add(offset)
  next.updateProjectionMatrix()
  next.updateMatrixWorld()
  return next
}
