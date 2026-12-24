# Orizzonte Libero — Alpine Off-Road 3D SUV Driving Simulator

A high-fidelity, browser-based WebGL 2 open-world Alpine off-road driving simulator built with **Three.js**, **TypeScript**, **Rapier3D**, custom **GLSL shaders**, **Web Audio API**, and a **Colab GPU (`Hunyuan3D-2` + Blender 4.2 LTS)** asset pipeline.

## Rendering & Visual Pipeline (WebGL 2 / Custom GLSL)
- **World-Space GLSL Terrain Splatting**: Zero repeating tile seams — blends lush Alpine moss/meadow greens, dry golden grass, stratified Dolomites limestone cliffs, damp river-pebble shorelines, muddy trail shoulders, and high-altitude snowcaps above 145 m.
- **Custom GLSL Alpine Lake Water**: Multi-directional capillary wave normals, Schlick Fresnel sky/horizon reflections, sun glitter specular lobe, and matching exponential atmospheric fog.
- **Golden-Hour Atmosphere & Shadows**: Warm low sun key light vs cool Alpine sky shadow fill, texel-snapped PCFSoft shadows, ACES Filmic tone mapping, wet-road specular sheen in rain, and crisp `UnrealBloomPass` highlights.
- **Environment & Living Foliage**: 6-tier drooping vertex-AO Alpine spruce forests, cypress groves, embedded stratified boulders, swaying wind-shader grass tufts, Alpine reflector bollards, timber-and-stone Basecamp Lodge, Fuel Outpost, and Trailhead Arch.
- **Soft GPU Dust & Spray Plumes**: Custom GLSL alpha-feathered `THREE.Points` particle system emitting earthy dirt/gravel plumes, grass dust, alpine snow spray, and asphalt tire smoke.

## Pure Alpine Off-Road World (16 km² Streamed)
- **Lake Orizzonte** & waterfront shoreline
- **Basecamp Timber Lodge** & **Fuel Outpost** (interactive refueling)
- **Ponte del Lago** elevated concrete viaduct bridge spanning Lake Orizzonte
- **Passo delle Aquile** winding mountain pass & 6-gate **Summit Hillclimb Challenge** (live timer & best time saved in `localStorage`)
- **Galleria Aquila** vaulted rock mountain tunnel with warm interior lights
- **Forest, Ridge & Lakeshore Dirt Trails** with solid Rapier3D trunk, boulder, pole, and sign colliders in active physics chunks

## Featured Vehicles
1. **Lexus LX 600 Ultra Luxury (J310)** — 2,580 kg Hydraulic AHC suspension (`+0.12 m` lift), 3.5L Twin-Turbo V6 synthesis, tighter turning radius, Tazuna digital gauge + 12.3" daylight nav screen.
2. **2025 Cadillac Escalade Sport Platinum** — 2,720 kg Air Ride suspension (`+0.12 m` lift), 6.2L V8 synthesis, 55" curved OLED cockpit display.

> Bundled GLBs in `public/assets/vehicles/` are the curved, multi-view PBR-painted **NVIDIA L4 GPU `Hunyuan3D-2` + Blender 4.2 LTS** rigged models (`lx600_lod0.glb` 338 KB, `escalade_lod0.glb` 330 KB, OptiX RT-core preview verified, SHA-256 verified).

## Controls
- `W / S` or `↑ / ↓`: Accelerate / Brake & Reverse
- `A / D` or `← / →`: Steer
- `H`: Toggle AHC / Air Ride Off-Road Lift (`+0.12 m`)
- `G`: Toggle 4WD Low-Range Center Diff Lock
- `Space`: Handbrake
- `C`: Switch Camera (Chase / Cockpit / Hood / Free Drone)
- `L`: Cycle Headlights (Off / Low / High Beam)
- `Q / E / X`: Left Indicator / Right Indicator / Hazard Lights
- `F`: Open / Close Front Doors
- `M`: Fold / Unfold Side Mirrors
- `R`: Reset Vehicle to Nearest Road
- `T`: Cycle Weather & Time of Day
- `P`: Toggle Performance Profiler HUD
- `Esc`: Pause Menu, Fast-Travel Landmarks & Restart Summit Hillclimb

## Running Locally
```bash
npm install
npm run dev
```
Production build:
```bash
npm run build
```

## Colab A100 GPU SUV Pipeline
- `scripts/colab/finish_lx600_a100.py` — One-command `Hunyuan3D-2` shape reuse/regeneration, Taubin curve fairing, multi-view 2K PBR texture painting, and Blender 4.2 rigging call
- `scripts/colab/gpu_reconstruct_hunyuan3d.py` — Standalone DiT shape + paint reconstruction script
- `scripts/colab/blender_rig_ai_suv.py` — Auto-align, wheel-well carving, spinning 3D wheels/calipers/arms, flush lights, interior cockpit fit, Draco+WebP LOD0/LOD1 export, and Cycles studio previews
