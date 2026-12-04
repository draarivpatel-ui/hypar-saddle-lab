import { buildStringBOM } from '../math/saddle.js';
import { patchCorners } from '../geometry/model.js';

function f(value, digits = 3) {
  if (!Number.isFinite(Number(value))) throw new RangeError('SVG coordinates must be finite');
  return Number(value).toFixed(digits);
}

function esc(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  }[ch]));
}

/**
 * Deterministic SVG assembly and string-length template. The SVG contains no
 * scripts, external references, timestamps, host names, or local paths.
 */
export function renderAssemblySvg(params = {}) {
  const bom = buildStringBOM(params);
  const corners = patchCorners(bom.params);
  const all = corners.concat(bom.rows.flatMap((row) => [row.start, row.end]));
  const minX = Math.min(...all.map((p) => p.x));
  const maxX = Math.max(...all.map((p) => p.x));
  const minY = Math.min(...all.map((p) => p.y));
  const maxY = Math.max(...all.map((p) => p.y));
  const margin = 18;
  const panel = 168;
  const drawingWidth = 620;
  const drawingHeight = 620;
  const scale = Math.min(
    (drawingWidth - 2 * margin) / Math.max(1e-9, maxX - minX),
    (drawingHeight - 2 * margin) / Math.max(1e-9, maxY - minY),
  );
  if (!Number.isFinite(scale) || scale <= 0) throw new RangeError('SVG projection scale must be finite and positive');
  const project = (p) => ({
    x: margin + (p.x - minX) * scale,
    y: drawingHeight - margin - (p.y - minY) * scale,
  });
  const width = drawingWidth + panel;
  const tableEndY = 54 + bom.rows.length * 10;
  const noteY = Math.max(drawingHeight + 20, tableEndY + 32);
  const height = Math.max(drawingHeight + 96, noteY + 34);
  const lines = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${f(width, 1)}mm" height="${f(height, 1)}mm" viewBox="0 0 ${f(width, 1)} ${f(height, 1)}">`);
  lines.push('<rect width="100%" height="100%" fill="#fffaf0"/>');
  lines.push('<style>text{font-family:Verdana,Arial,sans-serif;fill:#182026}.tiny{font-size:4px}.label{font-size:6px}.title{font-size:12px;font-weight:bold}.u{stroke:#c43d32}.v{stroke:#2166ac}.boundary{stroke:#20242a;stroke-width:2.6;fill:none}.center{stroke:#777;stroke-width:.35;stroke-dasharray:2 2}</style>');
  lines.push(`<text x="${margin}" y="13" class="title">Hyperbolic paraboloid string template</text>`);
  lines.push(`<text x="${margin}" y="21" class="label">z = x²/a² − y²/b²; a=${f(bom.params.a)}, b=${f(bom.params.b)}, span=${f(bom.params.span)}; units: mm</text>`);
  const poly = corners.map((p) => {
    const q = project(p);
    return `${f(q.x)},${f(q.y)}`;
  }).join(' ');
  lines.push(`<polygon points="${poly}" class="boundary"/>`);
  const o = project({ x: 0, y: 0 });
  lines.push(`<line x1="${margin}" y1="${f(o.y)}" x2="${drawingWidth - margin}" y2="${f(o.y)}" class="center"/>`);
  lines.push(`<line x1="${f(o.x)}" y1="${margin}" x2="${f(o.x)}" y2="${drawingHeight - margin}" class="center"/>`);

  for (const row of bom.rows) {
    const s = project(row.start);
    const e = project(row.end);
    lines.push(`<line x1="${f(s.x)}" y1="${f(s.y)}" x2="${f(e.x)}" y2="${f(e.y)}" class="${row.family}" stroke-width="0.42"/>`);
  }

  // Labels are placed near the first endpoint for every ruling. They are the
  // stable assembly indices used in the JSON BOM and the anchor metadata.
  for (const row of bom.rows) {
    const s = project(row.start);
    const dx = row.family === 'u' ? 2 : -12;
    const dy = row.family === 'u' ? -2 : 6;
    lines.push(`<text x="${f(s.x + dx)}" y="${f(s.y + dy)}" class="tiny">${esc(row.id)}</text>`);
    lines.push(`<circle cx="${f(s.x)}" cy="${f(s.y)}" r="1.15" fill="${row.family === 'u' ? '#c43d32' : '#2166ac'}"/>`);
  }

  const tableX = drawingWidth + 8;
  lines.push(`<text x="${tableX}" y="32" class="label" font-weight="bold">Exact string BOM</text>`);
  lines.push(`<text x="${tableX}" y="42" class="tiny">cut = geometry length + 20 mm allowance</text>`);
  let y = 54;
  for (const row of bom.rows) {
    lines.push(`<text x="${tableX}" y="${f(y)}" class="tiny">${esc(row.id)}  L=${f(row.exactLength, 2)} mm  cut=${f(row.suggestedCutLength, 2)} mm</text>`);
    y += 10;
  }
  lines.push(`<text x="${tableX}" y="${f(y + 8)}" class="tiny">total exact: ${f(bom.totalExactLength, 2)} mm</text>`);
  lines.push(`<text x="${tableX}" y="${f(y + 18)}" class="tiny">total suggested: ${f(bom.totalSuggestedLength, 2)} mm</text>`);

  lines.push(`<text x="${margin}" y="${noteY}" class="label">Assembly sequence: install all red U-family strings first, then all blue V-family strings. Match each label to the same indexed valley on the frame edge.</text>`);
  lines.push(`<text x="${margin}" y="${noteY + 12}" class="tiny">This template is generated deterministically from parameters only; it contains no external resources or machine-specific paths.</text>`);
  lines.push('</svg>');
  return `${lines.join('\n')}\n`;
}
