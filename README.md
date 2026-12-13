# Cake Planner
## Link - [cake-planner-sigma.vercel.app](https://cake-planner-sigma.vercel.app/)
## Features

### Design Overlay/Outline
Edge detection, texture transfer, and mixed gradient blending to create a "toothpick" outline of reference designs on top-down cake image:

<img width="auto" height="300" alt="Screenshot 2026-11-30 at 8 32 26 PM" src="https://github.com/user-attachments/assets/b27496eb-358c-4857-bb05-3d8dff2b15e5" />
<img width="auto" height="300" alt="Screenshot 2026-11-30 at 8 33 56 PM" src="https://github.com/user-attachments/assets/036b89c9-2882-407d-a535-c9c6b6e9152f" />

## Frosting Selector
GrabCut for getting cake mask, texture synthesis for applying frosting texture, and relighting/recolouring to match the original cake lighting:

<img width="auto" height="400" alt="Screenshot 2026-12-11 at 10 14 52 PM" src="https://github.com/user-attachments/assets/cff50c68-2e9a-4ae1-86e5-a0500b386c8c" />
<img width="auto" height="400" alt="Screenshot 2026-12-11 at 10 15 18 PM" src="https://github.com/user-attachments/assets/03d0e20c-bcb4-48cc-9af4-1c66ed41bb38" />


## 3D Object Insertion
Light estimation and object compositing to insert objects (candles, strawberries, pearls, etc.) on top of the cake:

<img width="auto" height="350" alt="Screenshot 2026-12-11 at 10 16 31 PM" src="https://github.com/user-attachments/assets/74b89d52-bd8b-4a12-9789-08c362fe71c9" />
<img width="auto" height="350" alt="Screenshot 2026-12-11 at 10 19 57 PM" src="https://github.com/user-attachments/assets/d1356c23-bc9e-4185-a7b4-ddb9a80289af" />



## Overview
CS445 final project: plan cake decorations by extracting outlines from reference images and
blending them onto a top-down photo of a cake.

- `frontend/` – Next.js UI. Calls the backend at `NEXT_PUBLIC_SERVER_URL`.
  - `lib/` – API client (`server.ts`), render pipeline and its cache keys (`pipeline.ts`), outline placement/mask
    rendering, frosting/fill/topper options, sample images (`samples.ts`).
  - `hooks/` – `usePipeline` (runs frost → trace → fill → insert, re-running only outdated steps), `useOutline`
    (debounced edge detection), `useLoadedImage`.
  - `components/` – one panel per step, `RenderBar`, `Preview` + `PlacementCanvas`, and `ui/` primitives.
  - `public/samples/` – sample cake photos, reference designs and a star mesh (credits in `CREDITS.md` there).
  - UI is MUI (theme in `lib/theme.ts`, colours in `lib/palette.ts`) with react-dropzone for uploads. Tailwind is kept for
    utilities; its colour tokens in `app/globals.css` point at MUI's CSS variables so there's one palette.
- `backend/` – FastAPI + OpenCV + SciPy. `main.py` contains routes.
  - `edges.py` – outline extraction to 1px centerlines: colour Canny for photos, dark-stroke thinning for line art, auto-detected.
  - `quilting.py` – texture transfer from CS445 Project 2 (with a `region` mask).
  - `poisson.py` – mixed-gradient blending from CS445 Project 3 (vectorized, direct sparse solve).
  - `trace_blend.py` – toothpick trace: groove source (texture transfer or shading) + blend (alpha or mixed gradients).
  - `frosting.py` – frosting: GrabCut cake mask; a photo of real frosting (`cake_tops/`, see `cake_tops/CREDITS.md`)
    covers the cake by image quilting from its most even swatch, is recoloured with Lab colour transfer and relit with
    the cake photo's own light gradient, room-light tint and grain; feathered matte and drop shadow.
  - `fill.py` – region fill: click areas inside the traced outline; each connected area (outline groove + 4px gap
    closing as the barrier) is frosted with its own colour/texture at the whole cake's texture scale, feathered in.
    `eval_frosting.py` runs the proposal's ΔE (colour) and boundary-gradient (blending) evaluations.
  - `insertion.py` – 3D object insertion (CS445 Project 4, image-based lighting): toppers (candles, fruit, rosettes,
    sugar pearls, or an uploaded `.obj`) are rasterized with a pinhole camera, lit by an environment map estimated from
    the photo (white patch + shading/drop-shadow light direction), and composited with differential rendering so the
    cake only gains their shadows and candle glow. `eval_insertion.py` makes the report figures in `report/figures/`.
  - `imaging.py` – shared image helpers.
  - `cake_tops/` – real frosting photos used as texture sources (`tops.json` + `CREDITS.md`); `eval_photos/` – extra
    photos used only by the evaluation scripts.
