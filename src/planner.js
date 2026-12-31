import { inverseKinematics, forwardKinematics, baseOffset, mm } from './robot.js'
import { headHeight, pedestalHeight, moves, slots, pickup } from './motions.js'

const DOF = 6
const SAMPLE_DT = 0.005
const DWELL = 0.16
const BLEND_TOL = 0.04
// How far zuegig may leave the straight lines between the waypoints (rad). It has to
// reach every corner, so it needs more room than the blends to keep up its speed.
const ZUEGIG_DEVIATION = 0.12
// Waypoints above each carton position. The lower one for zuegig keeps the lift
// straight next to the other cartons.
const LIFT = [220 * mm]
const ZUEGIG_LIFT = [110 * mm, 220 * mm]
const CARRY_CLEARANCE = 860 * mm
const RETURN_CLEARANCE = 800 * mm
const ZERO6 = new Float64Array(DOF)
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

export const PLANNERS = { toppra3: 'TOPPRA3', zuegig: 'zuegig' }

export const JOINT_LIMITS = {
  // COBOTTA PRO 900 URDF mechanical position limits (rad)
  position: [4.712, 2.618, 2.618, 4.712, 2.618, 6.283],
  // Joint limits enforced live by both planners
  velocity: [1.8, 1.5, 1.8, 2.5, 2.0, 2.2],
  acceleration: [7.0, 6.0, 7.5, 10.0, 8.0, 9.0],
  jerk: [55, 50, 65, 90, 70, 80],
}

export async function loadVegam() {
  if (typeof window !== 'undefined') {
    const base = new URL(import.meta.env.BASE_URL, window.location.href)
    const url = new URL('vegam/vegam.js', base).href
    const { default: createVegam } = await import(/* @vite-ignore */ url)
    return createVegam()
  }
  const url = new URL('../public/vegam/vegam.js', import.meta.url).href
  const { default: createVegam } = await import(/* @vite-ignore */ url)
  return createVegam()
}

function poseDistance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) + Math.abs(a.rotation - b.rotation)
}

function ikPose(p, baseY) {
  return inverseKinematics(p.x, p.y + headHeight, p.z, p.rotation, baseY)
}

function moveWaypoints(from, to, clearance, baseY, lift = LIFT) {
  const above = (p) => lift.filter((h) => p.y + h < clearance - 1e-3).map((h) => ({ ...p, y: p.y + h }))
  const mid = {
    x: (from.x + to.x) / 2,
    y: clearance,
    z: (from.z + to.z) / 2,
    rotation: (from.rotation + to.rotation) / 2,
  }
  const pts = [
    from,
    ...above(from),
    { ...from, y: clearance },
    mid,
    { ...to, y: clearance },
    ...above(to).reverse(),
    to,
  ]
  return pts.map((p) => ikPose(p, baseY))
}

function computePositionRanges(baseY) {
  const mins = new Array(DOF).fill(Infinity)
  const maxs = new Array(DOF).fill(-Infinity)
  const record = (q) => {
    for (let j = 0; j < DOF; j++) {
      if (q[j] < mins[j]) mins[j] = q[j]
      if (q[j] > maxs[j]) maxs[j] = q[j]
    }
  }
  record(ikPose(pickup, baseY))
  for (const s of slots) record(ikPose(s, baseY))
  for (let i = 0; i < moves.length; i++) {
    const { from, to } = moves[i]
    const next = moves[(i + 1) % moves.length].from
    for (const q of moveWaypoints(from, to, CARRY_CLEARANCE, baseY)) record(q)
    if (poseDistance(to, next) > 1e-6) {
      for (const q of moveWaypoints(to, next, RETURN_CLEARANCE, baseY)) record(q)
    }
  }
  return mins.map((min, j) => {
    const max = maxs[j]
    const span = max - min
    if (span < 1e-4) return [-1, 1]
    const pad = 0.12 * span
    const step = span + 2 * pad > 1.2 ? 0.2 : 0.1
    return [
      Number((Math.floor((min - pad) / step) * step).toFixed(6)),
      Number((Math.ceil((max + pad) / step) * step).toFixed(6)),
    ]
  })
}

