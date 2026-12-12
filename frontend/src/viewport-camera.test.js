import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, OrthographicCamera, Vector3 } from 'three'
import { projectionCamera, zoomForDistance, distanceForZoom } from './viewport-camera.js'

const classes = { PerspectiveCamera, OrthographicCamera }
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`)

test('projection scale conversion round trips', () => {
  for (const distance of [1, 10, 100, 1000, 10000]) close(distanceForZoom(zoomForDistance(distance)), distance)
})

test('switching projections preserves target-plane scale and orientation', () => {
  const target = new Vector3(3, 5, 7)
  const p = new PerspectiveCamera(35, 1.7, 0.1, 20000)
  p.position.set(120, -150, 110)
  p.up.set(0, 0, 1)
  p.lookAt(target)
  p.updateMatrixWorld()
  const point = target.clone().add(new Vector3(1, 0, 0).applyQuaternion(p.quaternion))
  const ortho = projectionCamera(classes, p, target, p.aspect, true)
  assert.ok(ortho.isOrthographicCamera)
  close(point.clone().project(p).x, point.clone().project(ortho).x)
  close(p.quaternion.angleTo(ortho.quaternion), 0)
  const restored = projectionCamera(classes, ortho, target, p.aspect, false)
  assert.ok(restored.isPerspectiveCamera)
  close(restored.position.distanceTo(p.position), 0)
  close(point.clone().project(restored).x, point.clone().project(p).x)
  ortho.zoom *= 2
  ortho.updateProjectionMatrix()
  const zoomed = projectionCamera(classes, ortho, target, p.aspect, false)
  close(point.clone().project(zoomed).x, point.clone().project(ortho).x)
})
