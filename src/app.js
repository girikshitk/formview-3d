import {
  createIcons,
  Box,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Camera,
  Upload,
  PanelRightOpen,
  PanelRightClose,
  Scan,
  Rotate3d,
  Maximize,
  Shapes,
  Sun,
  Image,
  RotateCcw,
  ShieldCheck,
  Mouse,
  Hand,
  ZoomIn,
  Keyboard,
  X,
  Play,
  Pause,
} from 'lucide'
import { viewer } from './scene.js'
import { cameraModel } from './camera.js'
const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)]
const icons = {
  Box,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Camera,
  Upload,
  PanelRightOpen,
  PanelRightClose,
  Scan,
  Rotate3d,
  Maximize,
  Shapes,
  Sun,
  Image,
  RotateCcw,
  ShieldCheck,
  Mouse,
  Hand,
  ZoomIn,
  Keyboard,
  X,
  Play,
  Pause,
}
const drawIcons = () => createIcons({ icons, nameAttr: 'data-i' })
for (let el of all('[data-i]')) {
  const icon = el.dataset.i
  if (icon === 'wire' || icon === 'grid') {
    el.innerHTML =
      '<svg viewBox="0 0 24 24">' +
      (icon === 'wire'
        ? '<path d="M12 2 22 9 18 20 6 20 2 9Z M2 9 12 13 22 9 M6 20 12 13 18 20 M12 2V13 M2 9H22 M6 20 12 2 18 20" stroke-width="1.35"/>'
        : '<path d="m2 19 4-14h12l4 14zM4 12h16M10 5 9 19M14 5l1 14"/>') +
      '</svg>'
    el.removeAttribute('data-i')
  } else if (el.tagName !== 'I') {
    el.removeAttribute('data-i')
    el.insertAdjacentHTML('afterbegin', '<i data-i="' + icon + '"></i>')
  }
}
drawIcons()
for (let b of all('button[title]')) if (!b.textContent.trim()) b.ariaLabel = b.title
let scene,
  stats,
  timeout,
  env = 0,
  bg = 0,
  playing = false,
  notes = [],
  serial = 0
const colors = ['#e6e8ee', '#ffffff', '#9399a5', '#393c45', '#121318', null],
  names = ['Studio gray', 'White', 'Slate', 'Charcoal', 'Black', 'Transparent']
function notice(msg, time = 4300) {
  clearTimeout(timeout)
  $('#notice').hidden = !msg
  $('#notice').textContent = msg
  if (time) timeout = setTimeout(() => ($('#notice').hidden = true), time)
}
function dialog(title, paragraphs = []) {
  $('h2').textContent = title
  $('#body').replaceChildren()
  for (let text of paragraphs) {
    let p = document.createElement('p')
    p.textContent = text
    $('#body').append(p)
  }
  $('dialog').showModal()
}
function option(label, action) {
  let b = document.createElement('button')
  b.textContent = label
  b.onclick = () => {
    $('dialog').close()
    action()
  }
  $('#body').append(b)
}
$('#close').onclick = () => $('dialog').close()
$('dialog').onclick = (e) => {
  if (e.target === $('dialog') && e.clientX < $('dialog').getBoundingClientRect().left) $('dialog').close()
}
function help() {
  dialog('Using Formview', [
    'Drop a model anywhere or open a folder or ZIP with its textures. All processing stays in this tab.',
    'GLB and glTF preserve supported PBR materials. Include any linked images and .bin files. For OBJ, add the matching MTL and textures.',
    'STL usually contains geometry only. PLY, FBX, DAE, 3MF, 3DS and USDZ support varies by exporter.',
    'BLEND preview reads saved meshes and basic materials. Apply modifiers and bake procedural shaders before exporting a GLB for the closest match.',
    'Drag to orbit, Shift + drag to pan and scroll to zoom. On touchscreens use two fingers to pan or pinch. Click an axis to align the view.',
    'F fits the model, R rotates, G toggles the grid, and 1, 2, 3 change shading. Use +, − and arrow keys with the viewport focused.',
  ])
}
$('#help').onclick = $('#shortcuts').onclick = help
const menu = $('#menu')
function choices(el, labels, fn, active = -1) {
  if (menu.anchor === el && !menu.hidden) {
    menu.hidden = true
    return
  }
  menu.anchor = el
  menu.replaceChildren()
  labels.forEach((s, i) => {
    let b = document.createElement('button')
    b.textContent = s
    if (i === active) b.className = 'active'
    b.onclick = () => {
      menu.hidden = true
      el.focus()
      fn(i, s)
    }
    menu.append(b)
  })
  let r = el.getBoundingClientRect()
  menu.hidden = false
  menu.style.top = Math.min(innerHeight - menu.offsetHeight - 6, r.bottom + 7) + 'px'
  menu.style.left = Math.max(5, Math.min(innerWidth - menu.offsetWidth - 10, r.left)) + 'px'
  menu.firstChild.focus()
}
document.addEventListener('pointerdown', (e) => {
  if (!menu.contains(e.target) && !menu.anchor?.contains(e.target)) menu.hidden = true
})
const fold = (on) => document.body.classList.toggle('fold', on)
const narrow = matchMedia('(max-width:760px)')
fold(narrow.matches)
narrow.onchange = () => fold(narrow.matches)
$('#show').onclick = () => fold(false)
$('#hide').onclick = () => fold(true)
$('#view').addEventListener('pointerdown', () => {
  if (narrow.matches) fold(true)
})
$('#open').onclick = () => $('#files').click()
$('#more').onclick = () =>
  choices($('#more'), ['Open folder', 'Load sample', 'Supported formats'], (i) =>
    [() => $('#folder').click(), sample, help][i](),
  )
