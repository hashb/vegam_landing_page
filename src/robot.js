import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { paint } from './ink.js'

const white = paint(0xe6ebf2, 0.51)
const steel = paint(0x9cacbf, 0.35)
const joint = paint(0x88b5e5, 0.36)
export const black = paint(0x46566c, 0.14, 0.68)
const geometry = new Map()
function shared(key, make) {
  if (!geometry.has(key)) geometry.set(key, make())
  return geometry.get(key)
}

function place(parent, obj, x, y, z) {
  obj.position.set(x, y, z)
  parent.add(obj)
  return obj
}

export function group(parent, x = 0, y = 0, z = 0) {
  return place(parent, new T.Group(), x, y, z)
}
export function box(parent, mat, w, h, d, x, y, z, r = 0.012) {
  const shape = shared([w, h, d, r].join(), () => new RoundedBoxGeometry(w, h, d, 2, r))
  return place(parent, new T.Mesh(shape, mat), x, y, z)
}
export function cylinder(parent, mat, radius, h, x, y, z, top = radius, sides = 48) {
  const shape = shared(
    'c' + [top, radius, h, sides].join(),
    () => new T.CylinderGeometry(top, radius, h, sides),
  )
  return place(parent, new T.Mesh(shape, mat), x, y, z)
}

// COBOTTA PRO 900, in metres. Link frames and axes from cobotta_pro_900.urdf.
// The Z-up model sits inside a Y-up illustration, with the tool facing down.
export const scale = 4.74
export const mm = scale / 1000
export const origin = { x: 1.26, z: -0.18 }
const origins = [
  [0, 0, 0],
  [0, 0, 0.21],
  [0, 0, 0.51],
  [0, -0.03, -0.72],
  [0, 0.03, 1.11],
  [0, 0.12, 0.16],
]

export const baseOffset = 0.065

export function inverseKinematics(x, y, z, rotation = 0, baseY = baseOffset) {
  // Target the flange centre. Each motion accounts for its own tool length.
  const dx = (origin.x - x) / scale,
    dz = (z - origin.z) / scale
  const lateral = origins[5][1]
  const reach = Math.sqrt(dx * dx + dz * dz - lateral * lateral)
  const height = (y - baseY) / scale + origins[5][2] - origins[1][2]
  const upper = origins[2][2],
    lower = origins[3][2] + origins[4][2]
  // With J4 fixed, J2 and J3 form a planar two-link mechanism.
  const yaw = Math.atan2(dz, dx) - Math.atan2(lateral, reach)
  const bend = Math.acos((reach ** 2 + height ** 2 - upper ** 2 - lower ** 2) / (2 * upper * lower))
  const angle =
    Math.atan2(reach, height) - Math.atan2(lower * Math.sin(bend), upper + lower * Math.cos(bend))
  return [yaw, angle, bend, 0, Math.PI - angle - bend, yaw - rotation]
}

export function forwardKinematics(q, baseY = baseOffset) {
  const [yaw, angle, bend, , , q6] = q
  const upper = origins[2][2],
    lower = origins[3][2] + origins[4][2],
    lateral = origins[5][1]
  const reach = upper * Math.sin(angle) + lower * Math.sin(angle + bend)
  const height = upper * Math.cos(angle) + lower * Math.cos(angle + bend)
  const dx = reach * Math.cos(yaw) - lateral * Math.sin(yaw)
  const dz = reach * Math.sin(yaw) + lateral * Math.cos(yaw)
  return {
    x: origin.x - dx * scale,
    y: baseY + (height - origins[5][2] + origins[1][2]) * scale,
    z: origin.z + dz * scale,
    rotation: yaw - q6,
  }
}

export function robot(scene, model) {
  const base = group(scene, origin.x, 0, origin.z)
  base.rotation.set(-Math.PI / 2, Math.PI, 0, 'YXZ')
  base.scale.setScalar(scale)
  const links = [model.getObjectByName('base_link')]
  base.add(links[0])
  for (const [i, offset] of origins.entries()) {
    const link = model.getObjectByName('J' + (i + 1))
    link.position.set(...offset)
    links[i].add(link)
    links.push(link)
  }
  const [foot, turret, shoulder, elbow, roll, wrist, flange] = links
  base.traverse((obj) => {
    if (obj.isMesh) obj.material = white
  })
  foot.children[0].material = steel
  turret.material = joint
  roll.children[0].material = black
  wrist.children[0].material = black
  flange.children[0].material = joint
  flange.children[1].material = black

  // Highlight the bearings at the base, forearm and flange.
  function seam(link, radius, z, y = 0) {
    cylinder(link, black, radius, 0.004, 0, y, z).rotation.x = Math.PI / 2
  }
  seam(foot, 0.073, 0.1)
  seam(elbow, 0.054, 0.306, -0.03)
  seam(flange, 0.048, -0.085)
  const plate = group(scene, base.position.x, 0, base.position.z)
  cylinder(plate, black, 0.51, 0.042, 0, 0.021, 0)
  cylinder(plate, steel, 0.51, 0.024, 0, 0.054, 0, 0.5)
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5
    cylinder(plate, black, 0.025, 0.024, 0.45 * Math.cos(a), 0.076, 0.45 * Math.sin(a), undefined, 6)
  }
  base.position.y = baseOffset
  const mount = group(flange)
  mount.rotation.x = -Math.PI / 2
  mount.scale.setScalar(1 / scale)

  return {
    mount,
    elevate(height) {
      plate.position.y = height
      base.position.y = height + baseOffset
    },
    move(x, y, z, rotation = 0) {
      const q = inverseKinematics(x, y, z, rotation, base.position.y)
      turret.rotation.z = q[0]
      shoulder.rotation.y = q[1]
      elbow.rotation.y = q[2]
      wrist.rotation.y = q[4]
      flange.rotation.z = q[5]
    },
  }
}
