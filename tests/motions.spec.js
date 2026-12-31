import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OBB } from 'three/addons/math/OBB.js'
import { group, robot, origin, mm, inverseKinematics, forwardKinematics, baseOffset } from '../src/robot.js'
import { palletize, pedestalHeight, headHeight } from '../src/motions.js'
import { loadVegam, createRealtimePlanner, JOINT_LIMITS, PLANNERS } from '../src/planner.js'
import { JOINTS } from '../src/telemetry.js'

let vegamPromise
function getVegam() {
  if (!vegamPromise) vegamPromise = loadVegam()
  return vegamPromise
}

async function load(path) {
  const data = await readFile(new URL('../public/' + path, import.meta.url))
  const bytes = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
  return (await new GLTFLoader().parseAsync(bytes, '')).scene
}

for (const name of Object.keys(PLANNERS)) {
  test(`${PLANNERS[name]}: flange reaches every pose and carried cartons stay against the suction pad`, async () => {
    const world = new T.Scene()
    const arm = robot(world, await load('cobotta/arm.glb'))
    const planner = createRealtimePlanner(await getVegam(), name)
    const position = new T.Vector3(),
      orientation = new T.Quaternion()
    const target = new T.Vector3(),
      rotation = new T.Quaternion()
    const up = new T.Vector3(0, 1, 0)
    let positionError = 0,
      rotationError = 0,
      contactError = 0
    const carried = new Set()
    const props = group(world)
    const animate = palletize(props, group(arm.mount), new T.Vector3(), planner)
    arm.elevate(pedestalHeight)
    const boxes = props.children.filter((obj) => obj.name === 'carton')
    const lastPositions = new Map()
    const lastTool = new T.Vector3()
    let maxStep = 0
    // Sample more than one complete load/unload cycle, including its wrap.
    for (let frame = 0; frame <= 48 * 60; frame++) {
      animate(frame / 60, {
        move(x, y, z, yaw) {
          arm.move(x, y, z, yaw)
          arm.mount.getWorldPosition(position)
          arm.mount.getWorldQuaternion(orientation)
          positionError = Math.max(positionError, position.distanceTo(target.set(x, y, z)))
          rotationError = Math.max(rotationError, orientation.angleTo(rotation.setFromAxisAngle(up, yaw)))
        },
      })
      if (frame) maxStep = Math.max(maxStep, lastTool.distanceTo(position) / mm)
      lastTool.copy(position)
      for (const box of boxes) {
        const last = lastPositions.get(box)
        if (last && last.distanceTo(box.position) > 1e-8 && Math.abs(box.position.y / mm - 640) > 1e-6) {
          carried.add(box)
          const surface = target.set(0, -headHeight, 0).applyQuaternion(orientation).add(position)
          contactError = Math.max(contactError, surface.distanceTo(box.position))
          rotationError = Math.max(rotationError, orientation.angleTo(box.quaternion))
        }
        lastPositions.set(box, box.position.clone())
      }
    }
    expect(maxStep).toBeLessThan(24)
    expect(carried.size).toBe(4)
    expect(positionError).toBeLessThan(1e-6)
    expect(rotationError).toBeLessThan(1e-6)
    expect(contactError).toBeLessThan(1e-6)
  })

  test(`${PLANNERS[name]}: pallet dimensions, reach and carton clearance across the complete cycle`, async () => {
    const world = new T.Scene()
    const model = await load('cobotta/arm.glb')
    const arm = robot(world, model)
    const planner = createRealtimePlanner(await getVegam(), name)
    arm.elevate(pedestalHeight)
    const props = group(world)
    const animate = palletize(props, group(arm.mount), new T.Vector3(), planner)
    const pallet = props.getObjectByName('EPAL 1')
    const size = new T.Box3().setFromObject(pallet).getSize(new T.Vector3()).divideScalar(mm)
    expect(size.toArray().map(Math.round)).toEqual([1200, 144, 800])
    expect(pallet.children.length).toBe(20)
    const boxes = props.children.filter((obj) => obj.name === 'carton')
    const obbs = boxes.map(() => new OBB())
    const previous = boxes.map(() => new T.Vector3())
    let maxReach = 0,
      maxJump = 0,
      maxJointAngle = 0
    const joints = ['J2', 'J3', 'J5'].map((name) => world.getObjectByName(name))
    const tool = new T.Vector3()
    const deck = new T.Box3().setFromObject(pallet)
    const corner = new T.Vector3()
    for (let i = 0; i <= 48 * 60; i++) {
      animate(i / 60, arm)
      world.updateMatrixWorld()
      arm.mount.getWorldPosition(tool)
      maxReach = Math.max(maxReach, Math.hypot(tool.x - origin.x, tool.z - origin.z) / mm)
      for (const joint of joints) maxJointAngle = Math.max(maxJointAngle, Math.abs(joint.rotation.y))
      for (const [j, carton] of boxes.entries()) {
        const obb = obbs[j]
        obb.center.copy(carton.position)
        obb.center.y -= 100 * mm
        obb.rotation.setFromMatrix4(new T.Matrix4().makeRotationFromQuaternion(carton.quaternion))
        // Allow contact at the top and bottom within 0.1 mm.
        obb.halfSize.set(190, 99.95, 140).multiplyScalar(mm)
        for (let k = 0; k < j; k++) {
          if (obb.intersectsOBB(obbs[k])) throw Error('Carton overlap at ' + i / 60 + ' s')
        }
        if (i) maxJump = Math.max(maxJump, carton.position.distanceTo(previous[j]) / mm)
        previous[j].copy(carton.position)
        if (Math.abs(carton.position.y / mm - 344) < 0.001) {
          for (const x of [-190, 190])
            for (const z of [-140, 140]) {
              corner.set(x, 0, z).multiplyScalar(mm).applyQuaternion(carton.quaternion).add(carton.position)
              corner.y = deck.max.y
              if (!deck.containsPoint(corner)) throw Error('Carton overhang at ' + i / 60 + ' s')
            }
        }
      }
    }
    expect(maxReach).toBeLessThanOrEqual(908)
    expect(maxJointAngle).toBeLessThanOrEqual((150 * Math.PI) / 180)
    expect(maxJump).toBeLessThan(24)
  })

  test(`${PLANNERS[name]}: realtime vegam.wasm planner solves on the fly, respects limits, and matches FK/IK`, async () => {
    const planner = createRealtimePlanner(await getVegam(), name)
    const baseY = pedestalHeight + baseOffset
    const initialSolves = planner.getStats().solveCount
    expect(initialSolves).toBeGreaterThan(0)

    const maxV = new Array(JOINTS.length).fill(0)
    const maxA = new Array(JOINTS.length).fill(0)
    const maxJ = new Array(JOINTS.length).fill(0)
    let maxFkErr = 0
    let allFinite = true
    let withinLimits = true

    for (let k = 0; k <= 36 * 20; k++) {
      const t = k * 0.05
      const s = planner.stateAt(t)
      const qBack = inverseKinematics(s.flange.x, s.flange.y, s.flange.z, s.flange.rotation, baseY)
      const flangeAgain = forwardKinematics(qBack, baseY)
      maxFkErr = Math.max(
        maxFkErr,
        Math.hypot(
          flangeAgain.x - s.flange.x,
          flangeAgain.y - s.flange.y,
          flangeAgain.z - s.flange.z,
        ),
      )
      for (let j = 0; j < JOINTS.length; j++) {
        const q = s.q[j]
        const v = s.qd[j]
        const a = s.qdd[j]
        const jk = s.qddd[j]
        if (![q, v, a, jk].every(Number.isFinite)) allFinite = false
        const vr = Math.abs(v) / JOINT_LIMITS.velocity[j]
        const ar = Math.abs(a) / JOINT_LIMITS.acceleration[j]
        const jr = Math.abs(jk) / JOINT_LIMITS.jerk[j]
        if (vr > 1.01 || ar > 1.01 || jr > 1.01) withinLimits = false
        if (vr > maxV[j]) maxV[j] = vr
        if (ar > maxA[j]) maxA[j] = ar
        if (jr > maxJ[j]) maxJ[j] = jr
      }
    }

    expect(allFinite).toBe(true)
    expect(withinLimits).toBe(true)
    expect(maxFkErr).toBeLessThan(1e-12)
    expect(planner.getStats().solveCount).toBeGreaterThan(initialSolves)
    expect(maxV[3]).toBe(0)
    expect(maxA[3]).toBe(0)
    expect(maxJ[3]).toBe(0)
    for (const j of [0, 2, 4]) {
      expect(maxV[j]).toBeGreaterThanOrEqual(0.95)
      expect(maxA[j]).toBeGreaterThanOrEqual(0.95)
      expect(maxJ[j]).toBeGreaterThanOrEqual(0.95)
    }
  })
}

test('switching planners keeps the arm moving smoothly', async () => {
  const planner = createRealtimePlanner(await getVegam())
  const names = Object.keys(PLANNERS)
  const used = new Set()
  let previous = null
  for (let i = 0; i <= 48 * 60; i++) {
    if (i % 150 === 0) planner.setPlanner(names[(i / 150) % names.length])
    const { q } = planner.stateAt(i / 60)
    if (previous) {
      for (let j = 0; j < JOINTS.length; j++) {
        const step = Math.abs(q[j] - previous[j]) * 60
        if (step > 1.01 * JOINT_LIMITS.velocity[j]) throw Error(`J${j + 1} jumps at ${i / 60} s`)
      }
    }
    previous = q
    used.add(planner.getStats().planner)
  }
  expect([...used].sort()).toEqual([...names].sort())
})
