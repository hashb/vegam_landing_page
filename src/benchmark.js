// Median compute_ms for constant acceleration, pooled over the three UR5e paths.
// https://demos.vegam.fyi/benchmarks/ur5e/results/m4-max/scaling.csv
const points = [41, 81, 161, 321, 481, 641, 801]
const vegam = [0.0949165, 0.111646, 0.1558125, 0.221708, 0.2874585, 0.3662705, 0.432625]
const patched = [0.116229, 0.140521, 0.2108545, 0.3324375, 0.43575, 0.5670205, 0.6874585]
const cpp = [0.232625, 0.266479, 0.33875, 0.4789375, 0.601813, 0.749354, 0.8854585]
const python = [1.0458125, 1.362583, 1.9834995, 3.2298955, 4.5112915, 5.791083, 6.996979]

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
  ['Vegam', vegam],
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
