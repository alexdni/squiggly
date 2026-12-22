'use client';

import { useEffect, useRef, useState } from 'react';
import { electrodesNearSlice, SLICE_REACH_MM } from './electrodes';
import { loadMriSheet, mriTile } from './mriSlices';
import { panelLayout, type Plane, sliceCells, sliceToImageData, snapToAxis, VISIBILITY_FLOOR, type VoxelGrid, voxelCell } from './sliceRender';

// View A: three orthogonal cuts through the volume with a crosshair, over the template's MRI. Cells are painted at grid
// resolution and scaled up with smoothing OFF: a 5 mm voxel is 5 mm of evidence, and
// interpolating it into a smooth blob would draw a spatial precision the method does not have.

/** Drawing units of each panel; the panels themselves are fluid. */
const PANEL = 360;
/** Backing-store pixels per drawing unit, so the MRI stays sharp on dense screens. */
const DENSITY = 2;
const CROSSHAIR = '#5ec8ff';

export type SliceViewProps = {
  grid: VoxelGrid;
  values: Float32Array;
  lowSensitivity: boolean[];
  mask: Uint8Array | null;
  scale: { min: number; max: number };
  /** MNI mm the crosshair sits at. */
  crosshair: [number, number, number];
  onPick?: (mni: [number, number, number]) => void;
};

const PLANES: { plane: Plane; label: string; axis: 'x' | 'y' | 'z' }[] = [
  { plane: 'axial', label: 'Axial', axis: 'z' },
  { plane: 'coronal', label: 'Coronal', axis: 'y' },
  { plane: 'sagittal', label: 'Sagittal', axis: 'x' },
];

/** Neurological convention: the subject's left is on the viewer's left. */
const SIDE_LABELS: Partial<Record<Plane, [string, string]>> = {
  axial: ['L', 'R'],
  coronal: ['L', 'R'],
};

function SlicePanel({
  grid,
  values,
  lowSensitivity,
  mask,
  scale,
  crosshair,
  plane,
  label,
  axis,
  onPick,
}: SliceViewProps & { plane: Plane; label: string; axis: 'x' | 'y' | 'z' }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const coord = crosshair[axis === 'x' ? 0 : axis === 'y' ? 1 : 2];
  const [mri, setMri] = useState<HTMLImageElement | null>(null);

  // Without the backdrop the map itself is still complete, so a failed load only leaves it out.
  useEffect(() => {
    let alive = true;
    loadMriSheet(plane).then(
      (img) => alive && setMri(img),
      (err) => console.error('[sloreta] MRI backdrop', err)
    );
    return () => {
      alive = false;
    };
  }, [plane]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const cells = sliceCells({ grid, values, lowSensitivity, mask, plane, coord });
    if (!cells.cols || !cells.rows) return;

    // Paint at cell resolution first, then blit up unsmoothed.
    const source = document.createElement('canvas');
    source.width = cells.cols;
    source.height = cells.rows;
    source.getContext('2d')!.putImageData(sliceToImageData(cells, scale), 0, 0);

    const { fit, ox, oy, toPanel } = panelLayout(grid, plane, PANEL);
    const w = cells.cols * fit;
    const h = cells.rows * fit;

    ctx.setTransform(DENSITY, 0, 0, DENSITY, 0, 0);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, PANEL, PANEL);
    if (mri) {
      const tile = mriTile(plane, cells.coord);
      const a = toPanel(tile.topLeft);
      const b = toPanel(tile.bottomRight);
      const mm = fit / grid.spacing;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(mri, tile.sx, tile.sy, tile.width, tile.height, a.x - mm / 2, a.y - mm / 2, b.x - a.x + mm, b.y - a.y + mm);
    }
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(source, ox, oy, w, h);

    const at = voxelCell(grid, plane, crosshair);
    if (at) {
      const cx = ox + (at.col + 0.5) * fit;
      const cy = oy + (at.row + 0.5) * fit;
      ctx.strokeStyle = CROSSHAIR;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, oy);
      ctx.lineTo(cx, oy + h);
      ctx.moveTo(ox, cy);
      ctx.lineTo(ox + w, cy);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Channels near this cut, fainter the further they are from it.
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    for (const { name, mni, distance } of electrodesNearSlice(plane, cells.coord)) {
      const { x, y } = toPanel(mni);
      ctx.globalAlpha = 1 - (0.55 * distance) / SLICE_REACH_MM;
      ctx.strokeStyle = '#0e0e0e';
      ctx.fillStyle = '#e6edf5';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.fill();
      ctx.strokeText(name, x, y - 6);
      ctx.fillText(name, x, y - 6);
    }
    ctx.globalAlpha = 1;

    const sides = SIDE_LABELS[plane];
    if (sides) {
      ctx.fillStyle = '#7c8a9c';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(sides[0], 6, PANEL - 6);
      ctx.textAlign = 'right';
      ctx.fillText(sides[1], PANEL - 6, PANEL - 6);
    }
  }, [grid, values, lowSensitivity, mask, scale, crosshair, plane, coord, mri]);

  const handleClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!onPick || !canvas) return;

    const cells = sliceCells({ grid, values, lowSensitivity, mask, plane, coord });
    const { fit, ox, oy } = panelLayout(grid, plane, PANEL);
    const rect = canvas.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * PANEL - ox;
    const py = ((event.clientY - rect.top) / rect.height) * PANEL - oy;
    const col = Math.floor(px / fit);
    const row = Math.floor(py / fit);
    if (col < 0 || row < 0 || col >= cells.cols || row >= cells.rows) return;

    // Row 0 is the top of the image and both row axes increase upward.
    const colAxis = plane === 'sagittal' ? grid.ys : grid.xs;
    const rowAxis = plane === 'axial' ? grid.ys : grid.zs;
    const colValue = colAxis[col];
    const rowValue = rowAxis[rowAxis.length - 1 - row];

    const next: [number, number, number] = [...crosshair];
    if (plane === 'axial') {
      next[0] = colValue;
      next[1] = rowValue;
    } else if (plane === 'coronal') {
      next[0] = colValue;
      next[2] = rowValue;
    } else {
      next[1] = colValue;
      next[2] = rowValue;
    }
    onPick(next);
  };

  const fixedAxis = plane === 'axial' ? grid.zs : plane === 'coronal' ? grid.ys : grid.xs;
  return (
    <div className="flex flex-1 min-w-0 flex-col items-center gap-1">
      <canvas
        ref={canvasRef}
        width={PANEL * DENSITY}
        height={PANEL * DENSITY}
        onClick={handleClick}
        className="w-full h-auto rounded-sm border border-slate-700"
        style={{ cursor: onPick ? 'crosshair' : 'default' }}
      />
      <span className="text-[11px] text-gray-500">
        {label} · {axis} = {snapToAxis(fixedAxis, coord)} mm
      </span>
    </div>
  );
}

export default function SliceView(props: SliceViewProps) {
  return (
    <div className="flex w-full flex-col items-center gap-2">
      <div className="flex w-full items-start gap-3">
        {PLANES.map((p) => (
          <SlicePanel key={p.plane} {...props} {...p} />
        ))}
      </div>
      <span className="text-[11px] text-gray-500">
        Background: MRI of the template head, not this person&apos;s. Values below {VISIBILITY_FLOOR * 100}% of the scale are not
        drawn. Channel labels: standard 10-20 positions on the template head, shown within {SLICE_REACH_MM / 10} cm of each slice.
      </span>
    </div>
  );
}
