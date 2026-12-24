# Orizzonte Libero — Open-World 3D Luxury SUV Driving Simulator

A high-fidelity, browser-based WebGL 2 open-world 3D driving simulator built with **Three.js**, **TypeScript**, **Rapier3D**, **Web Audio API**, and **Blender 4.2 LTS** (executed via Google Colab GPU).

## Featured Vehicles (Sculpted in Blender 4.2 LTS + Draco GLB)
1. **2025 Cadillac Escalade Sport Platinum** (`escalade_lod0.glb` — 37,964 tris, LOD1 — 18,084 tris)
   - Sculpted upright silhouette, chrome-framed 3D shield mesh grille, multi-color Cadillac crest, stacked vertical LED blade headlights & towering full-height vertical rear LED blades, quad chrome exhausts, 24" turbine wheels with red Brembo calipers & forged suspension arms.
   - Full 3-row cabin featuring the signature **55-inch pillar-to-pillar curved OLED display** with live speed, RPM, gear & navigation UI.
   - 2,720 kg Air Ride Adaptive Suspension physics & 6.2L V8 procedural exhaust synthesis.
2. **Lexus LX 600 Ultra Luxury (J310)** (`lx600_lod0.glb` — 49,232 tris, LOD1 — 22,280 tris)
   - Sculpted clamshell hood with wide center valley scoop, 7-bar frameless floating-bar Lexus Spindle Grille & circular 'L' emblem, Triple-Beam LED headlights with L-arrowhead DRLs, continuous bright chrome D-pillar diamond `<` kink, full-width crimson rear L-blade LED light bar, spaced chrome `L E X U S` wordmark, brushed-silver rear skid diffuser, and 22" forged twin-spoke wheels with silver calipers.
   - Full **Tazuna Cockpit** featuring hooded circular digital gauge cluster, floating 12.3" daylight navigation widescreen with rotary knob, 7" lower climate/Multi-Terrain display, vertical vents, knurled dials, T-shifter, cream semi-aniline seats & Lexus V-spoke steering wheel with paddle shifters.
   - 2,580 kg Active Height Control (AHC) physics, tighter turning radius & 3.5L Twin-Turbo V6 synthesis with subtle turbo spool.

## Open World (`Orizzonte Libero` — 16 km² Streamed Alpine-Mediterranean World)
- **Lake Orizzonte** & waterfront promenade
- **Centro Orizzonte** urban town plaza, glass boutique showroom & interactive **Fuel Station**
- **Ponte del Lago** elevated concrete viaduct bridge spanning Lake Orizzonte
- **Passo delle Aquile** winding Alpine mountain switchback pass & snow-capped peaks
- **Galleria Aquila** vaulted rock mountain tunnel with warm interior ceiling lights
- **Collina Residenziale** hillside neighborhood with Blender-sculpted Italian villas
- **Val Verde** rolling countryside, Alpine pine & Mediterranean cypress forests (`InstancedMesh` + chunk streaming)

## Controls
- `W / S` or `↑ / ↓`: Accelerate / Brake & Reverse
- `A / D` or `← / →`: Steer
- `Space`: Handbrake
- `C`: Switch Camera (Chase / Cockpit / Hood / Free Drone)
- `L`: Cycle Headlights (Off / Low / High Beam)
- `Q / E / X`: Left Indicator / Right Indicator / Hazard Lights
- `F`: Open / Close Front Doors
- `M`: Fold / Unfold Side Mirrors
- `R`: Reset Vehicle to Nearest Road
- `T`: Cycle Weather & Time of Day
- `P`: Toggle Performance Profiler HUD
- `Esc`: Pause Menu & Fast-Travel Landmarks
- **Gamepad API**: Full analog steering, triggers, camera orbit & button shortcuts supported.

## Running Locally
```bash
npm install
npm run dev
```
Production build:
```bash
npm run build
```

## Offline Colab Blender Asset Pipeline
All reproducible Blender 4.2 LTS CAD sculpting & Draco export scripts are stored in `scripts/colab/`:
- `scripts/colab/blender_auto_lib.py`
- `scripts/colab/build_escalade.py`
- `scripts/colab/build_lx600.py`
- `scripts/colab/build_world_assets.py`
