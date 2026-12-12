"use client";

import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Stepper from "@mui/material/Stepper";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import FillPanel from "@/components/FillPanel";
import FrostingPanel from "@/components/FrostingPanel";
import PlacementPanel from "@/components/PlacementPanel";
import Preview, { type View } from "@/components/Preview";
import ReferencePanel from "@/components/ReferencePanel";
import ToppersPanel from "@/components/ToppersPanel";
import TraceButton from "@/components/TraceButton";
import TracePanel from "@/components/TracePanel";
import ImageDropzone from "@/components/ui/ImageDropzone";
import SampleGallery from "@/components/ui/SampleGallery";
import SettingsStep from "@/components/ui/SettingsStep";
import { useFill } from "@/hooks/useFill";
import { useInsertion } from "@/hooks/useInsertion";
import { useLoadedImage } from "@/hooks/useLoadedImage";
import { useOutline } from "@/hooks/useOutline";
import { useTraceResults } from "@/hooks/useTraceResults";
import { DEFAULT_PLACEMENT, type Placement } from "@/lib/placement";
import { CAKE_SAMPLES, sampleFile, type Sample } from "@/lib/samples";
import {
  frostCake,
  type EdgeParams,
  type FrostingParams,
  type LightParams,
  type TopperKind,
  type TraceParams,
} from "@/lib/server";
import type { FillPoint } from "@/lib/fills";
import { newTopper, type Topper } from "@/lib/toppers";
import { TRACE_METHODS, methodLabel } from "@/lib/traceMethods";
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

type StepId =
  | "cake"
  | "frosting"
  | "reference"
  | "placement"
  | "trace"
  | "fill"
  | "toppers";

