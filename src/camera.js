import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// A scale-independent rangefinder assembled from machined profiles and printed decals.
export function cameraModel() {
  const root = new T.Group(),
    parts = new Map(),
    PI = Math.PI
  function texture(w, h, draw) {
    let canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    draw(canvas.getContext('2d'), w, h)
    let t = new T.CanvasTexture(canvas)
    t.colorSpace = T.SRGBColorSpace
    t.anisotropy = 8
    return t
  }
  const grain = texture(512, 512, (ctx, w, h) => {
    let pixels = ctx.createImageData(w, h),
      seed = 263
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (seed * 16807) % 2147483647
      let v = seed % 255
      pixels.data.set([v, v, v, 255], i)
    }
    ctx.putImageData(pixels, 0, 0)
  })
  grain.wrapS = grain.wrapT = T.RepeatWrapping
  grain.repeat.set(4, 2)
  grain.colorSpace = T.NoColorSpace
  const mat = (name, color, metalness = 0.45, roughness = 0.32, opt = {}) =>
    new T.MeshStandardMaterial({ name, color, metalness, roughness, ...opt })
  let trim = mat('Brushed aluminum', 0xd8d6cf, 0.76, 0.34),
    black = mat('Black enamel', 0x15161a, 0.29),
    dark = mat('Anodized alloy', 0x29292d, 0.64, 0.29),
    silver = mat('Polished steel', 0xf2f1ec, 0.91, 0.17),
    orange = mat('Tangerine leather', 0xf26317, 0.03, 0.58, { bumpMap: grain, bumpScale: 0.004 }),
    red = mat('Vermilion', 0xff3514, 0.12, 0.22),
    glass = mat('Optical glass', 0x161828, 0.65, 0.08),
    white = mat('Ivory', 0xfcf6dd, 0.1),
    rubber = mat('Rubber', 0x131315, 0.03, 0.58)
  function add(g, m, x, y, z, a = 0, b = 0, c = 0) {
    if (g.index) {
      const old = g
      g = g.toNonIndexed()
      old.dispose()
    }
    g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(a, b, c))).translate(x, y, z)
    if (!parts.has(m)) parts.set(m, [])
    parts.get(m).push(g)
  }
  function box(m, x, y, z, w, h, d, r = 0.02) {
    add(new RoundedBoxGeometry(w, h, d, 3, r), m, x, y, z)
  }
  function cyl(m, x, y, z, r, h, up = false, r2 = r) {
    add(new T.CylinderGeometry(r, r2, h, r > 0.4 ? 96 : 48), m, x, y, z, up ? 0 : PI / 2)
  }
  function ring(m, x, y, z, r, t) {
    add(new T.TorusGeometry(r, t, 10, 100), m, x, y, z)
  }
  function decal(x, y, z, w, h, draw, angle = 0) {
    const t = texture(1024, Math.round((1024 * h) / w), draw)
    const m = new T.MeshBasicMaterial({
      name: 'Printed markings',
      map: t,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    })
    add(new T.PlaneGeometry(w, h), m, x, y, z, angle)
  }
  const text =
    (s, color = '#202025') =>
    (c, w, h) => {
      c.fillStyle = color
      c.font = 'bold ' + h * 0.8 + 'px Arial'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillText(s, w / 2, h * 0.54, w)
    }
  box(black, 0, 0, 0, 4.38, 2.37, 1.31, 0.24)
  box(orange, 0, -0.165, 0, 4.43, 1.97, 1.36, 0.17)
  box(black, 0, 0.743, 0, 4.43, 0.2, 1.36, 0.09)
  box(trim, 0, 0.995, 0, 4.45, 0.495, 1.385, 0.115)
  box(dark, 0, -1.098, 0, 4.42, 0.13, 1.36, 0.06)
  box(trim, 0, -1.19, 0, 4.45, 0.217, 1.38, 0.09)
  box(orange, -1.81, -0.168, 0.61, 0.76, 1.784, 0.55, 0.175)
  for (let side of [-1, 1]) {
    box(trim, side * 2.25, 0.5, 0, 0.17, 0.26, 0.28, 0.06)
    ring(silver, side * 2.34, 0.48, 0, 0.121, 0.031)
    for (let h of [0.04, -0.52]) {
      add(new T.CylinderGeometry(0.046, 0.046, 0.026, 24), dark, side * 2.216, h, -0.33, 0, 0, PI / 2)
    }
    cyl(dark, side * 2.01, 0.987, 0.69, 0.036, 0.014)
  }
  box(dark, 1.537, 0.983, 0.69, 0.68, 0.362, 0.107, 0.06)
  box(black, 1.537, 0.983, 0.744, 0.58, 0.299, 0.06, 0.05)
  box(glass, 1.537, 0.983, 0.777, 0.45, 0.239, 0.036, 0.041)
  box(white, 1.537, 1.056, 0.797, 0.347, 0.009, 0.006)
  box(black, 0.89, 0.99, 0.7, 0.32, 0.303, 0.05, 0.055)
  cyl(glass, 0.89, 0.99, 0.74, 0.112, 0.03)
  box(black, -0.03, 1, 0.69, 0.89, 0.29, 0.05, 0.04)
  box(white, -0.03, 1, 0.72, 0.83, 0.24, 0.04, 0.02)
  for (let i = 0; i < 29; i++) box(trim, -0.421 + i * 0.028, 1, 0.74, 0.011, 0.213, 0.009, 0.003)
  decal(-1.315, 0.991, 0.695, 1.035, 0.242, text('F O R M A'))
  decal(1.68, 0.428, 0.684, 0.52, 0.204, text('R 1', '#231c19'))
  cyl(silver, -1.092, 0.46, 0.712, 0.148, 0.089)
  cyl(red, -1.092, 0.46, 0.763, 0.112, 0.025)
  ring(silver, -1.092, 0.46, 0.777, 0.112, 0.009)
  for (let i = 0; i < 3; i++) cyl(black, 1.76 + i * 0.091, -0.827, 0.682, 0.021, 0.018)
  for (let [x, r, y, h] of [
    [-1.7, 0.333, 1.36, 0.22],
    [1.645, 0.394, 1.373, 0.239],
    [0.834, 0.272, 1.335, 0.15],
  ]) {
    cyl(black, x, 1.259, 0, r + 0.01, 0.061, true)
    cyl(trim, x, y, 0, r, h, true)
    cyl(silver, x, y + h / 2, 0, r * 0.978, 0.021, true)
    cyl(dark, x, y + h / 2 + 0.013, 0, r * 0.87, 0.009, true)
    for (let i = 0; i < 64; i++) {
      let t = (i * PI) / 32
      add(new T.BoxGeometry(0.014, h * 0.72, 0.013), dark, x + Math.sin(t) * r, y, Math.cos(t) * r, 0, t)
      if (i % 4 === 0)
        add(
          new T.BoxGeometry(0.011, 0.005, 0.046),
          white,
          x + Math.sin(t) * r * 0.745,
          y + h / 2 + 0.02,
          Math.cos(t) * r * 0.745,
          0,
          t,
        )
    }
    cyl(x < 0 ? red : trim, x, y + h / 2 + 0.031, 0, r * 0.48, 0.041, true)
  }
  box(dark, -0.925, 1.253, 0.28, 0.46, 0.055, 0.31)
  cyl(silver, -0.925, 1.321, 0.28, 0.139, 0.122, true)
  box(dark, -0.129, 1.254, -0.223, 0.84, 0.054, 0.76)
  for (let x of [-0.47, 0.21]) box(trim, x, 1.313, -0.22, 0.181, 0.095, 0.768, 0.02)
  // film back, viewfinder and thumb pad
  box(black, 0, -0.114, -0.675, 3.984, 1.649, 0.11, 0.078)
  box(dark, 0, -0.114, -0.74, 3.83, 1.52, 0.044, 0.04)
  box(rubber, 1.49, 0.903, -0.741, 1.022, 0.625, 0.252, 0.094)
  box(glass, 1.49, 0.903, -0.873, 0.704, 0.387, 0.059, 0.058)
  box(rubber, -1.55, 0.32, -0.765, 0.57, 0.543, 0.12, 0.057)
  for (let i = 0; i < 6; i++) box(dark, -1.76 + i * 0.08, 0.32, -0.83, 0.028, 0.408, 0.027, 0.012)
  decal(0.01, -0.12, -0.766, 1.25, 0.31, text('F O R M A', '#ccc'))
  parts
    .get([...parts.keys()].at(-1))[0]
    .rotateY(PI)
    .translate(0, 0, -1.532)
  const x = 0.276,
    y = -0.138
  const disc = (m, r, z, d, r2) => cyl(m, x, y, z, r, d, false, r2)
  for (const a of [
    [black, 1.087, 0.728, 0.109],
    [silver, 1.066, 0.808, 0.1],
    [dark, 1.013, 0.888, 0.1],
    [black, 0.977, 1.09, 0.36],
    [trim, 0.979, 1.257, 0.041],
    [dark, 1, 1.509, 0.477],
    [rubber, 1.013, 1.503, 0.381],
    [black, 0.989, 1.781, 0.156],
    [dark, 1, 1.906, 0.111],
    [black, 0.965, 1.965, 0.063],
    [dark, 0.755, 2, 0.022],
    [black, 0.694, 2.014, 0.013],
  ])
    disc(...a)
  for (let i = 0; i < 144; i++) {
    let t = (i * PI) / 72
    for (let [r, z, d, w, m] of [
      [1.011, 1.51, 0.366, 0.022, dark],
      [0.977, 1.063, 0.14, 0.018, dark],
      [0.997, 1.907, 0.075, 0.012, black],
    ]) {
      add(new T.BoxGeometry(w, 0.017, d), m, x + r * Math.sin(t), y + r * Math.cos(t), z, 0, 0, -t)
    }
  }
  for (let [r, z, t, m] of [
    [1.062, 0.858, 0.012, silver],
    [0.986, 1.299, 0.012, silver],
    [0.988, 1.759, 0.012, black],
    [0.986, 1.84, 0.012, red],
    [0.995, 1.96, 0.013, dark],
    [0.955, 1.994, 0.013, dark],
    [0.769, 2.003, 0.012, dark],
    [0.723, 2.015, 0.012, silver],
    [0.635, 2.029, 0.014, dark],
  ])
    ring(m, x, y, z, r, t)
  for (let i = 0; i < 6; i++) ring(dark, x, y, 2.032 + i * 0.004, 0.61 - 0.024 * i, 0.008)
  cyl(red, x - 0.82, y + 0.727, 0.878, 0.033, 0.046)
  decal(x, y, 2.035, 2, 2, (c, w, h) => {
    c.translate(w / 2, h / 2)
    c.font = '500 44px Arial'
    c.fillStyle = '#efeee7'
    c.textAlign = 'center'
    for (let [s, angle] of [
      ['F O R M A    •    P R I M E', 0],
      ['1 : 1 . 8     /    3 5 m m      Ø 5 2', PI],
    ]) {
      for (let i = 0; i < s.length; i++) {
        c.save()
        c.rotate(angle + (i - (s.length - 1) / 2) * 0.067)
        c.fillText(s[i], 0, -423)
        c.restore()
      }
    }
  })
  const lens = texture(512, 512, (c, w, h) => {
    let g = c.createRadialGradient(230, 260, 34, 256, 256, 265)
    ;['#04060d', '#070914', '#1c233e', '#271939', '#113843', '#060811'].forEach((s, i) =>
      g.addColorStop(i / 5, s),
    )
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
    for (let [a, b, r, l, color] of [
      [161, 124, 90, 31, '#a0dfff99'],
      [377, 374, 66, 22, '#ed76fd70'],
      [204, 173, 37, 14, '#5ae6e43d'],
      [150, 105, 39, 8, '#ffffffab'],
    ]) {
      c.beginPath()
      c.ellipse(a, b, r, l, -0.62, 0, PI * 2)
      c.fillStyle = color
      c.fill()
    }
  })
  const optic = mat('Coated lens', 0xffffff, 0.23, 0.16, {
    map: lens,
    emissiveMap: lens,
    emissive: 0xffffff,
    emissiveIntensity: 0.6,
    envMapIntensity: 0.15,
  })
  add(new T.CircleGeometry(0.511, 96), optic, x, y, 2.065)
  for (const [m, geos] of parts) {
    let mesh = new T.Mesh(mergeGeometries(geos), m)
    root.add(mesh)
    geos.forEach((g) => g.dispose())
  }
  return root
}
