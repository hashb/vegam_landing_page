import { inverseKinematics, baseOffset } from './robot.js'
import { headPose, cyclePeriod, pedestalHeight } from './motions.js'

const SVG_NS = 'http://www.w3.org/2000/svg'
const MINUS = '−'
const VIEW_WIDTH = 200
const VIEW_HEIGHT = 50
const TRACE_WIDTH = 198
const PAD = 3
const SAMPLES = 200
const RATE = 50
const DIFF_STEP = 0.002

export const WINDOW_SECONDS = 5

export const JOINTS = [
  { id: 'J1', name: 'Base' },
  { id: 'J2', name: 'Shoulder' },
  { id: 'J3', name: 'Elbow' },
  { id: 'J4', name: 'Wrist 1 (fixed)' },
  { id: 'J5', name: 'Wrist 2' },
  { id: 'J6', name: 'Wrist 3' },
]

export const CHANNELS = [
  { key: 'pos', label: 'Position', unit: 'rad', decimals: 2, symmetric: false },
  { key: 'vel', label: 'Velocity', unit: 'rad/s', decimals: 2, symmetric: true },
  { key: 'acc', label: 'Accel', unit: 'rad/s²', decimals: 2, symmetric: true },
  { key: 'jerk', label: 'Jerk', unit: 'rad/s³', decimals: 1, symmetric: true },
]

function wrapTime(time) {
  return ((time % cyclePeriod) + cyclePeriod) % cyclePeriod
}

function niceCeil(value) {
  if (value <= 0) return 1
  const exp = Math.floor(Math.log10(value))
  const scale = 10 ** exp
  const norm = value / scale
  const steps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]
  const pick = steps.find((step) => norm <= step) ?? 10
  return pick * scale
}

function computeRange(min, max, symmetric) {
  if (symmetric) {
    const absMax = Math.max(Math.abs(min), Math.abs(max))
    if (absMax < 1e-4) return [-1, 1]
    const bound = niceCeil(absMax * 1.12)
    return [-bound, bound]
  }
  const span = max - min
  if (span < 1e-4) return [-1, 1]
  const pad = 0.12 * span
  const step = span + 2 * pad > 1.2 ? 0.2 : 0.1
  const lo = Math.floor((min - pad) / step) * step
  const hi = Math.ceil((max + pad) / step) * step
  return [Number(lo.toFixed(6)), Number(hi.toFixed(6))]
}

function jointsAt(time) {
  const pose = headPose(time)
  return inverseKinematics(pose.x, pose.y, pose.z, pose.rotation, pedestalHeight + baseOffset)
}

export function buildTrajectoryTable() {
  const count = Math.round(cyclePeriod * RATE)
  const h = DIFF_STEP
  const series = JOINTS.map(() => CHANNELS.map(() => new Float32Array(count)))
  const mins = JOINTS.map(() => CHANNELS.map(() => Infinity))
  const maxs = JOINTS.map(() => CHANNELS.map(() => -Infinity))

  for (let i = 0; i < count; i++) {
    const t = i / RATE
    const qm2 = jointsAt(t - 2 * h)
    const qm1 = jointsAt(t - h)
    const q0 = jointsAt(t)
    const qp1 = jointsAt(t + h)
    const qp2 = jointsAt(t + 2 * h)
    for (let j = 0; j < JOINTS.length; j++) {
      const vals = [
        q0[j],
        (qp1[j] - qm1[j]) / (2 * h),
        (qp1[j] - 2 * q0[j] + qm1[j]) / (h * h),
        (qp2[j] - 2 * qp1[j] + 2 * qm1[j] - qm2[j]) / (2 * h * h * h),
      ]
      for (let c = 0; c < CHANNELS.length; c++) {
        const v = vals[c]
        series[j][c][i] = v
        if (v < mins[j][c]) mins[j][c] = v
        if (v > maxs[j][c]) maxs[j][c] = v
      }
    }
  }

  const ranges = JOINTS.map((_, j) =>
    CHANNELS.map((ch, c) => computeRange(mins[j][c], maxs[j][c], ch.symmetric)),
  )

  function sample(joint, channel, time) {
    const pos = wrapTime(time) * RATE
    const i0 = Math.floor(pos) % count
    const i1 = (i0 + 1) % count
    const frac = pos - Math.floor(pos)
    const buf = series[joint][channel]
    return buf[i0] + (buf[i1] - buf[i0]) * frac
  }

  return { count, rate: RATE, period: cyclePeriod, series, ranges, sample }
}