export default function Planner() {
  const [cake, setCake] = useLoadedImage();
  const [reference, setReference] = useLoadedImage();

  const [edgeParams, setEdgeParams] = useState(DEFAULT_EDGES);
  const {
    outline,
    usedMode,
    detecting,
    error: edgeError,
  } = useOutline(reference?.blob ?? null, edgeParams);

  const [placement, setPlacement] = useState<Placement>(DEFAULT_PLACEMENT);
  const [opacity, setOpacity] = useState(DEFAULT_OPACITY);

  const [traceParams, setTraceParams] = useState(DEFAULT_TRACE);
  const trace = useTraceResults();
  const [view, setView] = useState<View>("plan");

  const [expanded, setExpanded] = useState<Record<StepId, boolean>>({
    cake: true,
    frosting: true,
    reference: true,
    placement: true,
    trace: true,
    fill: true,
    toppers: true,
  });
  const toggle = (id: StepId) => setExpanded((e) => ({ ...e, [id]: !e[id] }));

  // which built-in sample is loaded (null = user upload / nothing)
  const [cakeSampleId, setCakeSampleId] = useState<string | null>(null);
  const [referenceSampleId, setReferenceSampleId] = useState<string | null>(
    null,
  );

  // frosting: the unfrosted photo is kept so frosting can be re-applied / removed
  const [frostingParams, setFrostingParams] = useState(DEFAULT_FROSTING);
  const [plainCake, setPlainCake] = useState<Blob | null>(null);
  const [frosting, setFrosting] = useState(false);
  const [frostError, setFrostError] = useState<string | null>(null);

  // region fill: click areas inside the outline, /fill frosts each one
  const [fills, setFills] = useState<FillPoint[]>([]);
  const [selectedFillId, setSelectedFillId] = useState<number | null>(null);
  const [nextFillId, setNextFillId] = useState(1);
  const [pickingFill, setPickingFill] = useState(false);
  const fill = useFill();

  // 3D objects: placed on the cake, rendered in by /insert
  const [toppers, setToppers] = useState<Topper[]>([]);
  const [selectedTopperId, setSelectedTopperId] = useState<number | null>(null);
  const [nextTopperId, setNextTopperId] = useState(1);
  const [mesh, setMesh] = useState<File | null>(null);
  const [lightParams, setLightParams] = useState(DEFAULT_LIGHT);
  const insertion = useInsertion();

  async function onCake(file: File | null, sampleId: string | null = null) {
    await setCake(file);
    setPlainCake(null);
    setFrostError(null);
    setCakeSampleId(sampleId);
    trace.clear();
    insertion.clear();
    fill.clear();
    setView("plan");
  }

  async function onReference(file: File, sampleId: string | null = null) {
    await setReference(file);
    setReferenceSampleId(sampleId);
    setPlacement(DEFAULT_PLACEMENT);
    setView("plan");
  }

  async function applyFrosting(params = frostingParams) {
    if (!cake) return;
    const base = plainCake ?? cake.blob;
    setFrosting(true);
    setFrostError(null);
    try {
      const frosted = await frostCake(base, params);
      await setCake(frosted);
      setPlainCake(base);
      trace.clear();
      insertion.clear();
      fill.clear();
      setView("plan");
    } catch (e) {
      setFrostError(e instanceof Error ? e.message : String(e));
    } finally {
      setFrosting(false);
    }
  }

  async function removeFrosting() {
    if (!plainCake) return;
    await setCake(plainCake);
    setPlainCake(null);
    trace.clear();
    insertion.clear();
    fill.clear();
    setView("plan");
  }

  const pickCake = async (s: Sample) => onCake(await sampleFile(s), s.id);
  const pickReference = async (s: Sample) =>
    onReference(await sampleFile(s), s.id);

  function resetPlacement() {
    setPlacement(DEFAULT_PLACEMENT);
    setOpacity(DEFAULT_OPACITY);
  }

  const traceMissing = !cake
    ? "Add a cake photo first"
    : !outline
      ? "Add a reference image to get an outline"
      : null;

  async function onTrace() {
    if (!cake || !outline) return;
    if (await trace.run(cake, outline, placement, traceParams)) {
      fill.clear(); // it was filled on top of the previous trace
      setView(traceParams.method);
    }
  }

  // each step builds on the most finished cake so far:
  // photo / frosted -> traced (the shown result, else the first) -> filled -> 3D objects
  const shownTrace = TRACE_METHODS.find((m) => m.value === view)?.value;
  const traceBase =
    shownTrace && trace.results[shownTrace]
      ? shownTrace
      : TRACE_METHODS.map((m) => m.value).find((m) => trace.results[m]);
  const fillBase = traceBase ? trace.results[traceBase]! : cake;
  const fillBaseLabel = !cake
    ? null
    : traceBase
      ? `traced cake (${methodLabel(traceBase)})`
      : plainCake
        ? "frosted cake"
        : "cake photo";
  const insertBase = fill.result ?? fillBase;
  const insertBaseLabel = fill.result ? "filled cake" : fillBaseLabel;

  function addFill(x: number, y: number) {
    const last = fills[fills.length - 1];
    const f: FillPoint = {
      id: nextFillId,
      x,
      y,
      color: last?.color ?? "#fbe77a",
      texture: last?.texture ?? "smooth",
    };
    setNextFillId((n) => n + 1);
    setFills([...fills, f]);
    setSelectedFillId(f.id);
  }

  function removeFill(id: number) {
    setFills(fills.filter((f) => f.id !== id));
    if (selectedFillId === id) setSelectedFillId(null);
  }

  async function onFill() {
    if (!cake || !fillBase) return;
    setPickingFill(false);
    if (
      await fill.run(
        fillBase,
        cake,
        outline,
        placement,
        fills,
        traceParams.width,
      )
    )
      setView("filled");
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
    setView("plan");
  }

  function removeTopper(id: number) {
    setToppers(toppers.filter((t) => t.id !== id));
    if (selectedTopperId === id) setSelectedTopperId(null);
  }

  function onMesh(file: File | null) {
    setMesh(file);
    if (!file) {
      setToppers(toppers.filter((t) => t.kind !== "mesh"));
    }
  }

  async function loadSampleMesh() {
    const res = await fetch("/samples/meshes/star.obj");
    if (res.ok) onMesh(new File([await res.blob()], "star.obj"));
  }

  async function onInsert() {
    if (!insertBase) return;
    if (await insertion.run(insertBase, plainCake, toppers, lightParams, mesh))
      setView("toppers");
  }

  function resetToppers() {
    setToppers([]);
    setSelectedTopperId(null);
    setLightParams(DEFAULT_LIGHT);
  }

  const steps: {
    id: StepId;
    label: string;
    hint?: string;
    done: boolean;
    reset: () => void;
    resetLabel: string;
    resetDisabled: boolean;
    content: React.ReactNode;
  }[] = [
    {
      id: "cake",
      label: "Cake photo",
      hint: "Top-down view",
      done: !!cake,
      reset: () => onCake(null),
      resetLabel: "Remove cake photo",
      resetDisabled: !cake,
      content: (
        <Stack spacing={1.5}>
          <ImageDropzone onFile={(f) => onCake(f)} previewUrl={cake?.url} />
          <SampleGallery
            samples={CAKE_SAMPLES}
            selectedId={cakeSampleId}
            onSelect={pickCake}
          />
        </Stack>
      ),
    },
    {
      id: "frosting",
      label: "Frosting",
      hint: "Colour and texture for the plain cake",
      done: !!plainCake,
      reset: () => setFrostingParams(DEFAULT_FROSTING),
      resetLabel: "Reset frosting settings",
      resetDisabled: shallowEqual(frostingParams, DEFAULT_FROSTING),
      content: (
        <FrostingPanel
          params={frostingParams}
          onParams={setFrostingParams}
          hasCake={!!cake}
          frosted={!!plainCake}
          frosting={frosting}
          error={frostError}
          onApply={() => applyFrosting()}
          onShuffle={() => {
            const next = { ...frostingParams, seed: frostingParams.seed + 1 };
            setFrostingParams(next);
            applyFrosting(next);
          }}
          onRemove={removeFrosting}
        />
      ),
    },
    {
      id: "reference",
      label: "Reference image",
      hint: "Outline is extracted automatically",
      done: !!outline,
      reset: () => setEdgeParams(DEFAULT_EDGES),
      resetLabel: "Reset outline settings",
      resetDisabled: shallowEqual(edgeParams, DEFAULT_EDGES),
      content: (
        <ReferencePanel
          reference={reference}
          outline={outline}
          usedMode={usedMode}
          detecting={detecting}
          error={edgeError}
          params={edgeParams}
          onReference={(f) => onReference(f)}
          referenceSampleId={referenceSampleId}
          onReferenceSample={pickReference}
          onParams={setEdgeParams}
        />
      ),
    },
    {
      id: "placement",
      label: "Place outline",
      done: !!cake && !!outline,
      reset: resetPlacement,
      resetLabel: "Reset placement",
      resetDisabled:
        shallowEqual(placement, DEFAULT_PLACEMENT) &&
        opacity === DEFAULT_OPACITY,
      content: (
        <PlacementPanel
          placement={placement}
          opacity={opacity}
          onPlacement={setPlacement}
          onOpacity={setOpacity}
        />
      ),
    },
    {
      id: "trace",
      label: "Toothpick trace",
      done: Object.keys(trace.results).length > 0,
      reset: () => setTraceParams(DEFAULT_TRACE),
      resetLabel: "Reset trace settings",
      resetDisabled: shallowEqual(traceParams, DEFAULT_TRACE),
      content: <TracePanel params={traceParams} onParams={setTraceParams} />,
    },
    {
      id: "fill",
      label: "Fill design",
      hint: "Frost areas inside the outline",
      done: !!fill.result,
      reset: resetFills,
      resetLabel: "Remove all fills",
      resetDisabled: fills.length === 0,
      content: (
        <FillPanel
          fills={fills}
          selectedId={selectedFillId}
          onSelect={setSelectedFillId}
          onChange={(f) => setFills(fills.map((x) => (x.id === f.id ? f : x)))}
          onRemove={removeFill}
          picking={pickingFill}
          onPicking={(on) => {
            setPickingFill(on);
            if (on) setView("plan");
          }}
          hasOutline={!!outline}
          baseLabel={fillBaseLabel}
          filling={fill.filling}
          error={fill.error}
          onFill={onFill}
        />
      ),
    },
    {
      id: "toppers",
      label: "3D objects",
      hint: "Candles, fruit and piping, lit to match the photo",
      done: !!insertion.result,
      reset: resetToppers,
      resetLabel: "Remove all objects and reset lighting",
      resetDisabled:
        toppers.length === 0 && shallowEqual(lightParams, DEFAULT_LIGHT),
      content: (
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
          light={lightParams}
          onLight={setLightParams}
          usedLight={insertion.light}
          baseLabel={insertBaseLabel}
          inserting={insertion.inserting}
          error={insertion.error}
          onInsert={onInsert}
        />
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
          gridTemplateColumns: { xs: "1fr", md: "1fr 360px" },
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
            cake={cake}
            outline={outline}
            placement={placement}
            opacity={opacity}
            results={trace.results}
            tracing={trace.tracing}
            view={view}
            onView={setView}
            onPlacement={setPlacement}
            onCake={(f) => onCake(f)}
            toppers={toppers}
            selectedTopperId={selectedTopperId}
            lightAzimuth={
              lightParams.auto
                ? (insertion.light?.azimuth ?? lightParams.azimuth)
                : lightParams.azimuth
            }
            onToppers={setToppers}
            onSelectTopper={setSelectedTopperId}
            toppersResult={insertion.result}
            inserting={insertion.inserting}
            fills={fills}
            selectedFillId={selectedFillId}
            onPickFill={pickingFill ? addFill : null}
            onSelectFill={setSelectedFillId}
            filledResult={fill.result}
            filling={fill.filling}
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
              {steps.map((s) => (
                <SettingsStep
                  key={s.id}
                  label={s.label}
                  hint={s.hint}
                  completed={s.done}
                  expanded={expanded[s.id]}
                  onToggle={() => toggle(s.id)}
                  onReset={s.reset}
                  resetLabel={s.resetLabel}
                  resetDisabled={s.resetDisabled}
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
            <TraceButton
              missing={traceMissing}
              tracing={trace.tracing}
              error={trace.error}
              onTrace={onTrace}
            />
          </Box>
        </Paper>
      </Box>
    </Container>
  );
}
