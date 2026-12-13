# Formview

[Open Formview](https://girikshitk.github.io/formview-3d/)

A browser-based 3D viewer with an original procedural rangefinder camera. Drop files into the viewport or choose **Open model**. Use the adjacent menu to load a folder or return to the sample. The app serves its own code, fonts and decoders. Model files are processed locally without a conversion server.

## Imports

| Format | What to include |
| --- | --- |
| GLB or glTF 2.0 | Embedded images, or the model plus all referenced buffers and textures. Three.js provides PBR materials, skinning and animation. Draco, Meshopt and KTX2 decoders ship with the viewer. |
| BLEND | Experimental 64-bit mesh preview. Reads SDNA, positions, face offsets, UVs, transforms, material slots and common directly connected Principled BSDF images. Tested with Blender 4.3.2, including Zstandard-compressed and packed images. Other versions may use different structures. |
| STL | ASCII or binary. Uncolored geometry uses a neutral surface. |
| OBJ | Add MTL and referenced images. Preserve folder structure when names repeat. |
| FBX, PLY, DAE, 3MF, 3DS, USD, USDA, USDC, USDZ | Three.js loaders. Geometry, materials and animation support depend on the format and exporter. |
| ZIP | One or more supported models and their local resources. Select a model when prompted. |

Select up to 512 MiB and 4,096 files. Use trusted model files. Browser memory, decompression and graphics limits may constrain complex scenes. Network texture references must be supplied locally.

## Material fidelity

For the closest match, apply modifiers, bake procedural materials to image textures and export a GLB with the maps embedded. Blender preview reads mesh datablocks without running Blender, scripts, modifiers, drivers, simulations, collection visibility or general node graphs. It can include hidden meshes. Lighting, tone mapping and renderer differences affect appearance. The app uses WebGL 2 when available. A CPU fallback handles basic textured triangles and vertex colors with approximate lighting, reduced performance and limited support for special shaders and compressed textures.

## Controls

Drag to orbit, Shift + drag to pan, scroll or pinch to zoom. Click an axis for an aligned view. Use F for fit, R for auto-rotation, G for the grid and 1–3 for material, solid and wireframe views. Pick the checkerboard background and disable the grid and contact shadow for a transparent PNG cutout. Click the filename for resource warnings.

## Development and publishing

Use Node 22.12+ and run `npm ci`, `npm run build`, then `npm run dev`. Edit `src/` and rebuild to update `docs/`. GitHub Pages serves the committed `docs/` directory on main. No API keys or backend are needed.

Dependency notices are in [licenses.txt](docs/licenses.txt). The Draco and Basis Universal decoders use [Apache 2.0](docs/apache.txt).
