import * as T from 'three'
// CPU fallback for browsers without WebGL 2. Perspective-correct triangle rasterization.
export function software(canvas) {
  const ctx = canvas.getContext('2d'),
    maps = new WeakMap(),
    target = document.createElement('canvas'),
    out = target.getContext('2d')
  let ratio = 1,
    clear = null
  function image(map) {
    if (!map?.image || map.isCompressedTexture) return
    let src = map.image
    if (maps.has(src)) return maps.get(src)
    const c = document.createElement('canvas'),
      g = c.getContext('2d', { willReadFrequently: true })
    c.width = Math.min(src.width, 2048)
    c.height = Math.min(src.height, 2048)
    if (!c.width || !c.height) return
    try {
      g.drawImage(src, 0, 0, c.width, c.height)
    } catch {
      return
    }
    let pix = g.getImageData(0, 0, c.width, c.height)
    maps.set(src, pix)
    return pix
  }
  const clamp = (a) => Math.max(0, Math.min(a, 1))
  return {
    software: true,
    toneMappingExposure: 1,
    setPixelRatio(n) {
      ratio = Math.min(n, 1.5)
    },
    setSize(w, h) {
      canvas.width = w * ratio
      canvas.height = h * ratio
    },
    setClearColor(c, alpha) {
      clear = alpha ? c : null
    },
    render(scene, cam) {
      scene.updateMatrixWorld()
      cam.updateMatrixWorld()
      const scale = Math.min(1, 1350 / Math.max(canvas.width, canvas.height))
      const w = (target.width = Math.max(1, Math.round(canvas.width * scale))),
        h = (target.height = Math.max(1, Math.round(canvas.height * scale)))
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      if (clear) {
        ctx.fillStyle = clear
        ctx.fillRect(0, 0, canvas.width, canvas.height)
      }
      const pix = out.createImageData(w, h),
        data = pix.data,
        depth = new Float32Array(w * h).fill(Infinity)
      const vp = new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
      const rig = scene.children[0],
        light = rig.children[0],
        key = light.position.clone().applyQuaternion(rig.quaternion).normalize(),
        eye = cam.position.clone().normalize()
      const halfway = key.clone().add(eye).normalize(),
        ex = this.toneMappingExposure
      const put = (i, z, r, g, b, a = 1) => {
        let k = i * 4
        if (z > depth[i] || z < -1 || z > 1 || a < 0.003) return
        depth[i] = z
        if (a < 1 && data[k + 3] === 255) {
          r = r * a + data[k] * (1 - a)
          g = g * a + data[k + 1] * (1 - a)
          b = b * a + data[k + 2] * (1 - a)
          a = 1
        }
        data[k] = r
        data[k + 1] = g
        data[k + 2] = b
        data[k + 3] = 255 * a
      }
      function line(ax, ay, az, bx, by, bz, grid = false) {
        let n = Math.min(3 * w, Math.ceil(Math.max(Math.abs(ax - bx), Math.abs(ay - by))))
        for (let j = 0; j <= n; j++) {
          let t = j / (n || 1),
            x = Math.floor(ax + (bx - ax) * t),
            y = Math.floor(ay + (by - ay) * t)
          if (x >= 0 && x < w && y >= 0 && y < h) {
            if (grid && data[(y * w + x) * 4 + 3]) continue
            if (grid)
              put(
                y * w + x,
                az + (bz - az) * t,
                115,
                122,
                143,
                0.24 * clamp(1 - Math.hypot(x / w - 0.5, y / h - 0.72) * 1.6),
              )
            else put(y * w + x, az + (bz - az) * t, 98, 80, 190)
          }
        }
      }
      // Project the ground helpers before the model.
      let floor = scene.children[1],
        shade = scene.children[2]
      if (floor.visible) {
        for (let a = -6; a <= 6; a += 0.5)
          for (let d = 0; d < 2; d++) {
            let prev
            for (let b = -7; b <= 7; b += 0.25) {
              let p = new T.Vector3(d ? a : b, floor.position.y, d ? b : a).applyMatrix4(vp)
              if (prev && p.z < 1 && prev.z < 1)
                line(
                  ((1 + prev.x) * w) / 2,
                  ((1 - prev.y) * h) / 2,
                  prev.z,
                  ((1 + p.x) * w) / 2,
                  ((1 - p.y) * h) / 2,
                  p.z,
                  true,
                )
              prev = p
            }
          }
      }
      const meshes = []
      scene.traverseVisible((o) => {
        if (o.isMesh || o.isPoints || (o.isLine && !o.isGridHelper)) meshes.push(o)
      })
      meshes.sort((a, b) =>
        a === shade
          ? -1
          : b === shade
            ? 1
            : Number(!!a.material.transparent) - Number(!!b.material.transparent),
      )
      function draw(obj, world) {
        const geo = obj.geometry,
          idx = geo.index?.array,
          { position: p, normal: n, uv, color } = geo.attributes
        if (!p) return
        const mx = new T.Matrix4().multiplyMatrices(vp, world),
          normalMat = new T.Matrix3().getNormalMatrix(world)
        let v = new T.Vector4(),
          normal = new T.Vector3(),
          values = new Float32Array(p.count * 9)
        if (obj.isSkinnedMesh) obj.skeleton.update()
        for (let i = 0, k = 0; i < p.count; i++, k += 9) {
          if (obj.isSkinnedMesh || obj.morphTargetInfluences) {
            obj.getVertexPosition(i, normal)
            v.set(normal.x, normal.y, normal.z, 1)
          } else v.set(p.getX(i), p.getY(i), p.getZ(i), 1)
          v.applyMatrix4(mx)
          values[k] = ((1 + v.x / v.w) * w) / 2
          values[k + 1] = ((1 - v.y / v.w) * h) / 2
          values[k + 2] = v.z / v.w
          values[k + 3] = 1 / v.w
          if (n) {
            normal.fromBufferAttribute(n, i).applyNormalMatrix(normalMat)
            values[k + 4] = normal.dot(key)
            values[k + 5] = Math.max(0, normal.dot(halfway))
            values[k + 6] = normal.y
            values[k + 7] = normal.x
            values[k + 8] = normal.z
          }
        }
        const a = values
        for (let group of Array.isArray(obj.material)
          ? geo.groups
          : [{ start: 0, count: idx?.length || p.count }]) {
          const mat = Array.isArray(obj.material) ? obj.material[group.materialIndex] : obj.material
          if (!mat?.visible) continue
          const col = (mat.color || new T.Color()).clone().convertLinearToSRGB(),
            map = mat.map,
            tex = image(map),
            metal = mat.metalness || 0,
            rough = mat.roughness ?? 0.5
          if (tex && map.matrixAutoUpdate) map.updateMatrix()
          const uvmat = map?.matrix.elements
          const step = obj.isPoints ? 1 : obj.isLine ? 2 : 3
          for (let j = group.start; j < group.start + group.count; j += step) {
            let i = (idx ? idx[j] : j) * 9,
              l = (idx ? idx[j + 1] : j + 1) * 9,
              m = (idx ? idx[j + 2] : j + 2) * 9
            let x = a[i],
              y = a[i + 1],
              X = a[l],
              Y = a[l + 1],
              u = a[m],
              v = a[m + 1]
            if (a[i + 3] <= 0) continue
            if (step === 1) {
              if (x >= 0 && y >= 0 && x < w && y < h)
                put(
                  (y | 0) * w + (x | 0),
                  a[i + 2],
                  255 * (color?.getX(i / 9) ?? col.r),
                  255 * (color?.getY(i / 9) ?? col.g),
                  255 * (color?.getZ(i / 9) ?? col.b),
                )
              continue
            }
            if (a[l + 3] <= 0) continue
            if (mat.wireframe || step === 2) {
              line(x, y, a[i + 2], X, Y, a[l + 2], false)
              if (step === 3) {
                line(X, Y, a[l + 2], u, v, a[m + 2])
                line(u, v, a[m + 2], x, y, a[i + 2])
              }
              continue
            }
            if (a[m + 3] <= 0) continue
            let area = (Y - v) * (x - u) + (u - X) * (y - v)
            if (Math.abs(area) < 0.0001 || (mat.side === 0 && area > 0 && world.determinant() > 0)) continue
            let x0 = Math.max(0, Math.floor(Math.min(x, X, u))),
              x1 = Math.min(w - 1, Math.ceil(Math.max(x, X, u))),
              y0 = Math.max(0, Math.floor(Math.min(y, Y, v))),
              y1 = Math.min(h - 1, Math.ceil(Math.max(y, Y, v)))
            let tx = 0,
              ty = 0,
              ux = 0,
              uy = 0,
              vx = 0,
              vy = 0
            if (tex && uv) {
              tx = uv.getX(i / 9)
              ty = uv.getY(i / 9)
              ux = uv.getX(l / 9)
              uy = uv.getY(l / 9)
              vx = uv.getX(m / 9)
              vy = uv.getY(m / 9)
            }
            for (let py = y0; py <= y1; py++)
              for (let px = x0; px <= x1; px++) {
                let A = ((Y - v) * (px + 0.5 - u) + (u - X) * (py + 0.5 - v)) / area,
                  B = ((v - y) * (px + 0.5 - u) + (x - u) * (py + 0.5 - v)) / area,
                  C = 1 - A - B
                if (A < -0.00001 || B < -0.00001 || C < -0.00001) continue
                const loc = py * w + px,
                  z = a[i + 2] * A + a[l + 2] * B + a[m + 2] * C
                if (z > depth[loc]) continue
                A *= a[i + 3]
                B *= a[l + 3]
                C *= a[m + 3]
                let norm = 1 / (A + B + C)
                A *= norm
                B *= norm
                C *= norm
                let r = col.r * 255,
                  g = col.g * 255,
                  b = col.b * 255,
                  alpha = mat.opacity
                if (tex && uv) {
                  let s = tx * A + ux * B + vx * C,
                    t = ty * A + uy * B + vy * C
                  let U = s * uvmat[0] + t * uvmat[3] + uvmat[6],
                    V = s * uvmat[1] + t * uvmat[4] + uvmat[7]
                  if (map.flipY) V = 1 - V
                  U = map.wrapS === T.RepeatWrapping ? U - Math.floor(U) : clamp(U)
                  V = map.wrapT === T.RepeatWrapping ? V - Math.floor(V) : clamp(V)
                  let q =
                    4 *
                    ((Math.min(tex.height - 1, V * tex.height) | 0) * tex.width +
                      (Math.min(tex.width - 1, U * tex.width) | 0))
                  r *= tex.data[q] / 255
                  g *= tex.data[q + 1] / 255
                  b *= tex.data[q + 2] / 255
                  alpha *= tex.data[q + 3] / 255
                }
                if (mat.vertexColors && color) {
                  r *= Math.sqrt(color.getX(i / 9) * A + color.getX(l / 9) * B + color.getX(m / 9) * C)
                  g *= Math.sqrt(color.getY(i / 9) * A + color.getY(l / 9) * B + color.getY(m / 9) * C)
                  b *= Math.sqrt(color.getZ(i / 9) * A + color.getZ(l / 9) * B + color.getZ(m / 9) * C)
                }
                if (n && !mat.isMeshBasicMaterial) {
                  const K = Math.max(0, a[i + 4] * A + a[l + 4] * B + a[m + 4] * C),
                    H = a[i + 5] * A + a[l + 5] * B + a[m + 5] * C,
                    N = a[i + 6] * A + a[l + 6] * B + a[m + 6] * C
                  const D = Math.abs(
                    (a[i + 7] * A + a[l + 7] * B + a[m + 7] * C) * eye.x +
                      N * eye.y +
                      (a[i + 8] * A + a[l + 8] * B + a[m + 8] * C) * eye.z,
                  )
                  const fill =
                      0.46 +
                      0.13 * scene.environmentIntensity +
                      0.19 * N +
                      metal * 0.19 * Math.sin(9 * N * D + 1),
                    direct = 0.24 * K * light.intensity
                  let spec =
                    (Math.pow(H, 9 / Math.max(0.035, rough * rough)) * (90 + 120 * metal) +
                      Math.pow(1 - clamp(D), 3) * (50 + 55 * metal)) *
                    Math.sqrt(ex)
                  let e = Math.sqrt(ex)
                  r = r * e * (fill + direct * light.color.r) + spec
                  g = g * e * (fill + direct * light.color.g) + spec
                  b = b * e * (fill + direct * light.color.b) + spec * 1.05
                }
                put(loc, z, r, g, b, alpha)
              }
          }
        }
      }
      for (let obj of meshes) {
        if (obj === floor) continue
        if (obj.isInstancedMesh) {
          let m = new T.Matrix4()
          for (let i = 0; i < obj.count; i++) {
            obj.getMatrixAt(i, m)
            draw(obj, m.premultiply(obj.matrixWorld))
          }
        } else draw(obj, obj.matrixWorld)
      }
      out.putImageData(pix, 0, 0)
      ctx.drawImage(target, 0, 0, canvas.width, canvas.height)
    },
  }
}
