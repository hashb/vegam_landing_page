// Median compute_ms for cubic spline and constant acceleration, pooled over the three UR5e paths.
// https://demos.vegam.fyi/benchmarks/ur5e/results/m4-max/scaling.csv
const points = [41, 81, 161, 321, 481, 641, 801]
const datasets = {
  cubic: {
    label: 'cubic-spline',
    scaleNote: '60 runs on an Apple M4 Max · vegam v0.0.4 · Log scale, lower is faster',
    log: true,
    vegam: [0.095625, 0.1137085, 0.1595625, 0.282875, 0.3886875, 0.481833, 0.5555],
    patched: [0.116875, 0.1460625, 0.223271, 0.390625, 0.533979, 0.667333, 0.7887295],
    python: [0.603625, 0.882833, 1.476583, 2.733521, 3.90375, 5.228917, 6.562459],
    cpp: [0.298354, 0.5989585, 2.8196875, 20.221229, 64.273792, 148.279625, 284.770188],
  },
  constant: {
    label: 'constant-acceleration',
    scaleNote: '60 runs on an Apple M4 Max · vegam v0.0.4 · Lower is faster',
    log: false,
    vegam: [0.0952295, 0.1107085, 0.148979, 0.243896, 0.3155415, 0.3904585, 0.4161875],
    patched: [0.1090415, 0.142563, 0.200146, 0.334, 0.463188, 0.5731665, 0.6618335],
    python: [1.015354, 1.345396, 1.911542, 3.218416, 4.504083, 5.7996245, 6.846729],
    cpp: [0.222271, 0.252667, 0.3171455, 0.4635, 0.599625, 0.7444375, 0.836271],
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
