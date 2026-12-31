// Median compute_ms for cubic spline, constant acceleration, and the jerk-limited TOPPRA3 and zuegig,
// pooled over the three UR5e paths.
// https://demos.vegam.fyi/benchmarks/ur5e/results/apple-silicon/scaling.csv
const runs = '300 runs in a Linux VM on Apple silicon · vegam v0.0.7'
const thirdOrder = { toppra3: 0.620646, zuegig: 3.0604645 }
const datasets = {
  cubic: {
    label: 'cubic-spline',
    scaleNote: `${runs} · Log scale, lower is faster`,
    log: true,
    vegam: 0.1671045,
    patched: 0.2819375,
    python: 3.042876,
    cpp: 3.8960015,
  },
  constant: {
    label: 'constant-acceleration',
    scaleNote: `${runs} · Lower is faster`,
    log: false,
    vegam: 0.176146,
    patched: 0.2704165,
    python: 3.644814,
    cpp: 0.422896,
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
const bars = document.querySelector('#bars')
const rows = [
  ['vegam (2nd order)', 'vegam', 'vegam'],
  ['TOPPRA C++ (patched)', 'patched', ''],
  ['TOPPRA C++', 'cpp', ''],
  ['TOPPRA Python', 'python', ''],
  ['vegam (3rd order, TOPPRA3)', 'toppra3', 'vegam third-order'],
  ['vegam (3rd order, zuegig)', 'zuegig', 'vegam'],
].map(([name, key, cls]) => {
  const row = document.createElement('div')
  if (cls) row.className = cls
  const value = document.createElement('span')
  row.append(label(name), value)
  bars.append(row)
  return { row, value, key }
})

function render() {
  const data = datasets[output.value]
  document.querySelector('#output-name').textContent = data.label
  document.querySelector('#scale-note').textContent = data.scaleNote
  document.querySelector('#cpp-ratio').textContent = (data.cpp / data.vegam).toFixed(2) + '× faster'
  document.querySelector('#python-ratio').textContent = (data.python / data.vegam).toFixed(2) + '× faster'
  const valueOf = (key) => thirdOrder[key] ?? data[key]
  const max = Math.max(...rows.map(({ key }) => valueOf(key)))
  for (const { row, value, key } of rows) {
    const val = valueOf(key)
    const pct = data.log ? (100 * Math.log(val / 0.05)) / Math.log(max / 0.05) : (100 * val) / max
    row.style.setProperty('--value', pct + '%')
    value.textContent = val.toFixed(3) + ' ms'
  }
}
output.addEventListener('change', render)
render()
document.querySelector('#timings').hidden = false