- `report/figures/` – figures used in the report.
- `REFERENCES.md` – papers, course projects, software, AI use and image credits.

## Running locally

Needs Python 3.11+ and Node.js 20+. No external data downloads are needed: all images the app and the
evaluation scripts use are in the repo.

```sh
# backend
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn main:app --reload --port 8000

# frontend (separate terminal)
cd frontend
cp .env.example .env.local   # NEXT_PUBLIC_SERVER_URL=http://127.0.0.1:8000
npm install && npm run dev
```

Then open http://localhost:3000. To regenerate the evaluation numbers and figures:
`cd backend && .venv/bin/python eval_insertion.py` (about a minute) or `.venv/bin/python eval_frosting.py` (slow:
up to an hour, mostly the fill-boundary ablation).

## API

- `POST /frost` – form: `cake`, `color` (`#rrggbb`), `texture` (`buttercream` \| `swirl` \| `smooth`), `depth` (0–3), `scale` (0.3–3), `seed` (picks the source cake photo) → frosted cake PNG

- `POST /fill` – form: `cake`, `fills` (JSON list of `{x, y, color, texture}`; `x, y` = click as image fractions), optional `mask` (placed outline, same as `/trace`; omit = whole cake top), `gap` (px of outline break still treated as closed), `width` (groove px left unpainted) → filled cake PNG

- `POST /insert` – form: `cake`, `objects` (JSON list of `{kind, cx, cy, size, rotation, color}`; `kind` is `candle` \| `rosette` \| `cherry` \| `strawberry` \| `pearl` \| `mesh`), optional `plain` (unfrosted photo to estimate the light from), optional `mesh` (`.obj`), `azimuth` (omit = estimate), `elevation`, `softness`, `strength` (differential-rendering c), `brightness`, `fov` → PNG; `X-Light-Azimuth` / `X-Light-Elevation` headers give the light used

- `POST /edges` – form: `image`, `mode` (`auto` \| `edges` \| `lineart`), `detail` (0–1), `smoothing`, `min_length` → RGBA outline PNG of centerlines; `X-Outline-Mode` header says which mode ran
- `POST /trace` – form: `cake`, `mask` (PNG, same aspect as cake; alpha = outline), `method` (`transfer` \| `mixed` \| `transfer+mixed`), `patch_size`, `overlap`, `tol`, `alpha`, `depth`, `width` (toothpick px) → traced cake PNG

## References and credits

Papers, course projects and software this project builds on: [`REFERENCES.md`](REFERENCES.md).

All third-party images are used only for this class project. 

- Sample cake photos and reference designs (`frontend/public/samples/`): [`frontend/public/samples/CREDITS.md`](frontend/public/samples/CREDITS.md).
  The app also shows each sample's owner when you hover over it.
- Frosting source photos (`backend/cake_tops/`): [`backend/cake_tops/CREDITS.md`](backend/cake_tops/CREDITS.md).
- Evaluation-only photos (`backend/eval_photos/`): [`backend/eval_photos/CREDITS.md`](backend/eval_photos/CREDITS.md).
- Report figures (`report/figures/`) and the screenshots above are made by this project from the images listed
  in those files.
