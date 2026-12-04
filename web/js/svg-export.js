(function () {
  'use strict';

  function f(n, digits) { if (!Number.isFinite(Number(n))) throw new RangeError('SVG coordinates must be finite'); return Number(n).toFixed(digits == null ? 3 : digits); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]; }); }

  function renderAssemblySvg(input) {
    const bom = window.HyparMath.buildStringBOM(input);
    const corners = window.HyparMath.patchCorners(bom.params);
    const all = corners.concat(bom.rows.reduce(function (acc, r) { return acc.concat([r.start, r.end]); }, []));
    const minX = Math.min.apply(null, all.map(function (p) { return p.x; }));
    const maxX = Math.max.apply(null, all.map(function (p) { return p.x; }));
    const minY = Math.min.apply(null, all.map(function (p) { return p.y; }));
    const maxY = Math.max.apply(null, all.map(function (p) { return p.y; }));
    const margin = 18, panel = 168, drawingWidth = 620, drawingHeight = 620;
    const scale = Math.min((drawingWidth - 2 * margin) / Math.max(1e-9, maxX - minX), (drawingHeight - 2 * margin) / Math.max(1e-9, maxY - minY));
    if (!Number.isFinite(scale) || scale <= 0) throw new RangeError('SVG projection scale must be finite and positive');
    function project(p) { return { x: margin + (p.x - minX) * scale, y: drawingHeight - margin - (p.y - minY) * scale }; }
    const width = drawingWidth + panel;
    const tableEndY = 54 + bom.rows.length * 10;
    const noteY = Math.max(drawingHeight + 20, tableEndY + 32);
    const height = Math.max(drawingHeight + 96, noteY + 34);
    const out = [];
    out.push('<?xml version="1.0" encoding="UTF-8"?>');
    out.push('<svg xmlns="http://www.w3.org/2000/svg" width="' + f(width, 1) + 'mm" height="' + f(height, 1) + 'mm" viewBox="0 0 ' + f(width, 1) + ' ' + f(height, 1) + '">');
    out.push('<rect width="100%" height="100%" fill="#fffaf0"/>');
    out.push('<style>text{font-family:Verdana,Arial,sans-serif;fill:#182026}.tiny{font-size:4px}.label{font-size:6px}.title{font-size:12px;font-weight:bold}.u{stroke:#c43d32}.v{stroke:#2166ac}.boundary{stroke:#20242a;stroke-width:2.6;fill:none}</style>');
    out.push('<text x="18" y="13" class="title">Hyperbolic paraboloid string template</text>');
    out.push('<text x="18" y="21" class="label">z = x²/a² − y²/b²; a=' + f(bom.params.a) + ', b=' + f(bom.params.b) + ', span=' + f(bom.params.span) + '; units: mm</text>');
    const poly = corners.map(function (p) { const q = project(p); return f(q.x) + ',' + f(q.y); }).join(' ');
    out.push('<polygon points="' + poly + '" class="boundary"/>');
    bom.rows.forEach(function (row) {
      const s = project(row.start), e = project(row.end);
      out.push('<line x1="' + f(s.x) + '" y1="' + f(s.y) + '" x2="' + f(e.x) + '" y2="' + f(e.y) + '" class="' + row.family + '" stroke-width="0.42"/>');
    });
    bom.rows.forEach(function (row) {
      const s = project(row.start);
      out.push('<text x="' + f(s.x + 2) + '" y="' + f(s.y - 2) + '" class="tiny">' + esc(row.id) + '</text>');
      out.push('<circle cx="' + f(s.x) + '" cy="' + f(s.y) + '" r="1.15" fill="' + (row.family === 'u' ? '#c43d32' : '#2166ac') + '"/>');
    });
    const tableX = drawingWidth + 8;
    out.push('<text x="' + tableX + '" y="32" class="label" font-weight="bold">Exact string BOM</text>');
    out.push('<text x="' + tableX + '" y="42" class="tiny">cut = geometry length + 20 mm allowance</text>');
    let y = 54;
    bom.rows.forEach(function (row) {
      out.push('<text x="' + tableX + '" y="' + f(y) + '" class="tiny">' + esc(row.id) + '  L=' + f(row.exactLength, 2) + ' mm  cut=' + f(row.suggestedCutLength, 2) + ' mm</text>');
      y += 10;
    });
    out.push('<text x="' + tableX + '" y="' + f(y + 8) + '" class="tiny">total exact: ' + f(bom.totalExactLength, 2) + ' mm</text>');
    out.push('<text x="' + tableX + '" y="' + f(y + 18) + '" class="tiny">total suggested: ' + f(bom.totalSuggestedLength, 2) + ' mm</text>');
    out.push('<text x="18" y="' + f(noteY) + '" class="label">Assembly sequence: install all red U-family strings first, then all blue V-family strings. Match labels to indexed frame valleys.</text>');
    out.push('<text x="18" y="' + f(noteY + 12) + '" class="tiny">Generated deterministically from parameters only; no external resources or machine-specific paths.</text>');
    out.push('</svg>');
    return out.join('\n') + '\n';
  }

  window.HyparSvg = { renderAssemblySvg: renderAssemblySvg };
}());
