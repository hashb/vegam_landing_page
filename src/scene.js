import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import * as T from 'three'
import { group, robot, mm, origin, scale } from './robot.js'
import { floor, pixels } from './ink.js'
import { palletize, pedestalHeight, palletCenter, conveyorCenter } from './motions.js'
import { loadVegam, createRealtimePlanner } from './planner.js'

export async function createScene(canvas, plannerName) {
  // Create the renderer first so the model and wasm aren't downloaded without WebGL.
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true })
  const [model, vegam] = await Promise.all([
    new GLTFLoader().loadAsync(import.meta.env.BASE_URL + 'cobotta/arm.glb'),
    loadVegam(),
  ])
  const planner = createRealtimePlanner(vegam, plannerName)
  const world = new T.Scene()
  const ground = floor({ origin, scale, pallet: palletCenter, conveyor: conveyorCenter })
  world.add(ground.mesh)
  const arm = robot(world, model.scene)
  arm.elevate(pedestalHeight)
  const move = palletize(world, group(arm.mount), ground.block, planner)

  // Orbit a fixed point between the conveyor and the pallet. A narrow field
  // of view keeps the proportions readable at both ends of the workcell.
  const focus = new T.Vector3(origin.x - 130 * mm, 390 * mm, origin.z - 10 * mm)
  const distance = 5400 * mm
  const fov = T.MathUtils.radToDeg(2 * Math.atan((1060 * mm) / distance))
  const camera = new T.PerspectiveCamera(fov, 1.29, 1, 65)
  let yaw = -0.465
  let elevation = 0.355
  return {
    planner,
    resize(width, height, offset = 0) {
      if (!width || !height) return
      const ratio = Math.min(2, window.devicePixelRatio, 2400 / width)
      pixels.value = ratio * T.MathUtils.clamp(height / 117, 3.4, 5.5)
      camera.setViewOffset(width, height, -offset, 0, width, height)
      renderer.setSize(Math.round(width * ratio), Math.round(height * ratio), false)
    },
    draw(time, x = 0, y = 0, delta = 0) {
      yaw = T.MathUtils.damp(yaw, -0.465 + x * 0.081, 7, delta)
      elevation = T.MathUtils.damp(elevation, 0.355 - y * 0.048, 7, delta)
      camera.position.setFromSphericalCoords(distance, Math.PI / 2 - elevation, yaw).add(focus)
      camera.lookAt(focus)
      move(time, arm)
      renderer.render(world, camera)
    },
  }
}
