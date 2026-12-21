// Median compute_ms for cubic spline and constant acceleration, pooled over the three UR5e paths.
// https://demos.vegam.fyi/benchmarks/ur5e/results/m4-max/scaling.csv
const points = [41, 81, 161, 321, 481, 641, 801]
const datasets = {
  cubic: {
    label: 'cubic-spline',
    scaleNote: '60 runs on an Apple M4 Max · vegam v0.0.3 · Log scale, lower is faster',
    log: true,
    vegam: [0.08975, 0.101979, 0.140792, 0.2199585, 0.3046665, 0.403583, 0.5055625],
    patched: [0.1085, 0.139021, 0.198563, 0.3373955, 0.476646, 0.6203955, 0.7615625],
    python: [0.581417, 0.854229, 1.4170835, 2.572979, 3.74025, 5.045792, 6.3167295],
    cpp: [0.2900625, 0.5915835, 2.817625, 20.109708, 64.053146, 145.690875, 302.5214375],
  },
  constant: {
    label: 'constant-acceleration',
    scaleNote: '60 runs on an Apple M4 Max · vegam v0.0.3 · Lower is faster',
    log: false,
    vegam: [0.0879585, 0.1013745, 0.133083, 0.1985415, 0.26025, 0.3451045, 0.3920625],
    patched: [0.104688, 0.1340625, 0.191563, 0.306958, 0.4130625, 0.537979, 0.639688],
    python: [0.998646, 1.27575, 1.9002085, 3.106604, 4.312209, 5.5529165, 6.695125],
    cpp: [0.2143335, 0.24275, 0.310979, 0.439396, 0.5499795, 0.6982085, 0.805687],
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