// planWaypoints() does not report this, so measure it on the samples.
function peakLimitRatio(smp) {
  let peak = 0
  for (const [values, limits] of [
    [smp.qd, JOINT_LIMITS.velocity],
    [smp.qdd, JOINT_LIMITS.acceleration],
    [smp.qddd, JOINT_LIMITS.jerk],
  ]) {
    for (let i = 0; i < values.length; i++) peak = Math.max(peak, Math.abs(values[i]) / limits[i % DOF])
  }
  return peak
}

function planSegment(vegam, planner, from, to, clearance, baseY) {
  const lift = planner === 'zuegig' ? ZUEGIG_LIFT : LIFT
  const wps = moveWaypoints(from, to, clearance, baseY, lift).flat()
  // TOPPRA3 times a path with rounded corners. zuegig passes through every waypoint
  // and chooses the motion between them.
  const path = planner === 'toppra3' ? vegam.Path.blendedWaypoints(wps, DOF, BLEND_TOL) : null
  const constraints = new vegam.Constraints()
  let result = null
  try {
    constraints.jointVelocity(JOINT_LIMITS.velocity)
    constraints.jointAcceleration(JOINT_LIMITS.acceleration)
    constraints.jointJerk(JOINT_LIMITS.jerk)
    result = path
      ? vegam.plan(path, constraints, { algorithm: 'toppra3', enforcement: true })
      : vegam.planWaypoints(wps, DOF, constraints, { maxPathDeviation: ZUEGIG_DEVIATION })
    if (!result.ok) {
      throw new Error(`vegam plan failed: ${result.status} ${result.message}`)
    }
    const smp = result.trajectory.sample(SAMPLE_DT)
    return {
      duration: result.duration,
      computeMs: result.computeTime * 1000,
      maxLimitRatio: result.maxLimitRatio ?? peakLimitRatio(smp),
      smp,
    }
  } finally {
    result?.trajectory?.delete()
    constraints.delete()
    path?.delete()
  }
}

function findBracket(ts, localT) {
  const n = ts.length
  if (n <= 1 || localT <= ts[0]) return [0, 0, 0]
  if (localT >= ts[n - 1]) return [n - 1, n - 1, 0]
  let lo = 0
  let hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (ts[mid] <= localT) lo = mid
    else hi = mid
  }
  const span = ts[hi] - ts[lo]
  return [lo, hi, span > 0 ? (localT - ts[lo]) / span : 0]
}

function lerpChannel(arr, i0, i1, frac, j) {
  const v0 = arr[i0 * DOF + j]
  return v0 + (arr[i1 * DOF + j] - v0) * frac
}

function evalSegment(seg, time) {
  if (seg.qStatic) {
    return { q: seg.qStatic, qd: ZERO6, qdd: ZERO6, qddd: ZERO6 }
  }
  const { smp } = seg
  const localT = clamp(time - seg.start, 0, seg.duration)
  const [i0, i1, frac] = findBracket(smp.t, localT)
  const q = new Float64Array(DOF)
  const qd = new Float64Array(DOF)
  const qdd = new Float64Array(DOF)
  const qddd = new Float64Array(DOF)
  for (let j = 0; j < DOF; j++) {
    q[j] = lerpChannel(smp.q, i0, i1, frac, j)
    qd[j] = lerpChannel(smp.qd, i0, i1, frac, j)
    qdd[j] = lerpChannel(smp.qdd, i0, i1, frac, j)
    qddd[j] = lerpChannel(smp.qddd, i0, i1, frac, j)
  }
  return { q, qd, qdd, qddd }
}