$('#file').onclick = () => {
  dialog($('#filename').textContent, [
    $('#sample').hidden
      ? $('#status').textContent
      : 'Sample camera built from procedural geometry and textures.',
    ...notes,
  ])
  option('View materials', materials)
  option('Open another model', () => $('#files').click())
}
function materials() {
  dialog('Materials')
  for (let [idx, m] of stats.mats.entries()) {
    let row = document.createElement('div')
    row.className = 'row'
    let chip = document.createElement('i'),
      name = document.createElement('b')
    chip.style.backgroundColor = '#' + (m.color?.getHexString() || '888888')
    name.textContent = m.name || 'Material ' + (idx + 1)
    row.append(chip, name, Object.values(m).some((v) => v?.isTexture) ? 'Mapped' : 'Color')
    $('#body').append(row)
  }
}
$('#mats').onclick = materials
function shade(mode) {
  all('[data-mode]').forEach((b) => (b.ariaPressed = b.dataset.mode === mode))
  scene.shading(mode)
}
for (let b of all('[data-mode]')) b.onclick = () => shade(b.dataset.mode)
function setSpin(on) {
  $('#turn').ariaPressed = $('#spin').ariaPressed = on
  scene.ctrl.autoRotate = on
  scene.render()
}
$('#turn').onclick = $('#spin').onclick = () => setSpin(!scene.ctrl.autoRotate)
for (let id of ['grid', 'shadow']) {
  let el = $('#' + id)
  el.onclick = () => {
    el.ariaPressed = scene[id].visible = !scene[id].visible
    scene.render()
  }
}
function lighting() {
  for (let id of ['exposure', 'angle']) {
    let v = $('#' + id)
    v.style.setProperty('--t', (100 * v.value) / v.max + '%')
  }
  $('#ex').textContent = ($('#exposure').value / 100).toFixed(2)
  $('#deg').textContent = $('#angle').value + '°'
  scene.lighting(env, $('#exposure').value, $('#angle').value)
}
$('#exposure').oninput = $('#angle').oninput = lighting
$('#env').onclick = () =>
  choices(
    $('#env'),
    ['Studio', 'Golden hour', 'Cool rim', 'Softbox'],
    (i, s) => {
      env = i
      $('#env span').textContent = s
      $('.ball').style.filter = ['', 'sepia(1)', 'hue-rotate(30deg) saturate(5)', 'brightness(1.4)'][i]
      lighting()
    },
    env,
  )
function background(i) {
  bg = i
  $('#stage').style.background = i ? colors[i] || '' : ''
  $('#stage').classList.toggle('check', i === 5)
  all('#colors button').forEach((b, j) => (b.ariaPressed = i === j))
}
colors.forEach((c, i) => {
  let b = document.createElement('button')
  b.title = b.ariaLabel = names[i]
  if (c) b.style.background = c
  else b.className = 'check'
  b.onclick = () => background(i)
  $('#colors').append(b)
})
$('#fit').onclick = () => scene.fit()
$('#reset').onclick = () => {
  setSpin(false)
  project(0)
  scene.reset()
}
function project(i) {
  scene.projection(i === 1)
  $('#projection span').textContent = i ? 'Orthographic' : 'Perspective'
}
$('#projection').onclick = () =>
  choices(
    $('#projection'),
    ['Perspective', 'Orthographic'],
    project,
    $('#projection span').textContent === 'Perspective' ? 0 : 1,
  )
