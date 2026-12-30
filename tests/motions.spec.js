import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OBB } from 'three/addons/math/OBB.js'
import { group, robot, origin, mm, inverseKinematics, baseOffset } from '../src/robot.js'
import { palletize, pedestalHeight, headHeight, headPose, cyclePeriod } from '../src/motions.js'
import { buildTrajectoryTable, JOINTS, CHANNELS } from '../src/telemetry.js'

async function load(path) {
  const data = await readFile(new URL('../public/' + path, import.meta.url))
  const bytes = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
  return (await new GLTFLoader().parseAsync(bytes, '')).scene
}

test('flange reaches every pose and carried cartons stay against the suction pad', async () => {
  const world = new T.Scene()
  const arm = robot(world, await load('cobotta/arm.glb'))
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
  const animate = palletize(props, group(arm.mount), new T.Vector3())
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

test('pallet dimensions, reach and carton clearance across the complete cycle', async () => {
  const world = new T.Scene()
  const model = await load('cobotta/arm.glb')
  const arm = robot(world, model)
  arm.elevate(pedestalHeight)
  const props = group(world)
  const animate = palletize(props, group(arm.mount), new T.Vector3())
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

test('trajectory telemetry table is periodic, finite, bounded, and matches kinematics', () => {
  const start = headPose(0)
  const end = headPose(cyclePeriod)
  expect(Math.abs(start.x - end.x)).toBeLessThan(1e-9)
  expect(Math.abs(start.y - end.y)).toBeLessThan(1e-9)
  expect(Math.abs(start.z - end.z)).toBeLessThan(1e-9)
  expect(Math.abs(start.rotation - end.rotation)).toBeLessThan(1e-9)

  const table = buildTrajectoryTable()
  expect(table.count).toBe(Math.round(cyclePeriod * table.rate))
  const movingJoints = [0, 1, 2, 4, 5]

  for (let j = 0; j < JOINTS.length; j++) {
    for (let c = 0; c < CHANNELS.length; c++) {
      const buf = table.series[j][c]
      let min = Infinity
      let max = -Infinity
      let allFinite = true
      for (let i = 0; i < buf.length; i++) {
        const v = buf[i]
        if (!Number.isFinite(v)) allFinite = false
        if (v < min) min = v
        if (v > max) max = v
      }
      expect(allFinite).toBe(true)
      if (j === 3) {
        expect(min).toBe(0)
        expect(max).toBe(0)
      } else {
        expect(movingJoints).toContain(j)
        expect(max - min).toBeGreaterThan(0)
        if (CHANNELS[c].key === 'jerk') {
          expect(Math.max(Math.abs(min), Math.abs(max))).toBeLessThan(200)
        }
      }
    }
  }

  for (const t of [-4.25, -1.73, 0, 12.34, 46.1]) {
    const pose = headPose(t)
    const q = inverseKinematics(pose.x, pose.y, pose.z, pose.rotation, pedestalHeight + baseOffset)
    for (let j = 0; j < JOINTS.length; j++) {
      expect(Math.abs(table.sample(j, 0, t) - q[j])).toBeLessThan(1e-3)
    }
  }
})
