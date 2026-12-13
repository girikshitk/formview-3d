import * as T from 'three'
import { gunzipSync } from 'fflate'
import { decompress } from 'fzstd'

// Parse the file's own SDNA field table. Never evaluate embedded scripts or drivers.
export function decode(buffer) {
  let bytes = new Uint8Array(buffer)
  if (bytes[0] === 31) bytes = gunzipSync(bytes)
  else if (bytes[0] === 40) bytes = decompress(bytes)
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.length),
    decoder = new TextDecoder()
  function str(o, n) {
    let end = o
    while (end < o + n && end < bytes.length && bytes[end]) end++
    return decoder.decode(bytes.subarray(o, end))
  }
  const wide = str(7, 2) === '17'
  if (str(0, 7) !== 'BLENDER' || (!wide && str(7, 2) !== '-v'))
    throw Error('Expected a 64-bit Blender file. Try exporting a GLB.')
  const int = (o) => d.getInt32(o, true),
    float = (o) => d.getFloat32(o, true),
    ptr = (o) => d.getBigUint64(o, true)
  let blocks = new Map(),
    all = [],
    start = wide ? 17 : 12
  for (let i = start; i + 23 < bytes.length; ) {
    const code = str(i, 4)
    if (code === 'ENDB') break
    let size = wide ? Number(ptr(i + 16)) : int(i + 4),
      pos = i + (wide ? 32 : 24),
      addr = ptr(i + 8)
    if (size < 0 || pos + size > bytes.length) throw Error('Invalid Blender block size.')
    const b = { code, size, pos, addr, type: int(i + (wide ? 4 : 16)), count: int(i + (wide ? 24 : 20)) }
    blocks.set(addr, b)
    all.push(b)
    i = pos + size
  }
  let dna = all.find((b) => b.code === 'DNA1')
  if (!dna) throw Error('Blender structure table missing.')
  let p = dna.pos + 4
  const align = () => (p = dna.pos + Math.ceil((p - dna.pos) / 4) * 4)
  const short = () => {
    p += 2
    return d.getUint16(p - 2, true)
  }
  function strings() {
    let count = int(p + 4)
    p += 8
    if (count < 1 || count > 100000) throw Error('Invalid structure table.')
    let list = []
    for (let i = 0; i < count; i++) {
      let name = str(p, 4096)
      list.push(name)
      p += name.length + 1
    }
    align()
    return list
  }
  const names = strings(),
    types = strings()
  p += 4
  const sizes = types.map(short)
  align()
  const structs = [],
    byName = new Map(),
    n = int(p + 4)
  p += 8
  for (let i = 0; i < n; i++) {
    let id = short(),
      fields = new Map(),
      length = short(),
      offset = 0
    const struct = { name: types[id], size: sizes[id], fields }
    structs.push(struct)
    byName.set(struct.name, struct)
    for (let j = 0; j < length; j++) {
      const t = short(),
        label = names[short()],
        pointer = label.includes('*'),
        name = label.replace(/[()*]/g, '').split('[')[0]
      let count = 1
      for (let m of label.matchAll(/\[(\d+)\]/g)) count *= Number(m[1])
      const size = (pointer ? 8 : sizes[t]) * count
      fields.set(name, { offset, pointer, type: types[t], size, count })
      offset += size
    }
  }
  blocks.delete(0n)
  function record(b, index = 0, type = structs[b?.type], pos = b?.pos) {
    if (!b || !type || index < 0 || index * type.size >= b.size) return null
    let base = pos + index * type.size
    const get = (name, k = 0) => {
      let f = type.fields.get(name)
      if (!f || k >= f.count) return
      let a = base + f.offset + (k * f.size) / f.count
      if (f.pointer) return blocks.get(ptr(a))
      if (f.type === 'char' && f.count > 1) return str(a, f.size)
      if (byName.has(f.type)) return record(b, 0, byName.get(f.type), a)
      if (f.type === 'float') return float(a)
      return f.size / f.count === 1 ? bytes[a] : f.size / f.count === 2 ? d.getInt16(a, true) : int(a)
    }
    return {
      get,
      base,
      type: type.name,
      has: (key) => type.fields.has(key),
      sub: (name, i) => record(get(name), i),
    }
  }
  function list(pair) {
    let b = pair?.get('first'),
      seen = new Set(),
      items = []
    while (b && !seen.has(b)) {
      seen.add(b)
      let o = record(b)
      if (!o) break
      items.push(o)
      b = o.get('next')
    }
    return items
  }
  return { all, byName, record, ptr, blocks, int, float, list, bytes }
}
export async function fromBlend(buffer, manager, warn) {
  const { all, blocks, record, ptr, int, float, list, bytes } = decode(buffer)
  const root = new T.Group(),
    materials = new Map(),
    texLoader = new T.TextureLoader(manager),
    loads = [],
    geometries = new Map()
  const getVec = (o, k, n = 3) => Array.from({ length: n }, (_, i) => o.get(k, i))
  const neutral = new T.MeshStandardMaterial({ name: 'Default', color: 0xbfc2cc, side: T.DoubleSide })
  function material(block) {
    if (!block) return neutral
    if (materials.has(block)) return materials.get(block)
    const m = record(block),
      tree = m.sub('nodetree'),
      nodes = list(tree?.get('nodes')),
      node = nodes.find((n) => n.get('idname') === 'ShaderNodeBsdfPrincipled')
    const sockets = list(node?.get('inputs')),
      socket = (name) => sockets.find((i) => i.get('name') === name),
      val = (name) => socket(name)?.sub('default_value')
    const rgba = val('Base Color'),
      color = rgba ? getVec(rgba, 'value') : ['r', 'g', 'b'].map((x) => m.get(x) ?? 0.7)
    let mat = new T.MeshStandardMaterial({
      side: T.DoubleSide,
      name: m.get('id').get('name').slice(2),
      color: new T.Color(...color),
      metalness: val('Metallic')?.get('value') ?? m.get('metallic') ?? 0,
      roughness: val('Roughness')?.get('value') ?? m.get('roughness') ?? 0.5,
    })
    mat.opacity = val('Alpha')?.get('value') ?? 1
    mat.transparent = mat.opacity < 1
    materials.set(block, mat)
    const linked = (s) => s?.sub('link')?.sub('fromnode')
    for (let [input, key] of [
      ['Base Color', 'map'],
      ['Normal', 'normalMap'],
      ['Roughness', 'roughnessMap'],
      ['Metallic', 'metalnessMap'],
      ['Emission Color', 'emissiveMap'],
    ]) {
      let source = linked(socket(input))
      if (source?.get('idname') === 'ShaderNodeNormalMap')
        source = linked(list(source.get('inputs')).find((i) => i.get('name') === 'Color'))
      if (source?.get('idname') !== 'ShaderNodeTexImage') continue
      const image = source.sub('id'),
        packed = list(image?.get('packedfiles'))[0]?.sub('packedfile') || image?.sub('packedfile'),
        data = packed?.get('data')
      let url = image?.get('filepath') || image?.get('name')
      if (data) url = URL.createObjectURL(new Blob([bytes.subarray(data.pos, data.pos + packed.get('size'))]))
      if (!url) continue
      loads.push(
        texLoader
          .loadAsync(url)
          .then((tex) => {
            if (key === 'map' || key === 'emissiveMap') {
              tex.colorSpace = T.SRGBColorSpace
              mat[key === 'map' ? 'color' : 'emissive'].set(0xffffff)
            }
            if (key === 'roughnessMap') mat.roughness = 1
            if (key === 'metalnessMap') mat.metalness = 1
            mat[key] = tex
          })
          .catch(() => warn('An image used by ' + mat.name + ' could not be read.'))
          .finally(() => {
            if (data) URL.revokeObjectURL(url)
          }),
      )
    }
    return mat
  }
  function attributes(data) {
    let attrs = new Map()
    if (!data) return attrs
    const layers = data.get('layers')
    for (let i = 0; i < Math.min(layers?.count || 0, data.get('totlayer')); i++) {
      const l = record(layers, i),
        b = l.get('data')
      if (b) attrs.set(l.get('name') || l.get('type'), { ...b, kind: l.get('type') })
    }
    return attrs
  }
  function meshData(block) {
    if (geometries.has(block)) return geometries.get(block)
    let mesh = record(block),
      v = attributes(mesh.get('vdata') || mesh.get('vert_data')),
      c = attributes(mesh.get('ldata') || mesh.get('corner_data')),
      f = attributes(mesh.get('pdata') || mesh.get('face_data'))
    let pos = v.get('position'),
      corner = c.get('.corner_vert'),
      offset = mesh.get('poly_offset_indices') || mesh.get('face_offset_indices')
    let mi = f.get('material_index'),
      uv = [...c.values()].find((l) => l.kind === 49 || l.kind === 16),
      sharp = f.get('sharp_face')
    const legacyV = mesh.get('mvert') || v.get(0),
      legacyC = mesh.get('mloop') || c.get(26),
      legacyF = mesh.get('mpoly') || f.get(25)
    if (!(pos || legacyV) || !(corner || legacyC) || !(offset || legacyF)) return
    const count = mesh.get('totpoly') || mesh.get('faces_num'),
      verts = mesh.get('totvert') || mesh.get('verts_num')
    if (!count || count > 1e7 || !verts || verts > 2e7) return
    let positions = new Float32Array(verts * 3)
    for (let i = 0; i < verts; i++)
      for (let j = 0; j < 3; j++)
        positions[i * 3 + j] = pos ? float(pos.pos + i * 12 + j * 4) : record(legacyV, i).get('co', j)
    const index = (i) => (corner ? int(corner.pos + 4 * i) : record(legacyC, i).get('v'))
    const geometry = new T.BufferGeometry(),
      indices = [],
      uvs = [],
      smooth = []
    let last = -1
    for (let face = 0; face < count; face++) {
      let poly = !offset && record(legacyF, face)
      const start = offset ? int(offset.pos + face * 4) : poly.get('loopstart'),
        end = offset ? int(offset.pos + face * 4 + 4) : start + poly.get('totloop')
      if (end - start < 3 || start < 0 || end > (corner ? corner.size / 4 : legacyC.count)) continue
      const mat = mi ? int(mi.pos + face * 4) : poly ? poly.get('mat_nr') : 0
      const flat = sharp ? bytes[sharp.pos + face] : poly ? !(poly.get('flag') & 1) : false
      if (mat !== last) {
        geometry.addGroup(indices.length, 0, mat)
        last = mat
      }
      let tri = [[0, 1, 2]]
      if (end - start === 4) tri.push([0, 2, 3])
      if (end - start > 4) {
        const faceVerts = Array.from({ length: end - start }, (_, j) =>
          new T.Vector3().fromArray(positions, index(start + j) * 3),
        )
        const normal = new T.Vector3()
        faceVerts.forEach((p, j) =>
          normal.add(new T.Vector3().crossVectors(p, faceVerts[(j + 1) % faceVerts.length])),
        )
        let skip = normal.toArray().map(Math.abs)
        skip = skip.indexOf(Math.max(...skip))
        tri = T.ShapeUtils.triangulateShape(
          faceVerts.map((p) => new T.Vector2(p.getComponent((skip + 1) % 3), p.getComponent((skip + 2) % 3))),
          [],
        )
      }
      for (let corners of tri)
        for (let k of corners) {
          let j = start + k
          indices.push(index(j))
          geometry.groups.at(-1).count++
          smooth.push(!flat)
          if (uv) {
            let a = uv.pos + j * (uv.kind === 16 ? 12 : 8)
            uvs.push(float(a), float(a + 4))
          }
        }
    }
    if (!indices.length) return
    geometry.setAttribute('position', new T.BufferAttribute(positions, 3))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    let final = geometry.toNonIndexed(),
      norm = final.attributes.normal
    let flat = norm.clone()
    final.computeVertexNormals()
    for (let i = 0; i < smooth.length; i++) if (smooth[i]) norm.copyAt(i, flat, i)
    if (uvs.length) final.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
    let slots = mesh.get('mat'),
      mats = []
    for (let i = 0; i < Math.min(mesh.get('totcol') || 0, (slots?.size || 0) / 8); i++)
      mats.push(material(blocks.get(ptr(slots.pos + 8 * i))))
    if (!mats.length) mats.push(neutral)
    final.groups.forEach((g) => {
      if (!mats[g.materialIndex]) g.materialIndex = 0
    })
    const result = { geo: final, mats }
    geometries.set(block, result)
    return result
  }
  const records = new Map()
  for (let block of all.filter((b) => b.code === 'OB')) {
    const ob = record(block),
      data = ob.get('data'),
      mesh = data?.code === 'ME' && meshData(data)
    let obj = mesh ? new T.Mesh(mesh.geo, mesh.mats) : new T.Group()
    obj.name = ob.get('id').get('name').slice(2)
    obj.position.fromArray(getVec(ob, 'loc'))
    obj.scale.fromArray(getVec(ob, ob.has('size') ? 'size' : 'scale'))
    let mode = ob.get('rotmode')
    if (mode === 0) {
      let [w, x, y, z] = getVec(ob, 'quat', 4)
      obj.quaternion.set(x, y, z, w)
    } else if (mode === -1)
      obj.quaternion.setFromAxisAngle(new T.Vector3(...getVec(ob, 'rotAxis')), ob.get('rotAngle'))
    else
      obj.rotation.set(
        ...getVec(ob, 'rot'),
        ['', 'XYZ', 'XZY', 'YXZ', 'YZX', 'ZXY', 'ZYX'][mode]?.split('').reverse().join('') || 'ZYX',
      )
    records.set(block, { ob, obj })
  }
  for (let { ob, obj } of records.values()) {
    let parent = records.get(ob.get('parent'))?.obj
    if (parent && parent !== obj) {
      let p = parent
      while (p && p !== obj) p = p.parent
      if (p) continue
      if (ob.has('parentinv')) obj.applyMatrix4(new T.Matrix4().fromArray(getVec(ob, 'parentinv', 16)))
      parent.add(obj)
    } else root.add(obj)
  }
  root.rotation.x = -Math.PI / 2
  if (!geometries.size)
    throw Error(
      'No compatible mesh data. Convert curves to meshes, apply modifiers and export a GLB in Blender.',
    )
  await Promise.all(loads)
  warn(
    'Blender preview uses saved meshes and basic materials. Modifiers, simulations and complex shaders need a baked GLB.',
  )
  return root
}
