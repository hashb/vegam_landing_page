// Median compute_ms for cubic spline and constant acceleration, pooled over the three UR5e paths.
// https://demos.vegam.fyi/benchmarks/ur5e/results/m4-max/scaling.csv
const points = [41, 81, 161, 321, 481, 641, 801]
const datasets = {
  cubic: {
    label: 'cubic-spline',
    scaleNote: '60 runs on an Apple M4 Max · vegam v0.0.3 · Log scale, lower is faster',
    log: true,
    vegam: [0.0927505, 0.11225, 0.152813, 0.2885835, 0.4121665, 0.494146, 0.568479],
    patched: [0.1165835, 0.145167, 0.222417, 0.39425, 0.551917, 0.6866665, 0.8326045],
    python: [0.5992915, 0.8752285, 1.4899375, 2.802875, 4.1689795, 5.382625, 6.669875],
    cpp: [0.303146, 0.6134995, 2.98725, 21.0059375, 66.396063, 150.370479, 288.068771],
  },
  constant: {
    label: 'constant-acceleration',
    scaleNote: '60 runs on an Apple M4 Max · vegam v0.0.3 · Lower is faster',
    log: false,
    vegam: [0.123354, 0.145646, 0.1723755, 0.2394795, 0.313396, 0.367625, 0.4239375],
    patched: [0.138771, 0.16575, 0.219875, 0.3385, 0.454667, 0.5576245, 0.679104],
    python: [1.154604, 1.4145625, 1.9988545, 3.2709165, 4.5127085, 5.731083, 6.9850835],
    cpp: [0.271125, 0.2912085, 0.3432295, 0.4817085, 0.6047295, 0.7177915, 0.859792],
  },
}

// The patched build replaces repeated dense factorizations in the spline fit
// with one tridiagonal solve and samples with Horner's method.
const patch = 'https://github.com/hashb/toppra/pull/5'
function label(name) {
  if (!name.includes('patched')) return name
  const link = document.createElement('a')
  link.href = patch
  link.textContent = name
  link.title = 'TOPPRA C++ with a faster spline fit and sampling'
  return link
}

const output = document.querySelector('#output')
const slider = document.querySelector('#resolution')
const bars = document.querySelector('#bars')
const rows = [
  ['vegam', 'vegam'],
  ['TOPPRA C++ (patched)', 'patched'],
  ['TOPPRA C++', 'cpp'],
  ['TOPPRA Python', 'python'],
].map(([name, key]) => {
  const row = document.createElement('div')
  const value = document.createElement('span')
  row.append(label(name), value)
  bars.append(row)
  return { row, value, key }
})

function render() {
  const data = datasets[output.value]
  const i = slider.valueAsNumber
  slider.setAttribute('aria-valuetext', points[i] + ' grid points')
  document.querySelector('#timings output').value = points[i]
  document.querySelector('#points').textContent = points[i]
  document.querySelector('#output-name').textContent = data.label
  document.querySelector('#scale-note').textContent = data.scaleNote
  document.querySelector('#cpp-ratio').textContent = (data.cpp[i] / data.vegam[i]).toFixed(2) + '× faster'
  document.querySelector('#python-ratio').textContent = (data.python[i] / data.vegam[i]).toFixed(2) + '× faster'
  const max = Math.max(...rows.map(({ key }) => data[key][i]))
  for (const { row, value, key } of rows) {
    const val = data[key][i]
    const pct = data.log ? (100 * Math.log(val / 0.05)) / Math.log(max / 0.05) : (100 * val) / max
    row.style.setProperty('--value', pct + '%')
    value.textContent = val.toFixed(3) + ' ms'
  }
}
output.addEventListener('change', render)
slider.addEventListener('input', render)
render()
document.querySelector('#timings').hidden = false
