"use client";

import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import Divider from "@mui/material/Divider";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Stepper from "@mui/material/Stepper";
import Switch from "@mui/material/Switch";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import FillPanel from "@/components/FillPanel";
import FrostingPanel from "@/components/FrostingPanel";
import LightingPanel from "@/components/LightingPanel";
import PlacementPanel from "@/components/PlacementPanel";
import Preview, {
  type Mode,
  type ResultId,
  type ResultImage,
} from "@/components/Preview";
import ReferencePanel from "@/components/ReferencePanel";
import RenderBar from "@/components/RenderBar";
import ToppersPanel from "@/components/ToppersPanel";
import TracePanel from "@/components/TracePanel";
import ImageDropzone from "@/components/ui/ImageDropzone";
import SampleGallery from "@/components/ui/SampleGallery";
import SettingsStep, { type SectionStatus } from "@/components/ui/SettingsStep";
import SubSection from "@/components/ui/SubSection";
import { useLoadedImage } from "@/hooks/useLoadedImage";
import { useOutline } from "@/hooks/useOutline";
import { usePipeline } from "@/hooks/usePipeline";
import type { FillPoint } from "@/lib/fills";
import {
  STAGE_META,
  STAGES,
  type StageId,
  type StageStatus,
} from "@/lib/pipeline";
import { DEFAULT_PLACEMENT, type Placement } from "@/lib/placement";
import { CAKE_SAMPLES, sampleFile, type Sample } from "@/lib/samples";
import type {
  EdgeParams,
  FrostingParams,
  LightParams,
  TopperKind,
  TraceParams,
} from "@/lib/server";
import { newTopper, type Topper } from "@/lib/toppers";
import { shallowEqual } from "@/lib/utils";

const DEFAULT_EDGES: EdgeParams = {
  mode: "auto",
  detail: 0.5,
  smoothing: 5,
  minLength: 20,
};
const DEFAULT_TRACE: TraceParams = {
  method: "transfer+mixed",
  patchSize: 9,
  overlap: 3,
  tol: 5,
  alpha: 0.3,
  depth: 1,
  width: 3,
};
const DEFAULT_FROSTING: FrostingParams = {
  color: "#fff1c9",
  texture: "buttercream",
  depth: 1,
  scale: 1,
  seed: 0,
};
const DEFAULT_LIGHT: LightParams = {
  auto: true,
  azimuth: -45,
  elevation: 55,
  softness: 0.5,
  strength: 1,
  brightness: 1,
};
const DEFAULT_OPACITY = 0.7;

type SectionId = "base" | "design" | "decorate";

/** A section's badge: the least finished of its steps (skipped steps don't count). */
function sectionStatus(steps: StageStatus[]): SectionStatus {
  const active = steps.filter((s) => s !== "skip");
  if (!active.length) return "empty";
  for (const s of ["running", "error", "outdated", "todo"] as const)
    if (active.includes(s)) return s;
  return "fresh";
}

