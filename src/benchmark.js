// Median compute_ms for cubic spline and constant acceleration, pooled over the three UR5e paths.
// https://demos.vegam.fyi/benchmarks/ur5e/results/m4-max/scaling.csv
const points = [41, 81, 161, 321, 481, 641, 801]
const datasets = {
  cubic: {
    label: 'cubic-spline',
    scaleNote: '60 runs on an Apple M4 Max · vegam v0.0.2 · Log scale, lower is faster',
    log: true,
    vegam: [0.108354, 0.1208335, 0.1582915, 0.2973755, 0.4003545, 0.5046875, 0.5870415],
    patched: [0.131417, 0.15475, 0.2264795, 0.416396, 0.557, 0.6999585, 0.841646],
    python: [0.6615415, 0.9019585, 1.529188, 2.9148955, 4.1639165, 5.4561045, 6.750396],
    cpp: [0.331229, 0.6395835, 3.0193745, 21.169438, 66.679104, 151.0051245, 289.0299165],
  },
  constant: {
    label: 'constant-acceleration',
    scaleNote: '60 runs on an Apple M4 Max · vegam v0.0.2 · Lower is faster',
    log: false,
    vegam: [0.1021665, 0.119833, 0.16425, 0.2191665, 0.287417, 0.3776455, 0.472875],
    patched: [0.1238545, 0.1541455, 0.2214165, 0.335875, 0.446875, 0.5781455, 0.721312],
    python: [1.068125, 1.3858335, 2.026208, 3.251208, 4.5414165, 5.7661455, 7.13475],
    cpp: [0.240604, 0.271146, 0.352625, 0.471333, 0.588854, 0.7356875, 0.896708],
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
