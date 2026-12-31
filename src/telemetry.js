import { JOINT_LIMITS, PLANNERS } from './planner.js'

const SVG_NS = 'http://www.w3.org/2000/svg'
const MINUS = '−'
const VIEW_WIDTH = 200
const VIEW_HEIGHT = 50
const TRACE_WIDTH = 198
const PAD = 3
const SAMPLES = 200
const LIMIT_HEADROOM = 1.18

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
  { key: 'pos', label: 'Position', unit: 'rad', decimals: 2, limitKey: null },
  { key: 'vel', label: 'Velocity', unit: 'rad/s', decimals: 2, limitKey: 'velocity' },
  { key: 'acc', label: 'Accel', unit: 'rad/s²', decimals: 2, limitKey: 'acceleration' },
  { key: 'jerk', label: 'Jerk', unit: 'rad/s³', decimals: 1, limitKey: 'jerk' },
]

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

function channelRange(planner, joint, ch) {
  if (ch.limitKey) {
    const limit = JOINT_LIMITS[ch.limitKey][joint]
    return [-limit * LIMIT_HEADROOM, limit * LIMIT_HEADROOM, limit]
  }
  const [yMin, yMax] = planner.positionRanges[joint]
  return [yMin, yMax, null]
}

export function createTelemetry(root, planner) {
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
    const axis = el('div', ch.limitKey ? 'telemetry-axis has-limit' : 'telemetry-axis')
    const maxTick = el('span', 'telemetry-max')
    const minTick = el('span', 'telemetry-min')
    axis.append(maxTick, minTick)

    const plot = el('div', 'telemetry-plot')
    const svg = svgEl('svg', {
      viewBox: `0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`,
      preserveAspectRatio: 'none',
      'aria-hidden': 'true',
    })

    let overTop = null
    let overBottom = null
    let limitTop = null
    let limitBottom = null
    if (ch.limitKey) {
      overTop = svgEl('rect', { class: 'telemetry-over', x: 0, y: 0, width: VIEW_WIDTH, height: 0 })
      overBottom = svgEl('rect', {
        class: 'telemetry-over',
        x: 0,
        y: VIEW_HEIGHT,
        width: VIEW_WIDTH,
        height: 0,
      })
      svg.append(overTop, overBottom)
    }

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
    svg.append(zeroLine)

    if (ch.limitKey) {
      limitTop = svgEl('line', {
        class: 'telemetry-limit',
        x1: 0,
        x2: TRACE_WIDTH,
        y1: PAD,
        y2: PAD,
        'vector-effect': 'non-scaling-stroke',
      })
      limitBottom = svgEl('line', {
        class: 'telemetry-limit',
        x1: 0,
        x2: TRACE_WIDTH,
        y1: VIEW_HEIGHT - PAD,
        y2: VIEW_HEIGHT - PAD,
        'vector-effect': 'non-scaling-stroke',
      })
      svg.append(limitTop, limitBottom)
    }

    const areaPath = svgEl('path', { class: 'telemetry-area' })
    const tracePath = svgEl('path', {
      class: 'telemetry-trace',
      'vector-effect': 'non-scaling-stroke',
    })
    svg.append(areaPath, tracePath)

    const dot = el('span', 'telemetry-dot')
    dot.setAttribute('aria-hidden', 'true')
    plot.append(svg, dot)

    body.append(axis, plot)
    row.append(meta, body)
    panel.append(row)

    return {
      ch,
      value,
      maxTick,
      minTick,
      zeroLine,
      overTop,
      overBottom,
      limitTop,
      limitBottom,
      areaPath,
      tracePath,
      dot,
    }
  })

  const timeAxis = el('div', 'telemetry-time')
  timeAxis.setAttribute('aria-hidden', 'true')
  timeAxis.append(el('span', '', `${MINUS}5s`), el('span', '', `${MINUS}2.5s`), el('span', '', '0s'))
  panel.append(timeAxis)

  const status = el('div', 'telemetry-status')
  const engine = el('span', 'telemetry-engine')
  status.append(engine)
  const solveOut = el('output', 'telemetry-solve', '')
  solveOut.id = 'telemetry-solve'
  status.append(solveOut)

  root.append(tablist, panel, status)

  function mapY(val, yMin, yMax) {
    return PAD + (1 - (val - yMin) / (yMax - yMin)) * (VIEW_HEIGHT - 2 * PAD)
  }

  function update(time) {
    lastTime = time
    if (!visible) return
    for (let c = 0; c < rows.length; c++) {
      const row = rows[c]
      const [yMin, yMax] = channelRange(planner, activeJoint, row.ch)
      const yZero = Math.min(VIEW_HEIGHT - PAD, Math.max(PAD, mapY(0, yMin, yMax))).toFixed(1)
      let traceD = ''
      let lastVal = 0
      let lastY = VIEW_HEIGHT / 2
      for (let i = 0; i <= SAMPLES; i++) {
        const ti = time - WINDOW_SECONDS + (WINDOW_SECONDS * i) / SAMPLES
        const val = planner.sampleChannel(activeJoint, c, ti)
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
    const stats = planner.getStats()
    const engineText = `vegam ${PLANNERS[stats.planner]} · live`
    if (engine.textContent !== engineText) engine.textContent = engineText
    solveOut.textContent = `${stats.lastSolveMs.toFixed(1)} ms`
    solveOut.title = `Last live WASM solve · ${stats.solveCount} solves · ${Math.round(stats.lastLimitRatio * 100)}% limit`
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
      const [yMin, yMax, limit] = channelRange(planner, activeJoint, row.ch)
      if (limit !== null) {
        row.maxTick.textContent = formatTick(limit)
        row.minTick.textContent = formatTick(-limit)
        const yUpper = mapY(limit, yMin, yMax)
        const yLower = mapY(-limit, yMin, yMax)
        const yUpperS = yUpper.toFixed(1)
        const yLowerS = yLower.toFixed(1)
        row.overTop.setAttribute('height', Math.max(0, yUpper).toFixed(1))
        row.overBottom.setAttribute('y', yLowerS)
        row.overBottom.setAttribute('height', Math.max(0, VIEW_HEIGHT - yLower).toFixed(1))
        row.limitTop.setAttribute('y1', yUpperS)
        row.limitTop.setAttribute('y2', yUpperS)
        row.limitBottom.setAttribute('y1', yLowerS)
        row.limitBottom.setAttribute('y2', yLowerS)
      } else {
        row.maxTick.textContent = formatTick(yMax)
        row.minTick.textContent = formatTick(yMin)
      }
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

  return { update, setJoint, setVisible }
}
