import * as T from 'three'
import { box, cylinder, group, black, mm, origin } from './robot.js'
import { paint, footprints } from './ink.js'

// Use a finer screen on small tools and details than on the arm.
const white = paint(0xe6ebf2, 0.28, 0.7)
const steel = paint(0x9daec2, 0.28, 0.7)
const blue = paint(0x257de0, 0.2, 0.72)
const cardboard = paint(0xf0b466, 0.17, 0.72)
const kraft = paint(0xdda060, 0.17, 0.72)
const wood = paint(0xeaca96, 0.13, 0.65)
const wrap = paint(0xffefd4, 0.08)
const label = new T.MeshBasicMaterial({ color: 0xffffff })
const tape = new T.MeshBasicMaterial({ color: 0x323944 })

const smooth = (t) => t * t * t * (10 + t * (6 * t - 15))
const ramp = (t, a, b) => smooth(T.MathUtils.clamp((t - a) / (b - a), 0, 1))
const lerp = T.MathUtils.lerp
const quarterTurn = Math.PI / 2
export const headHeight = 155 * mm
export const pedestalHeight = 440 * mm

// Foam area gripper. The bottom of the perforated pad is the contact plane.
function vacuumHead(tool) {
  cylinder(tool, black, 0.153, 0.105, 0, -0.0525, 0)
  cylinder(tool, steel, 0.164, 0.036, 0, -0.12, 0)
  for (const side of [-1, 1]) {
    const bracket = box(tool, steel, 0.12, 0.24, 0.275, side * 0.132, -0.206, 0, 0.015)
    bracket.rotation.z = side * 0.54
    for (const y of [-0.16, -0.235]) {
      cylinder(tool, black, 0.016, 0.012, side * (0.132 - (y + 0.206) * 0.55), y, 0.138).rotation.x =
        quarterTurn
    }
  }
  box(tool, black, 0.7, 0.105, 0.464, 0, -0.325, 0, 0.025)
  box(tool, white, 0.712, 0.044, 0.476, 0, -0.39, 0, 0.009)
  box(tool, black, 0.69, 0.078, 0.45, 0, -0.49 + 0.039, 0, 0.005)
  for (let i = -4; i <= 4; i++)
    for (let j = -2; j <= 2; j++)
      cylinder(tool, steel, 0.019, 0.005, i * 0.07, -0.49 + 0.002, j * 0.078, undefined, 10)
  const hose = new T.CatmullRomCurve3([
    new T.Vector3(0.135, -0.046, 0.04),
    new T.Vector3(0.3, 0.072, 0.085),
    new T.Vector3(0.426, -0.035, 0.088),
    new T.Vector3(0.352, -0.219, 0.083),
    new T.Vector3(0.29, -0.3, 0.08),
  ])
  tool.add(new T.Mesh(new T.TubeGeometry(hose, 24, 0.022, 8), black))
  cylinder(tool, steel, 0.044, 0.067, 0.29, -0.259, 0.08)
}

// Centres of the pallet and conveyor in mm, relative to the robot base.
// The floor shader reads these to place its contact shadows.
export const palletCenter = { x: -100, z: 600 }
export const conveyorCenter = { x: -640, z: -710 }

// EPAL 1 dimensions in mm. The three cross boards support five deck boards.
function pallet(parent) {
  const frame = group(parent, origin.x + palletCenter.x * mm, 0, origin.z + palletCenter.z * mm)
  frame.name = 'EPAL 1'
  frame.scale.setScalar(mm)
  function board(material, w, h, d, x, y, z) {
    box(frame, material, w, h, d, x, y, z, 2)
  }
  for (const z of [-350, 0, 350]) {
    const width = z === 0 ? 145 : 100
    board(wood, 1200, 22, width, 0, 11, z)
    for (const x of [-527.5, 0, 527.5]) board(kraft, 145, 78, width, x, 61, z)
  }
  for (const x of [-527.5, 0, 527.5]) board(wood, 145, 22, 800, x, 111, 0)
  for (const z of [-327.5, -163.75, 0, 163.75, 327.5])
    board(wood, 1200, 22, Math.abs(z) === 163.75 ? 100 : 145, 0, 133, z)
}

const beltX = conveyorCenter.x,
  beltY = 440,
  pickupZ = -225,
  pitch = 320
function conveyor(parent) {
  const frame = group(parent, origin.x + beltX * mm, 0, origin.z + conveyorCenter.z * mm)
  frame.scale.setScalar(mm)
  for (const x of [-217, 217]) {
    for (const z of [-526, 526]) {
      box(frame, steel, 44, beltY - 55, 44, x, (beltY - 55) / 2, z, 3)
      box(frame, black, 68, 16, 68, x, 8, z, 2)
    }
    box(frame, blue, 32, 85, 1300, x, beltY - 50, 0, 3)
    box(frame, steel, 34, 8, 1300, x, beltY - 11, 0, 2)
  }
  box(frame, black, 400, 52, 1280, 0, beltY - 26, 0, 4)
  for (const z of [-607, 607]) {
    cylinder(frame, steel, 32, 400, 0, beltY - 32, z).rotation.z = quarterTurn
    box(frame, steel, 424, 36, 38, 0, beltY - 118, z * 0.865, 2)
  }
}

