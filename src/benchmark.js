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

// The jerk-limited planners solve a harder problem, so each order gets its own box.
const orders = [
  ['second', '2nd order', 'no jerk limit', [
    ['vegam TOPPRA', 'vegam'],
    ['TOPPRA C++ (patched)', 'patched'],
    ['TOPPRA C++', 'cpp'],
    ['TOPPRA Python', 'python'],
  ]],
  ['third', '3rd order', 'limits jerk', [
    ['vegam TOPPRA3', 'toppra3'],
    ['vegam zuegig', 'zuegig'],
  ]],
]
function element(tag, className, ...children) {
  const node = document.createElement(tag)
  node.className = className
  node.append(...children)
  return node
}

const max = Math.max(...Object.values(times))
for (const [order, name, note, engines] of orders) {
  const rows = engines.map(([engine, key]) => {
    const row = element('div', engine.startsWith('vegam') ? 'bar vegam' : 'bar',
      label(engine), element('span', '', times[key].toFixed(3) + ' ms'))
    row.style.setProperty('--value', (100 * times[key]) / max + '%')
    return row
  })
  const rail = element('p', 'rail', element('b', '', name), ' ' + note)
  document.querySelector('#bars').append(element('div', 'order ' + order, rail, element('div', 'rows', ...rows)))
}
for (const key of ['cpp', 'python']) {
  document.querySelector(`#${key}-ratio`).textContent = (times[key] / times.vegam).toFixed(2) + '× faster'
}
document.querySelector('#timings').hidden = false
