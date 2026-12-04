# Cake Planner
## Features

### Design Overlay/Outline
Edge detection, texture transfer, and mixed gradient blending to create a "toothpick" outline of reference designs on top-down cake image:

<img width="auto" height="300" alt="Screenshot 2026-11-30 at 8 32 26 PM" src="https://github.com/user-attachments/assets/b27496eb-358c-4857-bb05-3d8dff2b15e5" />
<img width="auto" height="300" alt="Screenshot 2026-11-30 at 8 33 56 PM" src="https://github.com/user-attachments/assets/036b89c9-2882-407d-a535-c9c6b6e9152f" />

## Overview
CS445 final project: plan cake decorations by extracting outlines from reference images and
blending them onto a top-down photo of a cake.

- `frontend/` – Next.js UI. Calls the backend at `NEXT_PUBLIC_SERVER_URL`.
  - `lib/` – API client (`server.ts`), image loading, outline placement/mask rendering, trace method metadata.
  - `hooks/` – `useOutline` (debounced edge detection), `useTraceResults` (results per method), `useLoadedImage`.
  - `components/` – one panel per step, `Preview` + `PlacementCanvas`, and `ui/` primitives (`ImageDropzone`, `LabeledSlider`).
  - UI is MUI (theme in `lib/theme.ts`, colours in `lib/palette.ts`) with react-dropzone for uploads. Tailwind is kept for
    utilities; its colour tokens in `app/globals.css` point at MUI's CSS variables so there's one palette.
- `backend/` – FastAPI + OpenCV + SciPy. `main.py` holds only the routes.
  - `edges.py` – outline extraction to 1px centerlines: colour Canny for photos, dark-stroke thinning for line art, auto-detected.
  - `quilting.py` – texture transfer from CS445 Project 2 (with a `region` mask).
  - `poisson.py` – mixed-gradient blending from CS445 Project 3 (vectorized, direct sparse solve).
  - `trace_blend.py` – toothpick trace: groove source (texture transfer or shading) + blend (alpha or mixed gradients).
  - `frosting.py` – frosting: GrabCut cake mask; real frosting swatches (`textures/`, 54 CC-licensed photos, see
    `textures/CREDITS.md`) quilted over the cake with texture transfer, guided by a spiral/ring pattern for swirl/ruffle;
    recoloured in Lab with the photo's lighting, sheen, rolled edge and drop shadow; soft matte or mixed-gradient edge blend.
  - `imaging.py` – shared image helpers.

## Running locally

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

## API

- `POST /frost` – form: `cake`, `color` (`#rrggbb`), `texture` (`smooth` \| `buttercream` \| `swirl` \| `ruffle` \| `rustic`), `blend` (`alpha` \| `mixed`), `depth` (0–3), `scale` (0.3–3), `seed` (picks the swatch) → frosted cake PNG

- `POST /edges` – form: `image`, `mode` (`auto` \| `edges` \| `lineart`), `detail` (0–1), `smoothing`, `min_length` → RGBA outline PNG of centerlines; `X-Outline-Mode` header says which mode ran
- `POST /trace` – form: `cake`, `mask` (PNG, same aspect as cake; alpha = outline), `method` (`transfer` \| `mixed` \| `transfer+mixed`), `patch_size`, `overlap`, `tol`, `alpha`, `depth`, `width` (toothpick px) → traced cake PNG
