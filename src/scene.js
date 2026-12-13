import { software } from './software.js'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
export function viewer(canvas, axes) {
  const opts = { antialias: true, alpha: true, preserveDrawingBuffer: true },
    context = canvas.getContext('webgl2', opts)
  const renderer = context ? new T.WebGLRenderer({ canvas, context, ...opts }) : software(canvas)
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.toneMapping = T.ACESFilmicToneMapping
  const scene = new T.Scene(),
    perspective = new T.PerspectiveCamera(32, 1, 0.015, 200),
    ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0.001, 200)
  let camera = perspective,
    root,
    object,
    floor = -1,
    clips = [],
    mixer,
    action,
    home,
    previous = 0,
    frames = 0
  const ctrl = new OrbitControls(camera, canvas)
  ctrl.enableDamping = true
  ctrl.dampingFactor = 0.12
  ctrl.autoRotateSpeed = 1.5
  ctrl.minDistance = 0.05
  ctrl.maxDistance = 65
  ctrl.minZoom = 0.06
  ctrl.maxZoom = 100
  if (!renderer.software) {
    const room = new RoomEnvironment(),
      pmrem = new T.PMREMGenerator(renderer)
    scene.environment = pmrem.fromScene(room, 0.04).texture
    room.dispose()
    pmrem.dispose()
  }
  const rig = new T.Group(),
    key = new T.DirectionalLight(),
    rim = new T.DirectionalLight(),
    sky = new T.HemisphereLight(0xffffff, 0xe4e5f5, 0.55)
  key.position.set(-4, 6, 4)
  rim.position.set(4, 3, -3)
  rig.add(key, rim, sky)
  scene.add(rig)
  const grid = new T.GridHelper(20, 40, 0x777e8e, 0x83899a)
  grid.material.transparent = true
  grid.material.opacity = 0.31
  grid.material.depthWrite = false
  grid.material.onBeforeCompile = (s) => {
    s.vertexShader =
      'varying vec3 p;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\np=position;')
    s.fragmentShader =
      'varying vec3 p;\n' +
      s.fragmentShader.replace(
        '#include <opaque_fragment>',
        'diffuseColor.a*=1.-smoothstep(1.,6.8,length(p.xz));\n#include <opaque_fragment>',
      )
  }
  scene.add(grid)
  const tex = document.createElement('canvas')
  tex.width = tex.height = 256
  let ctx = tex.getContext('2d'),
    fade = ctx.createRadialGradient(128, 128, 0, 128, 128, 128)
  ;[0.6, 0.49, 0.26, 0.1, 0.025, 0].forEach((a, i) => fade.addColorStop(i / 5, 'rgba(0,0,0,' + a + ')'))
  ctx.fillStyle = fade
  ctx.fillRect(0, 0, 256, 256)
  const shadow = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      map: new T.CanvasTexture(tex),
      opacity: 0.87,
    }),
  )
  shadow.rotation.x = -Math.PI / 2
  scene.add(shadow)
  const clay = new T.MeshStandardMaterial({ color: 0xccccce, roughness: 0.67, side: T.DoubleSide }),
    wire = new T.MeshBasicMaterial({ color: 0x7663cd, wireframe: true, side: T.DoubleSide })
  const original = new WeakMap()
  function shading(mode) {
    object?.traverse((o) => {
      if (o.isMesh) o.material = mode === 'material' ? original.get(o) : mode === 'wire' ? wire : clay
    })
    render()
  }
  function lighting(preset, exposure, angle) {
    const [env, k, r, light, edge] = [
      [1.18, 1.85, 1.4, 0xfffcf8, 0xf6f7ff],
      [0.72, 3, 1.4, 0xffe2b5, 0xffbb7c],
      [0.54, 2.3, 3.7, 0xd1eaff, 0x9c8bff],
      [1.8, 0, 0, 0xffffff, 0xffffff],
    ][preset]
    key.color.set(light)
    rim.color.set(edge)
    scene.environmentIntensity = env
    key.intensity = k
    rim.intensity = r
    scene.environmentRotation.y = rig.rotation.y = (angle * Math.PI) / 180
    renderer.toneMappingExposure = exposure / 100
    render()
  }
  const V = T.Vector3
  function resize() {
    let w = canvas.clientWidth,
      h = canvas.clientHeight
    renderer.setSize(w, h, false)
    perspective.aspect = w / h
    ortho.left = (-2 * w) / h
    ortho.right = (2 * w) / h
    ortho.top = 2
    ortho.bottom = -2
    perspective.updateProjectionMatrix()
    ortho.updateProjectionMatrix()
    render()
  }
  function projection(flat) {
    const prev = camera
    camera = flat ? ortho : perspective
    if (prev === camera) return
    camera.position.copy(prev.position)
    if (flat) camera.zoom = 2 / (0.28675 * ctrl.getDistance())
    else
      camera.position
        .sub(ctrl.target)
        .setLength(2 / (0.28675 * ortho.zoom))
        .add(ctrl.target)
    camera.updateProjectionMatrix()
    ctrl.object = camera
    ctrl.update()
    render()
  }
  function fit(dir) {
    let direction = dir || camera.position.clone().sub(ctrl.target).normalize()
    ctrl.enableDamping = false
    ctrl.update()
    ctrl.enableDamping = true
    ctrl.target.set(0, 0, 0)
    camera.position.copy(direction).normalize().multiplyScalar(10)
    camera.lookAt(ctrl.target)
    let inv = camera.quaternion.clone().invert(),
      dist = 0.1,
      size = 0.1
    object?.updateWorldMatrix(true, true)
    object?.traverseVisible((o) => {
      if (!o.geometry?.attributes?.position) return
      let pos = o.geometry.attributes.position,
        p = new V(),
        step = Math.max(1, Math.floor(pos.count / 50000))
      if (o.isInstancedMesh) {
        dist = Math.max(dist, 7)
        size = Math.max(size, 1.8)
        return
      }
      for (let i = 0; i < pos.count; i += step) {
        p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).applyQuaternion(inv)
        let extent = Math.max(Math.abs(p.x) / perspective.aspect, Math.abs(p.y))
        size = Math.max(size, extent)
        dist = Math.max(dist, extent / 0.28675 + p.z)
      }
    })
    let margin = perspective.aspect < 0.85 ? 1.25 : 1.48
    camera.position
      .copy(direction)
      .normalize()
      .multiplyScalar(Math.min(62, dist * margin))
    ortho.zoom = 2 / (size * margin)
    camera.updateProjectionMatrix()
    ctrl.update()
    render()
  }
  function mount(obj, isSample) {
    const bounds = new T.Box3().setFromObject(obj),
      size = bounds.getSize(new V()),
      scale = 3.9 / Math.max(size.x, size.y, size.z)
    if (!isFinite(scale) || scale <= 0 || bounds.isEmpty())
      throw Error('No visible geometry was found in this file.')
    if (root) {
      scene.remove(root)
      mixer?.stopAllAction()
      object.traverse((o) => {
        o.geometry?.dispose()
        for (const mat of [original.get(o) || o.material].flat().filter(Boolean)) {
          for (const val of Object.values(mat))
            if (val?.isTexture) {
              val.dispose()
              val.source.data?.close?.()
            }
          mat.dispose()
        }
      })
    }
    root = new T.Group()
    object = obj
    root.add(obj)
    scene.add(root)
    root.scale.setScalar(scale)
    root.position.copy(bounds.getCenter(new V())).multiplyScalar(-scale)
    size.multiplyScalar(scale)
    floor = -size.y / 2
    grid.position.y = floor - 0.01
    shadow.position.y = floor - 0.005
    shadow.scale.set(Math.max(size.x * 1.55, 1.5), Math.max(size.z * 1.7, 1.5), 1)
    let verts = 0,
      tris = 0,
      mats = new Set()
    obj.traverse((o) => {
      if (!o.geometry) return
      original.set(o, o.material)
      for (const m of [o.material].flat()) if (m) mats.add(m)
      let n = o.geometry.attributes.position?.count || 0
      verts += n
      if (o.isMesh) tris += Math.floor((o.geometry.index?.count || n) / 3) * (o.isInstancedMesh ? o.count : 1)
    })
    clips = obj.animations || []
    action = null
    mixer = clips.length ? new T.AnimationMixer(obj) : null
    home = isSample ? new V(-0.58, 0.325, 1) : new V(0.57, 0.4, 1)
    fit(home)
    return { verts, tris, mats: [...mats], clips }
  }
  function gizmo() {
    const c = axes.getContext('2d'),
      inv = camera.quaternion.clone().invert()
    c.clearRect(0, 0, 204, 204)
    let vectors = []
    ;['#ed5262', '#29ac73', '#3983f7'].forEach((color, i) => {
      for (let s of [1, -1]) {
        const p = new V().setComponent(i, 62 * s).applyQuaternion(inv)
        vectors.push({ x: p.x + 102, y: 102 - p.y, z: p.z, color, i, s })
      }
    })
    for (let { x, y, color, i, s } of vectors.sort((a, b) => a.z - b.z)) {
      c.strokeStyle = color
      c.lineWidth = 4
      c.globalAlpha = s > 0 ? 1 : 0.42
      c.beginPath()
      c.moveTo(102, 102)
      c.lineTo(x, y)
      c.stroke()
      c.fillStyle = color
      c.beginPath()
      c.arc(x, y, s > 0 ? 19 : 9, 0, Math.PI * 2)
      c.fill()
      if (s > 0) {
        c.fillStyle = 'white'
        c.font = 'bold 24px Arial'
        c.textAlign = 'center'
        c.fillText('XYZ'[i], x, y + 8)
      }
    }
    axes.onpointermove = (e) => (axes.style.cursor = hit(e) ? 'pointer' : 'default')
    const hit = (e) =>
      vectors.findLast(
        (v) =>
          Math.hypot(
            v.x - (e.offsetX * 204) / axes.clientWidth,
            v.y - (e.offsetY * 204) / axes.clientHeight,
          ) < 22,
      )
    axes.onclick = (e) => {
      let v = hit(e)
      if (v) fit(new V(0, 0, 0.00001).setComponent(v.i, v.s))
    }
  }
  function frame(t) {
    frames = 0
    let dt = Math.min(0.05, (t - previous) / 1000)
    previous = t
    if (action && !action.paused) mixer.update(dt)
    ctrl.update(dt)
    renderer.render(scene, camera)
    gizmo()
    if (ctrl.autoRotate || (action && !action.paused)) render()
  }
  function render() {
    if (!frames) frames = requestAnimationFrame(frame)
  }
  ctrl.addEventListener('change', render)
  new ResizeObserver(resize).observe(canvas)
  resize()
  const keys = {
    ArrowLeft: [-0.12, 0],
    ArrowRight: [0.12, 0],
    ArrowUp: [0, -0.12],
    ArrowDown: [0, 0.12],
    '+': [0, 0, 0.9],
    '-': [0, 0, 1.1],
    '=': [0, 0, 0.9],
  }
  canvas.onkeydown = (e) => {
    if (!keys[e.key]) return
    e.preventDefault()
    const [a, b, z = 1] = keys[e.key],
      s = new T.Spherical().setFromVector3(camera.position.clone().sub(ctrl.target))
    s.theta += a
    s.phi += b
    s.makeSafe()
    if (camera === ortho) {
      camera.zoom /= z
      camera.updateProjectionMatrix()
    } else s.radius *= z
    camera.position.setFromSpherical(s).add(ctrl.target)
    ctrl.update()
  }
  return {
    renderer,
    mount,
    projection,
    fit: () => fit(),
    reset: () => fit(home),
    shading,
    lighting,
    grid,
    shadow,
    ctrl,
    render,
    play(index, on) {
      if (!clips.length) return
      if (action?.getClip() !== clips[index]) {
        action?.stop()
        action = mixer.clipAction(clips[index])
        action.play()
      }
      action.paused = !on
      render()
    },
    capture(color) {
      renderer.setClearColor(color || 0, color ? 1 : 0)
      renderer.render(scene, camera)
      let url = canvas.toDataURL('image/png')
      renderer.setClearColor(0, 0)
      render()
      return url
    },
  }
}
