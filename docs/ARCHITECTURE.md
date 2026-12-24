# Orizzonte Libero — Technical Architecture & Development Roadmap

## 1. Studio Vision
**Orizzonte Libero** (*Free Horizon*) is a browser-based, WebGL 2 open-world 3D luxury SUV driving simulator featuring two bespoke, distinct flagship vehicles:
1. **2025 Cadillac Escalade V-Series / Sport Platinum** (5.382 m L × 2.059 m W × 1.948 m H, 2,720 kg, 6.2L V8, Air Ride Adaptive Suspension, 55-inch pillar-to-pillar curved OLED interior)
2. **Lexus LX 600 Ultra Luxury (J310)** (5.100 m L × 1.990 m W × 1.895 m H, 2,580 kg, 3.5L Twin-Turbo V6, Hydraulic AHC / Double-Wishbone + 4-Link Suspension, Tazuna Dual-Screen Cockpit)

## 2. Offline Asset Pipeline (Google Colab A100 + Blender 4.0 + Google Drive)
- **Compute Host**: Connected Google Colab MCP runtime (`NVIDIA A100-SXM4-80GB`, 12 vCPU, 167 GB RAM) running headless **Blender 4.0.2**.
- **Asset Generation**: Procedural `bpy` Python scripts generate real multi-part NURBS/B-Mesh automotive bodywork, sculpted grilles, badges, headlights/taillights, modeled cabins (dashboards, seats, steering wheels, consoles, mirrors, pillars), 3D wheels/tires/brake discs/calipers/suspension arms, and open-world architectural & foliage assets.
- **Optimization**: Multi-LOD decimation (`LOD0`, `LOD1`), UV unwrapping, Cycles/procedural PBR baking, WebP textures, and Draco-compressed glTF 2.0 (`.glb`) export.
- **Delivery**: Exported offline to `public/assets/` so the runtime web app has zero runtime dependency on Colab.

## 3. Runtime Performance Budget
| Metric | Low | Medium | High | Ultra |
|---|---|---|---|---|
| Pixel Ratio | 0.75× | 1.0× | 1.25× (capped DPR) | Native DPR (up to 2.0×) |
| Shadow Map | 1024² Basic | 2048² PCF | 2048² PCFSoft | 4096² PCFSoft |
| Active Chunk Radius | 2 chunks (1.2 km) | 3 chunks (1.8 km) | 4 chunks (2.3 km) | 5 chunks (2.8 km) |
| Vegetation Density | 35% | 65% | 85% | 100% |
| Reflections / Post-FX | Env IBL only | Env IBL + Bloom | Env IBL + Bloom + Vignette | Env IBL + Live Env Probe + Bloom |
| Target Draw Calls | < 100 | < 140 | < 180 | < 220 |
| Target Frame Rate | 60 FPS | 60 FPS | 60 FPS | 60 FPS |

## 4. Milestones
1. **Milestone 1**: Project scaffolding, WebGL 2 PBR render pipeline, Rapier3D raycast vehicle physics, camera suite, base terrain & verification.
2. **Milestone 2**: Colab Blender 4.0 sculpt & GLB export of Cadillac Escalade & Lexus LX 600 (exteriors + full interiors + wheels/suspension + LODs), vehicle switcher & distinct physics tuning.
3. **Milestone 3**: 4 km × 4 km multi-biome open world (Alpine mountain pass, lakeside highway, viaduct bridge, mountain tunnel, urban town plaza, residential hillside villas, forests, countryside, fuel station, parking bays) with chunk streaming & `InstancedMesh` LODs.
4. **Milestone 4**: Dynamic sky/time-of-day, weather states, shadows, reflections, atmospheric fog, procedural Web Audio API engine/tire/brake/collision/ambient synthesis.
5. **Milestone 5**: Premium UI (Main menu, 3D vehicle showroom selector, HUD speedo/RPM/gear/fuel/minimap, vehicle interactions, pause & settings menus, fullscreen & gamepad support).
6. **Milestone 6**: Performance profiling, allocation & draw-call audit, Low/Medium/High/Ultra presets, zero-error browser verification, production build, and GitHub push.