export default function Planner() {
  // ---- inputs
  const [photo, setPhoto] = useLoadedImage();
  const [cakeSampleId, setCakeSampleId] = useState<string | null>(null);

  const [frostOn, setFrostOn] = useState(false);
  const [frostingParams, setFrostingParams] = useState(DEFAULT_FROSTING);

  const [reference, setReference] = useLoadedImage();
  const [referenceSampleId, setReferenceSampleId] = useState<string | null>(
    null,
  );
  const [edgeParams, setEdgeParams] = useState(DEFAULT_EDGES);
  const detected = useOutline(reference?.blob ?? null, edgeParams);
  // useOutline keeps its last result; once the reference is removed there is no outline
  const outline = reference ? detected.outline : null;

  const [placement, setPlacement] = useState<Placement>(DEFAULT_PLACEMENT);
  const [opacity, setOpacity] = useState(DEFAULT_OPACITY);
  const [traceParams, setTraceParams] = useState(DEFAULT_TRACE);

  const [fills, setFills] = useState<FillPoint[]>([]);
  const [selectedFillId, setSelectedFillId] = useState<number | null>(null);
  const [nextFillId, setNextFillId] = useState(1);
  const [pickingFill, setPickingFill] = useState(false);

  const [toppers, setToppers] = useState<Topper[]>([]);
  const [selectedTopperId, setSelectedTopperId] = useState<number | null>(null);
  const [nextTopperId, setNextTopperId] = useState(1);
  const [mesh, setMesh] = useState<File | null>(null);
  const [lightParams, setLightParams] = useState(DEFAULT_LIGHT);

  // ---- rendering
  const pipeline = usePipeline({
    photo,
    frosting: frostOn ? frostingParams : null,
    outline,
    placement,
    trace: traceParams,
    fills,
    toppers,
    light: lightParams,
    mesh,
  });
  const { statuses } = pipeline;

  // ---- layout
  const [open, setOpen] = useState<SectionId | null>("base");
  const [mode, setMode] = useState<Mode>("edit");
  const [resultId, setResultId] = useState<ResultId | null>(null);

  function toggleSection(id: SectionId) {
    const next = open === id ? null : id;
    setOpen(next);
    // placing outlines, fills and objects happens on the Edit view
    if (next === "design" || next === "decorate") setMode("edit");
  }

  async function onCake(file: File | null, sampleId: string | null = null) {
    await setPhoto(file);
    setCakeSampleId(sampleId);
    pipeline.reset(); // results for another photo mean nothing
    setResultId(null);
    setMode("edit");
  }

  async function onReference(file: File | null, sampleId: string | null = null) {
    await setReference(file);
    setReferenceSampleId(sampleId);
    setPlacement(DEFAULT_PLACEMENT);
    setMode("edit");
  }

  const pickCake = async (s: Sample) => onCake(await sampleFile(s), s.id);
  const pickReference = async (s: Sample) =>
    onReference(await sampleFile(s), s.id);

  async function onRender() {
    setPickingFill(false);
    if (await pipeline.render()) {
      setResultId(null); // show the finished cake
      setMode("result");
    }
  }

  function addFill(x: number, y: number) {
    const last = fills[fills.length - 1];
    const f: FillPoint = {
      id: nextFillId,
      x,
      y,
      color: last?.color ?? "#fbe77a",
      texture: last?.texture ?? "buttercream",
    };
    setNextFillId((n) => n + 1);
    setFills([...fills, f]);
    setSelectedFillId(f.id);
  }

  function removeFill(id: number) {
    setFills(fills.filter((f) => f.id !== id));
    if (selectedFillId === id) setSelectedFillId(null);
  }

  function resetFills() {
    setFills([]);
    setSelectedFillId(null);
    setPickingFill(false);
  }

  function addTopper(kind: TopperKind) {
    const t = newTopper(kind, nextTopperId, toppers.length);
    setNextTopperId((n) => n + 1);
    setToppers([...toppers, t]);
    setSelectedTopperId(t.id);
    setMode("edit");
  }

  function removeTopper(id: number) {
    setToppers(toppers.filter((t) => t.id !== id));
    if (selectedTopperId === id) setSelectedTopperId(null);
  }

  function onMesh(file: File | null) {
    setMesh(file);
    if (!file) setToppers(toppers.filter((t) => t.kind !== "mesh"));
  }

  async function loadSampleMesh() {
    const res = await fetch("/samples/meshes/star.obj");
    if (res.ok) onMesh(new File([await res.blob()], "star.obj"));
  }

  function removeAllToppers() {
    setToppers([]);
    setSelectedTopperId(null);
  }

  // ---- what the preview shows
  // Edit draws the overlays on the frosted cake once it exists (even if outdated)
  const editBase = (frostOn && pipeline.output("frost")) || photo;
  const results: ResultImage[] = photo
    ? [
        { id: "photo", label: "Photo", image: photo, outdated: false },
        ...STAGES.flatMap((s: StageId) => {
          const image = pipeline.output(s);
          return image
            ? [
                {
                  id: s,
                  label: STAGE_META[s].result,
                  image,
                  outdated: statuses[s] !== "fresh",
                },
              ]
            : [];
        }),
      ]
    : [];
  const lightAzimuth = lightParams.auto
    ? (pipeline.light?.azimuth ?? lightParams.azimuth)
    : lightParams.azimuth;

  const sections: {
    id: SectionId;
    label: string;
    hint: string;
    status: SectionStatus;
    content: React.ReactNode;
  }[] = [
    {
      id: "base",
      label: "Base",
      hint: "Photo · frosting",
      status: !photo
        ? "empty"
        : sectionStatus([frostOn ? statuses.frost : "fresh"]),
      content: (
        <Stack spacing={2.5} divider={<Divider flexItem />}>
          <SubSection
            title="Cake photo"
            remove={{
              label: "Remove cake photo",
              onClick: () => onCake(null),
              disabled: !photo,
            }}
          >
            <Stack spacing={1.5}>
              <ImageDropzone
                onFile={(f) => onCake(f)}
                previewUrl={photo?.url}
              />
              <SampleGallery
                samples={CAKE_SAMPLES}
                selectedId={cakeSampleId}
                onSelect={pickCake}
              />
            </Stack>
          </SubSection>
          <SubSection
            title="Frosting"
            reset={{
              label: "Reset frosting settings",
              onClick: () => setFrostingParams(DEFAULT_FROSTING),
              disabled: !frostOn || shallowEqual(frostingParams, DEFAULT_FROSTING),
            }}
            control={
              <Switch
                size="small"
                edge="end"
                checked={frostOn}
                onChange={(e) => setFrostOn(e.target.checked)}
                slotProps={{ input: { "aria-label": "Frost the cake" } }}
              />
            }
          >
            <FrostingPanel
              params={frostingParams}
              onParams={setFrostingParams}
              enabled={frostOn}
            />
          </SubSection>
        </Stack>
      ),
    },
    {
      id: "design",
      label: "Design",
      hint: "Outline · trace · fills",
      status: sectionStatus([statuses.trace, statuses.fill]),
      content: (
        <Stack spacing={2.5} divider={<Divider flexItem />}>
          <SubSection
            title="Reference image"
            reset={{
              label: "Reset outline settings",
              onClick: () => setEdgeParams(DEFAULT_EDGES),
              disabled: shallowEqual(edgeParams, DEFAULT_EDGES),
            }}
            remove={{
              label: "Remove reference image",
              onClick: () => onReference(null),
              disabled: !reference,
            }}
          >
            <ReferencePanel
              reference={reference}
              outline={outline}
              usedMode={detected.usedMode}
              detecting={detected.detecting}
              error={detected.error}
              params={edgeParams}
              onReference={(f) => onReference(f)}
              referenceSampleId={referenceSampleId}
              onReferenceSample={pickReference}
              onParams={setEdgeParams}
            />
          </SubSection>
          {outline && (
            <SubSection
              title="Placement"
              reset={{
                label: "Reset placement",
                onClick: () => {
                  setPlacement(DEFAULT_PLACEMENT);
                  setOpacity(DEFAULT_OPACITY);
                },
                disabled:
                  shallowEqual(placement, DEFAULT_PLACEMENT) &&
                  opacity === DEFAULT_OPACITY,
              }}
            >
              <PlacementPanel
                placement={placement}
                opacity={opacity}
                onPlacement={setPlacement}
                onOpacity={setOpacity}
              />
            </SubSection>
          )}
          {outline && (
            <SubSection
              title="Toothpick trace"
              reset={{
                label: "Reset trace settings",
                onClick: () => setTraceParams(DEFAULT_TRACE),
                disabled: shallowEqual(traceParams, DEFAULT_TRACE),
              }}
            >
              <TracePanel params={traceParams} onParams={setTraceParams} />
            </SubSection>
          )}
          <SubSection
            title="Fill areas"
            remove={{
              label: "Remove all fills",
              onClick: resetFills,
              disabled: fills.length === 0,
            }}
          >
            <FillPanel
              fills={fills}
              selectedId={selectedFillId}
              onSelect={setSelectedFillId}
              onChange={(f) =>
                setFills(fills.map((x) => (x.id === f.id ? f : x)))
              }
              onRemove={removeFill}
              picking={pickingFill}
              onPicking={(on) => {
                setPickingFill(on);
                if (on) setMode("edit");
              }}
              hasOutline={!!outline}
              disabled={!photo}
            />
          </SubSection>
        </Stack>
      ),
    },
    {
      id: "decorate",
      label: "Decorate",
      hint: "3D objects · lighting",
      status: sectionStatus([statuses.insert]),
      content: (
        <Stack spacing={2.5} divider={<Divider flexItem />}>
          <SubSection
            title="3D objects"
            remove={{
              label: "Remove all objects",
              onClick: removeAllToppers,
              disabled: toppers.length === 0,
            }}
          >
            <ToppersPanel
              toppers={toppers}
              selectedId={selectedTopperId}
              onSelect={setSelectedTopperId}
              onAdd={addTopper}
              onChange={(t) =>
                setToppers(toppers.map((x) => (x.id === t.id ? t : x)))
              }
              onRemove={removeTopper}
              mesh={mesh}
              onMesh={onMesh}
              onSampleMesh={loadSampleMesh}
            />
          </SubSection>
          <SubSection
            title="Lighting"
            reset={{
              label: "Reset lighting",
              onClick: () => setLightParams(DEFAULT_LIGHT),
              disabled: shallowEqual(lightParams, DEFAULT_LIGHT),
            }}
          >
            <LightingPanel
              light={lightParams}
              onLight={setLightParams}
              usedLight={pipeline.light}
            />
          </SubSection>
        </Stack>
      ),
    },
  ];

  return (
    <Container
      maxWidth="lg"
      sx={{
        py: { xs: 3, md: 4 },
        // desktop: the page is exactly one viewport tall; panels scroll inside
        height: { md: "100dvh" },
        display: { md: "flex" },
        flexDirection: "column",
      }}
    >
      <Box component="header" sx={{ mb: 3 }}>
        <Typography variant="h1">Cake Decorating Planner</Typography>
      </Box>

      <Box
        sx={{
          display: "grid",
          gap: 3,
          alignItems: { xs: "start", md: "stretch" },
          gridTemplateColumns: { xs: "1fr", md: "1fr 380px" },
          flex: { md: 1 },
          minHeight: { md: 0 },
        }}
      >
        <Paper
          component="main"
          sx={{
            p: { xs: 2, md: 2.5 },
            alignSelf: { md: "start" },
            maxHeight: { md: "100%" },
            overflowY: { md: "auto" },
          }}
        >
          <Preview
            photo={photo}
            onCake={(f) => onCake(f)}
            mode={mode}
            onMode={setMode}
            editBase={editBase}
            results={results}
            resultId={resultId}
            onResult={setResultId}
            traceMethod={traceParams.method}
            running={pipeline.running}
            outline={outline}
            placement={placement}
            opacity={opacity}
            onPlacement={setPlacement}
            toppers={toppers}
            selectedTopperId={selectedTopperId}
            lightAzimuth={lightAzimuth}
            onToppers={setToppers}
            onSelectTopper={setSelectedTopperId}
            fills={fills}
            selectedFillId={selectedFillId}
            onPickFill={pickingFill ? addFill : null}
            onSelectFill={setSelectedFillId}
          />
        </Paper>

        <Paper
          component="aside"
          sx={{
            display: "flex",
            flexDirection: "column",
            overflow: { md: "hidden" },
          }}
        >
          <Box
            sx={{
              flex: 1,
              minHeight: 0,
              p: 2.5,
              overflowY: { md: "auto" },
              scrollbarGutter: "stable",
            }}
          >
            <Stepper orientation="vertical" nonLinear activeStep={-1}>
              {sections.map((s) => (
                <SettingsStep
                  key={s.id}
                  label={s.label}
                  hint={s.hint}
                  status={s.status}
                  expanded={open === s.id}
                  onToggle={() => toggleSection(s.id)}
                >
                  {s.content}
                </SettingsStep>
              ))}
            </Stepper>
          </Box>

          {/* always visible: pinned below the scrolling settings */}
          <Box
            sx={{
              p: 2,
              borderTop: 1,
              borderColor: "divider",
              position: { xs: "sticky", md: "static" },
              bottom: 0,
              bgcolor: "background.paper",
              borderBottomLeftRadius: "inherit",
              borderBottomRightRadius: "inherit",
            }}
          >
            <RenderBar
              missing={photo ? null : "Add a cake photo first"}
              pending={pipeline.pending}
              running={pipeline.running}
              error={pipeline.error}
              onRender={onRender}
            />
          </Box>
        </Paper>
      </Box>
    </Container>
  );
}
