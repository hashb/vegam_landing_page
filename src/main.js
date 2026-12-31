import './benchmark.js'

const $ = (selector) => document.querySelector(selector)
const samples = [
  ['Python', 'uv pip install pyvegam', 'PyPI', 'https://pypi.org/project/pyvegam/'],
  ['Rust', 'cargo add vegam', 'crates.io', 'https://crates.io/crates/vegam'],
]
for (const [name, code, registry, url] of samples) {
  const button = document.createElement('button')
  button.textContent = name
  button.onclick = () => {
    for (const other of $('#languages').children) other.setAttribute('aria-pressed', other === button)
    $('code').textContent = code
    $('#guide').href = url
    $('#guide span').textContent = 'View on ' + registry
  }
  $('#languages').append(button)
}
$('#languages button').click()
const copy = $('#copy')
const copyStatus = $('#copy-status')
const icon = copy.innerHTML
let reset
copy.onclick = async () => {
  let status
  try {
    await navigator.clipboard.writeText($('code').textContent)
    status = 'Copied'
  } catch {
    window.getSelection().selectAllChildren($('code'))
    status = 'Selected'
  }
  copy.textContent = status
  // Screen readers keep the button's label, so announce the result separately.
  copyStatus.textContent = status === 'Copied' ? 'Copied to clipboard' : 'Code selected'
  clearTimeout(reset)
  reset = setTimeout(() => {
    copy.innerHTML = icon
    copyStatus.textContent = ''
  }, 1600)
}

const canvas = $('canvas')
const poster = $('#poster')
const toggle = $('#toggle')
const telemetryEl = $('#telemetry')
const motion = matchMedia('(prefers-reduced-motion: reduce)')
let playing = !motion.matches

// ?planner=zuegig opens the page with zuegig, like the demos.
const planners = $('#planners')
let planner = new URLSearchParams(location.search).get('planner') === 'zuegig' ? 'zuegig' : 'toppra3'
function choosePlanner(name) {
  planner = name
  for (const button of planners.children) button.setAttribute('aria-pressed', button.value === name)
  scene?.planner.setPlanner(name)
}
// Track mouse movement across the viewport so there's no jump at the canvas edge.
let pointerX = 0
let pointerY = 0
function centerView() {
  pointerX = pointerY = 0
}
window.addEventListener('pointermove', (event) => {
  if (event.pointerType !== 'mouse' || motion.matches) return
  pointerX = (2 * event.clientX) / window.innerWidth - 1
  pointerY = (2 * event.clientY) / window.innerHeight - 1
})
document.documentElement.addEventListener('pointerleave', centerView)
window.addEventListener('blur', centerView)

let scene,
  telemetry,
  frame,
  last,
  elapsed = 0,
  visible = true
function tick(now) {
  const delta = Math.max(0, Math.min((now - last) / 1000, 0.1))
  elapsed += delta
  last = now
  scene.draw(elapsed, pointerX, pointerY, delta)
  telemetry?.update(elapsed)
  frame = requestAnimationFrame(tick)
}
function updatePlayback() {
  cancelAnimationFrame(frame)
  toggle.setAttribute('aria-label', playing ? 'Pause animation' : 'Play animation')
  $('#toggle use').setAttribute('href', playing ? '#pause' : '#play')
  if (scene && visible && playing && !document.hidden) {
    last = performance.now()
    frame = requestAnimationFrame(tick)
  }
}
toggle.onclick = () => {
  playing = !playing
  updatePlayback()
}
motion.onchange = () => {
  centerView()
  playing = !motion.matches
  updatePlayback()
}
document.addEventListener('visibilitychange', updatePlayback)
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting
  updatePlayback()
}).observe($('.stage'))
updatePlayback()
for (const button of planners.children) {
  button.onclick = () => {
    choosePlanner(button.value)
    const url = new URL(location.href)
    if (planner === 'zuegig') url.searchParams.set('planner', planner)
    else url.searchParams.delete('planner')
    history.replaceState(history.state, '', url)
  }
}
choosePlanner(planner)
async function init() {
  const { createScene } = await import('./scene.js')
  scene = await createScene(canvas, planner)
  // It may have changed while the model loaded.
  scene.planner.setPlanner(planner)
  const { createTelemetry } = await import('./telemetry.js')
  telemetry = createTelemetry(telemetryEl, scene.planner)
  new ResizeObserver(([{ contentRect }]) => {
    const { width, height } = contentRect
    const offset = poster.offsetLeft - width / 2
    scene.resize(width, height, offset)
    scene.draw(elapsed)
    poster.style.visibility = 'hidden'
    canvas.hidden = false
    toggle.hidden = false
    planners.hidden = false
    const topGap = Math.min(24, Math.max(14, 0.03 * height))
    const armRight = poster.offsetLeft + 0.175 * height
    const rightMargin = Math.max(0.02 * width, width / 2 - 724)
    const availW = width - rightMargin - armRight - 12
    const availH = 0.585 * height - topGap
    const hasSpace = width >= 1250 && availW >= 236 && availH >= 316
    telemetry.setVisible(hasSpace)
    if (hasSpace) {
      const tRect = telemetryEl.getBoundingClientRect()
      const iRect = $('.intro').getBoundingClientRect()
      const btnRect = toggle.getBoundingClientRect()
      const fits =
        tRect.width > 0 &&
        tRect.height <= availH &&
        tRect.left >= iRect.right + 12 &&
        tRect.bottom <= btnRect.top - 12
      if (!fits) telemetry.setVisible(false)
      else telemetry.update(elapsed)
    }
  }).observe($('.stage'))
  updatePlayback()
}
init().catch((error) => {
  console.warn('Showing static palletizer.', error)
  toggle.hidden = true
  planners.hidden = true
  telemetryEl.hidden = true
})