function formatTick(value) {
  const cleaned = Math.abs(value) < 1e-6 ? 0 : value
  const text = Number(cleaned.toFixed(2)).toString()
  return text.startsWith('-') ? MINUS + text.slice(1) : text
}

function formatValue(value, decimals) {
  const threshold = 0.5 * 10 ** -decimals
  if (Math.abs(value) < threshold) return (0).toFixed(decimals)
  const absText = Math.abs(value).toFixed(decimals)
  return (value < 0 ? MINUS : '+') + absText
}

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag)
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v))
  return node
}

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

export function createTelemetry(root) {
  const table = buildTrajectoryTable()
  let activeJoint = 0
  let lastTime = 0
  let visible = false

  root.replaceChildren()

  const tablist = el('div', 'telemetry-tabs')
  tablist.setAttribute('role', 'tablist')
  tablist.setAttribute('aria-label', 'Robot joints')

  const tabs = JOINTS.map((joint, index) => {
    const button = el('button', '', joint.id)
    button.type = 'button'
    button.id = `joint-tab-${index}`
    button.title = `${joint.id} · ${joint.name}`
    button.setAttribute('role', 'tab')
    button.setAttribute('aria-label', `${joint.id} ${joint.name}`)
    button.setAttribute('aria-controls', 'telemetry-plots')
    button.addEventListener('click', () => setJoint(index))
    tablist.append(button)
    return button
  })

  tablist.addEventListener('keydown', (event) => {
    let next = null
    if (event.key === 'ArrowRight') next = (activeJoint + 1) % JOINTS.length
    else if (event.key === 'ArrowLeft') next = (activeJoint + JOINTS.length - 1) % JOINTS.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = JOINTS.length - 1
    if (next === null) return
    event.preventDefault()
    setJoint(next)
    tabs[next].focus()
  })

  const panel = el('div', 'telemetry-plots')
  panel.id = 'telemetry-plots'
  panel.setAttribute('role', 'tabpanel')
  panel.setAttribute('aria-labelledby', tabs[0].id)

  const rows = CHANNELS.map((ch) => {
    const row = el('div', 'telemetry-row')
    row.dataset.channel = ch.key

    const meta = el('div', 'telemetry-meta')
    const label = el('span', 'telemetry-label', ch.label + ' ')
    label.append(el('small', '', ch.unit))
    const value = el('output', 'telemetry-value', formatValue(0, ch.decimals))
    meta.append(label, value)

    const body = el('div', 'telemetry-body')
    const axis = el('div', 'telemetry-axis')
    const maxTick = el('span', 'telemetry-max')
    const minTick = el('span', 'telemetry-min')
    axis.append(maxTick, minTick)

    const plot = el('div', 'telemetry-plot')
    const svg = svgEl('svg', {
      viewBox: `0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`,
      preserveAspectRatio: 'none',
      'aria-hidden': 'true',
    })
    for (let k = 1; k <= 4; k++) {
      const gx = ((TRACE_WIDTH * k) / 5).toFixed(1)
      svg.append(
        svgEl('line', {
          class: 'telemetry-grid',
          x1: gx,
          x2: gx,
          y1: 0,
          y2: VIEW_HEIGHT,
          'vector-effect': 'non-scaling-stroke',
        }),
      )
    }
    const zeroLine = svgEl('line', {
      class: 'telemetry-zero',
      x1: 0,
      x2: TRACE_WIDTH,
      y1: VIEW_HEIGHT / 2,
      y2: VIEW_HEIGHT / 2,
      'vector-effect': 'non-scaling-stroke',
    })
    const areaPath = svgEl('path', { class: 'telemetry-area' })
    const tracePath = svgEl('path', {
      class: 'telemetry-trace',
      'vector-effect': 'non-scaling-stroke',
    })
    svg.append(zeroLine, areaPath, tracePath)

    const dot = el('span', 'telemetry-dot')
    dot.setAttribute('aria-hidden', 'true')
    plot.append(svg, dot)

    body.append(axis, plot)
    row.append(meta, body)
    panel.append(row)

    return { ch, value, maxTick, minTick, zeroLine, areaPath, tracePath, dot }
  })

  const timeAxis = el('div', 'telemetry-time')
  timeAxis.setAttribute('aria-hidden', 'true')
  timeAxis.append(el('span', '', `${MINUS}5s`), el('span', '', `${MINUS}2.5s`), el('span', '', '0s'))
  panel.append(timeAxis)

  root.append(tablist, panel)

  function mapY(val, yMin, yMax) {
    return PAD + (1 - (val - yMin) / (yMax - yMin)) * (VIEW_HEIGHT - 2 * PAD)
  }

  function update(time) {
    lastTime = time
    if (!visible) return
    for (let c = 0; c < rows.length; c++) {
      const row = rows[c]
      const [yMin, yMax] = table.ranges[activeJoint][c]
      const yZero = Math.min(VIEW_HEIGHT - PAD, Math.max(PAD, mapY(0, yMin, yMax))).toFixed(1)
      let traceD = ''
      let lastVal = 0
      let lastY = VIEW_HEIGHT / 2
      for (let i = 0; i <= SAMPLES; i++) {
        const ti = time - WINDOW_SECONDS + (WINDOW_SECONDS * i) / SAMPLES
        const val = table.sample(activeJoint, c, ti)
        const x = ((i / SAMPLES) * TRACE_WIDTH).toFixed(1)
        const y = mapY(val, yMin, yMax)
        traceD += (i === 0 ? 'M' : 'L') + x + ' ' + y.toFixed(1)
        if (i === SAMPLES) {
          lastVal = val
          lastY = y
        }
      }
      row.tracePath.setAttribute('d', traceD)
      row.areaPath.setAttribute('d', `${traceD}L${TRACE_WIDTH} ${yZero}L0 ${yZero}Z`)
      row.dot.style.top = ((lastY / VIEW_HEIGHT) * 100).toFixed(2) + '%'
      row.value.textContent = formatValue(lastVal, row.ch.decimals)
    }
  }

  function setJoint(index) {
    activeJoint = Math.max(0, Math.min(JOINTS.length - 1, index))
    tabs.forEach((tab, i) => {
      const selected = i === activeJoint
      tab.setAttribute('aria-selected', String(selected))
      tab.tabIndex = selected ? 0 : -1
    })
    panel.setAttribute('aria-labelledby', tabs[activeJoint].id)
    for (let c = 0; c < rows.length; c++) {
      const row = rows[c]
      const [yMin, yMax] = table.ranges[activeJoint][c]
      row.maxTick.textContent = formatTick(yMax)
      row.minTick.textContent = formatTick(yMin)
      if (yMin <= 0 && yMax >= 0) {
        const y0 = mapY(0, yMin, yMax).toFixed(1)
        row.zeroLine.setAttribute('y1', y0)
        row.zeroLine.setAttribute('y2', y0)
        row.zeroLine.style.display = ''
      } else {
        row.zeroLine.style.display = 'none'
      }
    }
    update(lastTime)
  }

  function setVisible(show) {
    visible = Boolean(show)
    root.hidden = !visible
    if (visible) update(lastTime)
  }

  setJoint(0)

  return { update, setJoint, setVisible, table }
}
