// Median compute_ms for cubic spline output, pooled over the three UR5e paths.
// https://demos.vegam.fyi/benchmarks/ur5e/results/m4-max/scaling.csv
const points = [41, 81, 161, 321, 481, 641, 801]
const vegam = [0.108354, 0.1208335, 0.1582915, 0.2973755, 0.4003545, 0.5046875, 0.5870415]
const patched = [0.131417, 0.15475, 0.2264795, 0.416396, 0.557, 0.6999585, 0.841646]
const python = [0.6615415, 0.9019585, 1.529188, 2.9148955, 4.1639165, 5.4561045, 6.750396]
const cpp = [0.331229, 0.6395835, 3.0193745, 21.169438, 66.679104, 151.0051245, 289.0299165]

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
  ['TOPPRA Python', python],
  ['TOPPRA C++', cpp],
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
  const max = Math.max(...rows.map(({ times }) => times[i]))
  for (const { row, value, times } of rows) {
    row.style.setProperty('--value', (100 * Math.log(times[i] / 0.05)) / Math.log(max / 0.05) + '%')
    value.textContent = times[i].toFixed(3) + ' ms'
  }
}
slider.addEventListener('input', render)
render()
document.querySelector('#timings').hidden = false
