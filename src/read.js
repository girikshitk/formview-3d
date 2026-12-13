import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { STLLoader } from 'three/addons/loaders/STLLoader.js'
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js'
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js'
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js'
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js'
import { ColladaLoader } from 'three/addons/loaders/ColladaLoader.js'
import { ThreeMFLoader } from 'three/addons/loaders/3MFLoader.js'
import { TDSLoader } from 'three/addons/loaders/TDSLoader.js'
import { USDLoader } from 'three/addons/loaders/USDLoader.js'
import { TGALoader } from 'three/addons/loaders/TGALoader.js'
import { unzipSync } from 'fflate'
import { fromBlend } from './blend.js'
const ext = (name) => name.toLowerCase().split('.').pop(),
  base = (s) => s.split('/').pop()
const model = /\.(glb|gltf|blend|stl|ply|fbx|obj|dae|3mf|3ds|usdz|usd|usda|usdc)$/i
const decode = (s) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}
function normalize(s) {
  let path = []
  for (let segment of decode(s).replaceAll('\\', '/').split('/')) {
    if (!segment || segment === '.') continue
    if (segment === '..') path.pop()
    else path.push(segment)
  }
  return path.join('/')
}
const max = 512 * 1024 ** 2
let draco, ktx
export async function read(input, renderer, choose) {
  let files = new Map(),
    total = 0,
    urls = new Map(),
    notes = new Set(),
    warn = (s) => notes.add(s)
  function register(path, file) {
    total += file.size
    if (total > max || files.size >= 4096) throw Error('Please select up to 512 MB and 4,096 files at once.')
    path = normalize(path)
    if (path && !path.includes('__MACOSX/') && !base(path).startsWith('.')) files.set(path, file)
  }
  for (let f of input) {
    if (ext(f.name) === 'zip') {
      let uncompressed = 0,
        entries = 0
      let bundle = unzipSync(new Uint8Array(await f.arrayBuffer()), {
        filter(e) {
          if (e.name.endsWith('/')) return false
          uncompressed += e.originalSize
          if (uncompressed > max || ++entries > 4096) throw Error('ZIP exceeds the 512 MB import limit.')
          return true
        },
      })
      for (let [path, data] of Object.entries(bundle)) register(path, new File([data], base(path)))
    } else register(f.localPath || f.webkitRelativePath || f.name, f)
  }
  const paths = [...files.keys()],
    models = paths.filter((p) => model.test(p))
  if (!models.length)
    throw Error('Choose a GLB, glTF, STL, BLEND, OBJ, FBX, PLY, DAE, 3MF, 3DS or USD model.')
  const path = models.length === 1 ? models[0] : models[await choose(models)]
  if (!path) return
  const file = files.get(path),
    format = ext(path),
    folder = path.slice(0, path.length - base(path).length)
  function find(name) {
    const relative = normalize(folder + name),
      absolute = normalize(name)
    if (files.has(relative)) return relative
    if (files.has(absolute)) return absolute
    const target = base(absolute).toLowerCase(),
      matches = paths.filter((p) => base(p).toLowerCase() === target)
    if (matches.length === 1) return matches[0]
  }
  const manager = new T.LoadingManager()
  manager.setURLModifier((request) => {
    if (/^(data|blob):/i.test(request)) return request
    const path = find(request)
    if (!path) {
      warn(
        'Missing resource “' +
          base(request).slice(0, 100) +
          '”. Include the model and its supporting files together.',
      )
      return 'data:application/octet-stream;base64,'
    }
    if (!urls.has(path)) urls.set(path, URL.createObjectURL(files.get(path)))
    return urls.get(path)
  })
  manager.addHandler(/\.tga$/i, new TGALoader(manager))
  manager.onError = () => warn('Some textures could not be decoded. Check file names and image formats.')
  let done = new Promise((resolve) => (manager.onLoad = resolve))
  manager.itemStart('model')
  let obj
  try {
    let bytes = await file.arrayBuffer()
    if (!(bytes instanceof ArrayBuffer)) bytes = new Uint8Array(new Uint8Array(bytes)).buffer
    const text = () => new TextDecoder().decode(bytes)
    if (format === 'glb' || format === 'gltf') {
      const loader = new GLTFLoader(manager)
      draco ??= new DRACOLoader().setDecoderPath('./')
      loader.setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder)
      if (!renderer.software) {
        ktx ??= new KTX2Loader().setTranscoderPath('./').detectSupport(renderer)
        loader.setKTX2Loader(ktx)
      }
      const data = await loader.parseAsync(bytes, '')
      obj = data.scene || data.scenes[0]
      obj.animations = data.animations
    } else if (format === 'stl' || format === 'ply') {
      const geo = format === 'stl' ? new STLLoader().parse(bytes) : new PLYLoader().parse(bytes)
      const colors = !!geo.attributes.color
      if (format === 'ply' && !geo.index && !geo.attributes.normal) {
        geo.computeBoundingSphere()
        obj = new T.Points(
          geo,
          new T.PointsMaterial({ size: geo.boundingSphere.radius * 0.009, vertexColors: colors }),
        )
      } else {
        if (!geo.attributes.normal) geo.computeVertexNormals()
        obj = new T.Mesh(
          geo,
          new T.MeshStandardMaterial({
            name: colors ? 'Vertex colors' : 'Neutral surface',
            color: colors ? 0xffffff : 0xb9bfca,
            roughness: 0.62,
            vertexColors: colors,
            side: T.DoubleSide,
          }),
        )
      }
      if (format === 'stl') {
        obj.rotation.x = -Math.PI / 2
        if (!colors) warn('This STL contains geometry only. A neutral surface is shown.')
      }
    } else if (format === 'blend') obj = await fromBlend(bytes, manager, warn)
    else if (format === 'obj') {
      const loader = new OBJLoader(manager),
        content = text(),
        libs = [...content.matchAll(/^\s*mtllib\s+(.+?)\s*$/gim)].map((m) => m[1])
      const sources = libs.length ? libs : paths.filter((p) => ext(p) === 'mtl')
      let materials
      for (let name of sources) {
        const mtl = find(name)
        if (!mtl) {
          warn('Missing ' + name + '. Include the MTL file and textures alongside this OBJ.')
          continue
        }
        let lib = new MTLLoader(manager).parse(
          await files.get(mtl).text(),
          mtl.slice(0, mtl.length - base(mtl).length),
        )
        lib.preload()
        if (materials) Object.assign(materials.materials, lib.materials)
        else materials = lib
      }
      if (materials) loader.setMaterials(materials)
      obj = loader.parse(content)
    } else if (format === 'fbx') obj = new FBXLoader(manager).parse(bytes, '')
    else if (format === 'dae') {
      let data = new ColladaLoader(manager).parse(text(), '')
      obj = data.scene
    } else if (format === '3mf') {
      obj = new ThreeMFLoader(manager).parse(bytes)
      obj.rotation.x = -Math.PI / 2
    } else if (format === '3ds') obj = new TDSLoader(manager).parse(bytes, '')
    else obj = new USDLoader(manager).parse(bytes)
    manager.itemEnd('model')
    await done
    if (!obj) throw Error('The file has no supported scene.')
    return [obj, base(path), file.size, [...notes]]
  } catch (e) {
    throw Error([...notes][0] || e.message)
  } finally {
    for (const url of urls.values()) URL.revokeObjectURL(url)
  }
}
