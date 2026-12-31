// Median compute_ms pooled over the three UR5e paths. TOPPRA3 and zuegig also limit jerk.
// https://demos.vegam.fyi/benchmarks/ur5e/results/apple-silicon/scaling.csv
const times = {
  vegam: 0.119354,
  patched: 0.2082075,
  cpp: 0.281562,
  python: 3.365497,
  toppra3: 0.515396,
  zuegig: 1.187813,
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

const max = Math.max(...Object.values(times))
for (const [name, key, cls] of [
  ['vegam (2nd order)', 'vegam', 'vegam'],
  ['TOPPRA C++ (patched)', 'patched', ''],
  ['TOPPRA C++', 'cpp', ''],
  ['TOPPRA Python', 'python', ''],
  ['vegam (3rd order, TOPPRA3)', 'toppra3', 'vegam third-order'],
  ['vegam (3rd order, zuegig)', 'zuegig', 'vegam'],
]) {
  const row = document.createElement('div')
  if (cls) row.className = cls
  row.style.setProperty('--value', (100 * times[key]) / max + '%')
  const value = document.createElement('span')
  value.textContent = times[key].toFixed(3) + ' ms'
  row.append(label(name), value)
  document.querySelector('#bars').append(row)
}
for (const key of ['cpp', 'python']) {
  document.querySelector(`#${key}-ratio`).textContent = (times[key] / times.vegam).toFixed(2) + '× faster'
}
document.querySelector('#timings').hidden = false