$('#expand').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    fold(!document.body.classList.contains('fold'))
    notice('Fullscreen is unavailable in this browser.')
  }
}
$('#capture').onclick = () => {
  let a = document.createElement('a')
  a.download = $('#filename').textContent.replace(/\.[^.]+$/, '') + '.png'
  a.href = scene.capture(colors[bg])
  a.click()
}
document.onkeydown = (e) => {
  if (e.key === 'Escape') {
    menu.hidden = true
    if (narrow.matches) fold(true)
  }
  if (e.ctrlKey || e.metaKey || e.altKey || $('dialog').open || e.target.matches('input,select')) return
  let id = { g: 'grid', r: 'turn', f: 'fit' }[e.key.toLowerCase()]
  if (id) $('#' + id).click()
  if (['1', '2', '3'].includes(e.key)) all('[data-mode]')[+e.key - 1].click()
}
function play(on) {
  playing = on
  scene.play(+$('#clips').value, on)
  $('#play').innerHTML = '<i data-i="' + (on ? 'pause' : 'play') + '"></i>'
  $('#play').title = $('#play').ariaLabel = on ? 'Pause animation' : 'Play animation'
  drawIcons()
}
$('#play').onclick = () => play(!playing)
$('#clips').onchange = () => play(true)
function show(obj, name, size, warnings = []) {
  stats = scene.mount(obj, !size)
  notes = [...warnings]
  if (scene.renderer.software)
    notes.push('Software preview active. Enable WebGL 2 for full lighting and texture support.')
  $('#filename').textContent = name
  $('#sample').hidden = !!size
  $('#status').textContent = size
    ? name.split('.').pop().toUpperCase() +
      ' · ' +
      (size / 1048576).toFixed(2) +
      ' MB' +
      (warnings.length ? ' · See file info' : '')
    : scene.renderer.software
      ? 'Software preview'
      : 'Ready'
  $('#verts').textContent = stats.verts.toLocaleString('en-US')
  $('#tris').textContent = stats.tris.toLocaleString('en-US')
  $('#count').textContent = stats.mats.length
  $('#clips').replaceChildren(...stats.clips.map((c, i) => new Option(c.name || 'Clip ' + (i + 1), i)))
  $('#playback').hidden = !stats.clips.length
  play(false)
  setSpin(false)
  shade('material')
  if (narrow.matches) fold(true)
  notice(warnings[0] || '', 7000)
}
function sample() {
  serial++
  show(cameraModel(), 'Rangefinder')
}
async function load(files) {
  if (!files.length) return
  const request = ++serial
  notice('Reading model…', 0)
  try {
    const { read } = await import('./read.js')
    let result = await read(
      files,
      scene.renderer,
      async (names) =>
        new Promise((resolve) => {
          dialog('Choose a model')
          names.forEach((name, i) => option(name, () => resolve(i)))
          $('dialog').addEventListener('close', () => resolve(-1), { once: true })
        }),
    )
    if (request !== serial) return
    if (result) show(...result)
    else notice('')
  } catch (e) {
    if (request === serial) {
      notice('')
      dialog('Couldn’t open model', [
        String(e.message || 'Check the model and associated files.').slice(0, 320),
        'Try a folder or ZIP with every referenced file, or a GLB with packed textures.',
      ])
      option('Choose files', () => $('#files').click())
    }
  }
}
for (let el of [$('#files'), $('#folder')])
  el.onchange = () => {
    load([...el.files])
    el.value = ''
  }
window.ondragover = (e) => {
  e.preventDefault()
  $('#drop').hidden = false
}
window.ondragleave = (e) => {
  if (!e.relatedTarget) $('#drop').hidden = true
}
window.ondrop = async (e) => {
  e.preventDefault()
  $('#drop').hidden = true
  const entries = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean)
  if (!entries.some((i) => i.isDirectory)) return load([...e.dataTransfer.files])
  let files = []
  async function walk(entry) {
    if (entry.isFile) {
      let f = await new Promise((ok, fail) => entry.file(ok, fail))
      f.localPath = entry.fullPath
      files.push(f)
      return
    }
    const reader = entry.createReader()
    while (true) {
      const list = await new Promise((ok, fail) => reader.readEntries(ok, fail))
      if (!list.length) break
      for (let item of list) await walk(item)
    }
  }
  try {
    for (let entry of entries) await walk(entry)
    load(files)
  } catch {
    notice('Could not read folder. Try opening a ZIP.')
  }
}
try {
  scene = viewer($('#view'), $('#axes'))
  lighting()
  background(0)
  sample()
} catch (e) {
  console.error(e)
  notice('3D viewport unavailable. Enable WebGL 2 and hardware acceleration, then reload.', 0)
}