export function createRealtimePlanner(vegam, planner = 'toppra3') {
  const baseY = pedestalHeight + baseOffset
  const positionRanges = computePositionRanges(baseY)
  const segments = []
  let nextStep = 0
  let nextPhase = 0 // 0: carry, 1: placeDwell, 2: return, 3: pickDwell
  let cursor = 0
  let lastSolveMs = 0
  let solveCount = 0
  let lastLimitRatio = 0
  let lastPlanner = planner

  function appendNextSegment() {
    const step = nextStep
    const { id, from, to } = moves[step]
    const forward = step < 4
    const next = moves[(step + 1) % moves.length].from
    const hasReturn = poseDistance(to, next) > 1e-6

    let seg
    if (nextPhase === 0) {
      const planned = planSegment(vegam, planner, from, to, CARRY_CLEARANCE, baseY)
      lastPlanner = planner
      lastSolveMs = planned.computeMs
      solveCount++
      lastLimitRatio = planned.maxLimitRatio
      seg = {
        start: cursor,
        end: cursor + planned.duration,
        duration: planned.duration,
        step,
        kind: 'carry',
        id,
        forward,
        from,
        to,
        smp: planned.smp,
      }
      nextPhase = 1
    } else if (nextPhase === 1) {
      seg = {
        start: cursor,
        end: cursor + DWELL,
        duration: DWELL,
        step,
        kind: 'placeDwell',
        id,
        forward,
        from,
        to,
        qStatic: Float64Array.from(ikPose(to, baseY)),
      }
      if (hasReturn) {
        nextPhase = 2
      } else {
        nextPhase = 0
        nextStep = (nextStep + 1) % moves.length
      }
    } else if (nextPhase === 2) {
      const planned = planSegment(vegam, planner, to, next, RETURN_CLEARANCE, baseY)
      lastPlanner = planner
      lastSolveMs = planned.computeMs
      solveCount++
      lastLimitRatio = planned.maxLimitRatio
      seg = {
        start: cursor,
        end: cursor + planned.duration,
        duration: planned.duration,
        step,
        kind: 'return',
        id,
        forward,
        from,
        to,
        smp: planned.smp,
      }
      nextPhase = 3
    } else {
      seg = {
        start: cursor,
        end: cursor + DWELL,
        duration: DWELL,
        step,
        kind: 'pickDwell',
        id,
        forward,
        from,
        to,
        qStatic: Float64Array.from(ikPose(next, baseY)),
      }
      nextPhase = 0
      nextStep = (nextStep + 1) % moves.length
    }

    cursor = seg.end
    segments.push(seg)
    return seg
  }

  function pruneBefore(cutoff) {
    while (segments.length > 1 && segments[0].end < cutoff) {
      segments.shift()
    }
  }

  // Pre-roll through step 2 carry so t=0 opens mid-cycle with >5s of real history.
  let step2Carry = null
  while (!step2Carry) {
    const seg = appendNextSegment()
    if (seg.step === 2 && seg.kind === 'carry') step2Carry = seg
  }
  const timeOrigin = step2Carry.start + 0.35 * step2Carry.duration
  for (const seg of segments) {
    seg.start -= timeOrigin
    seg.end -= timeOrigin
  }
  cursor -= timeOrigin
  pruneBefore(-6.0)

  function advanceTo(time) {
    while (segments[segments.length - 1].end <= time) {
      appendNextSegment()
    }
    pruneBefore(time - 6.5)
  }

  function findSegment(time) {
    for (let i = segments.length - 1; i >= 0; i--) {
      const seg = segments[i]
      if (time >= seg.start && time <= seg.end) return seg
    }
    return time < segments[0].start ? segments[0] : segments[segments.length - 1]
  }

  function stateAt(time) {
    advanceTo(time)
    const seg = findSegment(time)
    const { q, qd, qdd, qddd } = evalSegment(seg, time)
    const flange = forwardKinematics(q, baseY)
    return {
      q,
      qd,
      qdd,
      qddd,
      flange,
      head: { ...flange, y: flange.y - headHeight },
      step: seg.step,
      kind: seg.kind,
      id: seg.id,
      forward: seg.forward,
      from: seg.from,
      to: seg.to,
      frac: seg.duration > 0 ? clamp((time - seg.start) / seg.duration, 0, 1) : 1,
    }
  }

  function sampleChannel(joint, channel, time) {
    const seg = findSegment(time)
    if (seg.qStatic) return channel === 0 ? seg.qStatic[joint] : 0
    const { smp } = seg
    const localT = clamp(time - seg.start, 0, seg.duration)
    const [i0, i1, frac] = findBracket(smp.t, localT)
    const arr = channel === 0 ? smp.q : channel === 1 ? smp.qd : channel === 2 ? smp.qdd : smp.qddd
    return lerpChannel(arr, i0, i1, frac, joint)
  }

  function getStats() {
    return { lastSolveMs, solveCount, lastLimitRatio, planner: lastPlanner }
  }

  // Takes effect with the next move. The arm finishes the current one as planned.
  function setPlanner(name) {
    planner = name
  }

  return { setPlanner, stateAt, sampleChannel, advanceTo, positionRanges, getStats }
}
