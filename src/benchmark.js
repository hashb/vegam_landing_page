// Median compute_ms for constant acceleration, pooled over the three UR5e paths.
// https://demos.vegam.fyi/benchmarks/ur5e/results/m4-max/scaling.csv
const points = [41, 81, 161, 321, 481, 641, 801]
const vegam = [0.1021665, 0.119833, 0.16425, 0.2191665, 0.287417, 0.3776455, 0.472875]
const patched = [0.1238545, 0.1541455, 0.2214165, 0.335875, 0.446875, 0.5781455, 0.721312]
const cpp = [0.240604, 0.271146, 0.352625, 0.471333, 0.588854, 0.7356875, 0.896708]
const python = [1.068125, 1.3858335, 2.026208, 3.251208, 4.5414165, 5.7661455, 7.13475]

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

const slider = document.querySelector('#resolution')
const bars = document.querySelector('#bars')
const rows = [
  ['vegam', vegam],
  ['TOPPRA C++ (patched)', patched],
  ['TOPPRA C++', cpp],
  ['TOPPRA Python', python],
].map(([name, times]) => {
  const row = document.createElement('div')
  const value = document.createElement('span')
  row.append(label(name), value)
  bars.append(row)
  return { row, value, times }
})

function render() {
  const i = slider.valueAsNumber
  slider.setAttribute('aria-valuetext', points[i] + ' grid points')
  document.querySelector('#timings output').value = points[i]
  document.querySelector('#points').textContent = points[i]
  document.querySelector('#cpp-ratio').textContent = (cpp[i] / vegam[i]).toFixed(2) + '× faster'
  document.querySelector('#python-ratio').textContent = (python[i] / vegam[i]).toFixed(2) + '× faster'
  for (const { row, value, times } of rows) {
    row.style.setProperty('--value', (100 * times[i]) / python[i] + '%')
    value.textContent = times[i].toFixed(3) + ' ms'
  }
}
slider.addEventListener('input', render)
render()
document.querySelector('#timings').hidden = false