function carton(parent, accent) {
  const outer = group(parent)
  outer.name = 'carton'
  // The carton mesh is drawn in local coordinates, then scaled to 380 × 280 × 200 mm.
  outer.scale.set((380 * mm) / 0.82, (200 * mm) / 0.43, (280 * mm) / 0.575)
  const h = 0.43
  const shell = box(outer, accent ? cardboard : kraft, 0.82, h, 0.575, 0, -h / 2, 0, 0.012)
  const edges = new T.EdgesGeometry(new T.BoxGeometry(0.82, h, 0.575))
  shell.add(new T.LineSegments(edges, new T.LineBasicMaterial({ color: 0xa56d38 })))
  // Packing tape and shipping labels on two adjacent faces.
  box(outer, wrap, 0.106, 0.006, 0.573, 0, -0.002, 0, 0.002)
  box(outer, wrap, 0.106, 0.095, 0.006, 0, -0.047, 0.286, 0.002)
  for (const side of [0, -quarterTurn]) {
    const face = group(outer)
    face.rotation.y = side
    const z = side ? 0.411 : 0.289
    box(face, tape, 0.214, 0.135, 0.006, -0.118, -0.221, z, 0.002)
    box(face, label, 0.2, 0.122, 0.006, -0.118, -0.221, z + 0.004, 0.002)
    for (let i = 0; i < 7; i++)
      box(face, tape, i % 3 ? 0.009 : 0.018, 0.074, 0.006, -0.185 + 0.022 * i, -0.22, z + 0.008, 0.001)
  }
  return outer
}

function place(object, pose) {
  object.position.set(pose.x, pose.y, pose.z)
  object.rotation.y = pose.rotation
}

// The head clears both stacks before turning. Its approach and departure
// are vertical, with zero velocity and acceleration at each contact.
function travel(a, b, t, clearance) {
  const across = ramp(t, 0.21, 0.79)
  const lift = ramp(t, 0, 0.41)
  const descend = ramp(t, 0.59, 1)
  return {
    x: lerp(a.x, b.x, across),
    z: lerp(a.z, b.z, across),
    rotation: lerp(a.rotation, b.rotation, across),
    y: lerp(lerp(a.y, clearance, lift), b.y, descend),
  }
}

function pose(x, y, z, rotation = 0) {
  return { x: origin.x + x * mm, y: y * mm, z: origin.z + z * mm, rotation }
}
const pickup = pose(beltX, beltY + 200, pickupZ)
// Only the two inboard columns are served by this 908 mm reach arm.
const slots = Array.from({ length: 4 }, (_, i) =>
  pose(i % 2 ? -250 : -550, 144 + 200 * (1 + Math.floor(i / 2)), 400, quarterTurn),
)
const moves = [
  ...slots.map((to, id) => ({ id, from: pickup, to })),
  ...slots.map((from, id) => ({ id, from, to: pickup })).reverse(),
]
export const cyclePeriod = moves.length * 5.8

function cyclePhase(time) {
  return (((time / 5.8 + 2.29) % moves.length) + moves.length) % moves.length
}

export function headPose(time) {
  const phase = cyclePhase(time)
  const step = Math.floor(phase),
    t = phase - step
  const { from, to } = moves[step]
  const load = travel(from, to, t / 0.57, 830 * mm)
  const next = moves[(step + 1) % moves.length].from
  const head = t < 0.6 ? load : travel(to, next, (t - 0.6) / 0.38, 790 * mm)
  return { x: head.x, y: head.y + headHeight, z: head.z, rotation: head.rotation }
}

export function palletize(parent, tool, shadow) {
  const vacuum = group(tool)
  vacuum.scale.setScalar(headHeight / 0.49)
  vacuumHead(vacuum)
  pallet(parent)
  conveyor(parent)
  // A bolted pedestal raises the arm's mounting plane above the conveyor frame.
  const stand = group(parent, origin.x, 0, origin.z)
  stand.scale.setScalar(mm)
  box(stand, black, 288, 22, 288, 0, 11, 0, 4)
  cylinder(stand, black, 114, 400, 0, 220, 0, 103)
  cylinder(stand, steel, 124, 20, 0, 430, 0)
  const cartons = Array.from({ length: 4 }, (_, i) => carton(parent, i % 2 === 0))
  return (time, arm) => {
    const phase = cyclePhase(time)
    const step = Math.floor(phase),
      t = phase - step
    const { id, from, to } = moves[step]
    const forward = step < 4
    // Feed the next carton only after the current one has lifted clear.
    // On the way back, make space before the gripper reaches the belt.
    const advance = forward ? ramp(t, 0.27, 0.74) : 1 - ramp(t, 0.04, 0.32)
    cartons.forEach((obj, i) => {
      if (i < id) place(obj, slots[i])
      if (i > id) place(obj, pose(beltX, beltY + 200, pickupZ - pitch * (i - id - advance)))
    })
    const load = travel(from, to, t / 0.57, 830 * mm)
    place(cartons[id], load)
    shadow.set(load.x, -load.z, 0.3)
    const next = moves[(step + 1) % moves.length].from
    const head = t < 0.6 ? load : travel(to, next, (t - 0.6) / 0.38, 790 * mm)
    cartons.forEach(({ position, rotation }, i) => {
      footprints[i].set(position.x, position.y - 200 * mm, position.z, rotation.y)
    })
    footprints[4].set(head.x, head.y, head.z, head.rotation)
    arm.move(head.x, head.y + headHeight, head.z, head.rotation)
  }
}
