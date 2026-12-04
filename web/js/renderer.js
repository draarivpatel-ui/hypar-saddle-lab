(function () {
  'use strict';

  function rotatePoint(p, yaw, pitch) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const x1 = p.x * cy - p.y * sy;
    const y1 = p.x * sy + p.y * cy;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    return { x: x1, y: y1 * cp - p.z * sp, z: y1 * sp + p.z * cp, source: p };
  }

  function create(canvas) {
    const ctx = canvas.getContext('2d');
    const state = {
      yaw: -0.72,
      pitch: 0.82,
      zoom: 1,
      params: null,
      showU: true,
      showV: true,
      showSurface: true,
      showLabels: true,
      dirty: true
    };

    function resize() {
      const ratio = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width * ratio));
      const h = Math.max(1, Math.floor(rect.height * ratio));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      return { w: w, h: h, ratio: ratio };
    }

    function set(next) {
      Object.assign(state, next || {});
      state.dirty = true;
      render();
    }

    function buildScene() {
      const M = window.HyparMath;
      const p = state.params;
      const s = p.span;
      const quads = [];
      const n = 18;
      if (state.showSurface) {
        for (let iu = 0; iu < n; iu += 1) {
          for (let iv = 0; iv < n; iv += 1) {
            const u0 = -s + 2 * s * iu / n, u1 = -s + 2 * s * (iu + 1) / n;
            const v0 = -s + 2 * s * iv / n, v1 = -s + 2 * s * (iv + 1) / n;
            const pts = [M.uvToPoint(u0, v0, p.a, p.b), M.uvToPoint(u1, v0, p.a, p.b), M.uvToPoint(u1, v1, p.a, p.b), M.uvToPoint(u0, v1, p.a, p.b)];
            const mid = pts.reduce(function (acc, q) { return { x: acc.x + q.x / 4, y: acc.y + q.y / 4, z: acc.z + q.z / 4 }; }, { x: 0, y: 0, z: 0 });
            quads.push({ points: pts, curvature: M.curvatureAt(mid.x, mid.y, p.a, p.b).gaussian, mid: mid });
          }
        }
      }
      const bom = M.buildStringBOM(p);
      return { quads: quads, rows: bom.rows, corners: M.patchCorners(p), bom: bom };
    }

    function projectFactory(scene, w, h) {
      const all = scene.corners.concat(scene.rows.reduce(function (acc, row) { return acc.concat([row.start, row.end]); }, []));
      const maxR = Math.max.apply(null, all.map(function (p) { return Math.sqrt(p.x * p.x + p.y * p.y + p.z * p.z); }));
      const scale = Math.min(w, h) * 0.36 * state.zoom / Math.max(1, maxR);
      return function (p) {
        const r = rotatePoint(p, state.yaw, state.pitch);
        return { sx: w / 2 + r.x * scale, sy: h / 2 - r.z * scale, depth: r.y, rotated: r };
      };
    }

    function drawLine(project, a, b, color, width, dash) {
      const pa = project(a), pb = project(b);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash || []);
      ctx.beginPath(); ctx.moveTo(pa.sx, pa.sy); ctx.lineTo(pb.sx, pb.sy); ctx.stroke();
      ctx.setLineDash([]);
    }

    function render() {
      if (!state.params) return;
      const size = resize(), w = size.w, h = size.h, ratio = size.ratio;
      const scene = buildScene();
      const project = projectFactory(scene, w, h);
      ctx.clearRect(0, 0, w, h);
      const gradient = ctx.createLinearGradient(0, 0, 0, h);
      gradient.addColorStop(0, '#17212d'); gradient.addColorStop(1, '#0a0f16');
      ctx.fillStyle = gradient; ctx.fillRect(0, 0, w, h);
      ctx.save();
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';

      // Reference plane and axes.
      drawLine(project, { x: -70, y: 0, z: 0 }, { x: 70, y: 0, z: 0 }, 'rgba(255,255,255,.15)', ratio, [5 * ratio, 5 * ratio]);
      drawLine(project, { x: 0, y: -70, z: 0 }, { x: 0, y: 70, z: 0 }, 'rgba(255,255,255,.15)', ratio, [5 * ratio, 5 * ratio]);

      const shaded = scene.quads.map(function (q) {
        const pts = q.points.map(project);
        const depth = pts.reduce(function (s, p) { return s + p.depth; }, 0) / pts.length;
        return { q: q, pts: pts, depth: depth };
      }).sort(function (a, b) { return a.depth - b.depth; });

      shaded.forEach(function (item) {
        const intensity = Math.max(0, Math.min(1, 0.54 + item.depth / 170));
        const blue = Math.round(84 + intensity * 72);
        ctx.fillStyle = 'rgba(' + Math.round(54 + intensity * 46) + ',' + blue + ',' + Math.round(118 + intensity * 70) + ',0.48)';
        ctx.strokeStyle = 'rgba(255,255,255,0.09)';
        ctx.lineWidth = ratio * 0.45;
        ctx.beginPath();
        item.pts.forEach(function (p, i) { if (i) ctx.lineTo(p.sx, p.sy); else ctx.moveTo(p.sx, p.sy); });
        ctx.closePath(); ctx.fill(); ctx.stroke();
      });

      // Boundary skew quadrilateral.
      for (let i = 0; i < 4; i += 1) drawLine(project, scene.corners[i], scene.corners[(i + 1) % 4], '#f4f0df', 3.2 * ratio);

      scene.rows.forEach(function (row) {
        const enabled = row.family === 'u' ? state.showU : state.showV;
        if (!enabled) return;
        drawLine(project, row.start, row.end, row.family === 'u' ? '#ff6759' : '#55a7ff', 1.45 * ratio);
      });

      if (state.showLabels) {
        ctx.font = String(10 * ratio) + 'px Verdana, sans-serif';
        scene.rows.forEach(function (row) {
          const enabled = row.family === 'u' ? state.showU : state.showV;
          if (!enabled) return;
          const p = project(row.start);
          ctx.fillStyle = row.family === 'u' ? '#ffb0a9' : '#aed4ff';
          ctx.fillText(row.id, p.sx + 4 * ratio, p.sy - 4 * ratio);
        });
      }

      const kCenter = window.HyparMath.curvatureAt(0, 0, state.params.a, state.params.b);
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.font = String(11 * ratio) + 'px Verdana, sans-serif';
      const kText = 'K(0,0) = ' + kCenter.gaussian.toExponential(5) + ' mm⁻²';
      const hText = 'H(0,0) = ' + kCenter.mean.toExponential(5) + ' mm⁻¹';
      if (ctx.measureText(kText + '   ' + hText).width <= w - 28 * ratio) {
        ctx.fillText(kText + '   ' + hText, 14 * ratio, h - 15 * ratio);
      } else {
        ctx.fillText(kText, 14 * ratio, h - 31 * ratio);
        ctx.fillText(hText, 14 * ratio, h - 13 * ratio);
      }
      ctx.restore();
      state.dirty = false;
    }

    let dragging = false, lastX = 0, lastY = 0;
    canvas.addEventListener('pointerdown', function (event) {
      dragging = true; lastX = event.clientX; lastY = event.clientY; canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', function (event) {
      if (!dragging) return;
      const dx = event.clientX - lastX, dy = event.clientY - lastY;
      lastX = event.clientX; lastY = event.clientY;
      state.yaw += dx * 0.008;
      state.pitch = Math.max(-1.45, Math.min(1.45, state.pitch + dy * 0.008));
      render();
    });
    canvas.addEventListener('pointerup', function () { dragging = false; });
    canvas.addEventListener('pointercancel', function () { dragging = false; });
    canvas.addEventListener('wheel', function (event) {
      event.preventDefault();
      state.zoom = Math.max(0.45, Math.min(2.8, state.zoom * (event.deltaY < 0 ? 1.08 : 0.925)));
      render();
    }, { passive: false });
    canvas.addEventListener('keydown', function (event) {
      const rotateStep = event.shiftKey ? 0.18 : 0.07;
      let handled = true;
      if (event.key === 'ArrowLeft') state.yaw -= rotateStep;
      else if (event.key === 'ArrowRight') state.yaw += rotateStep;
      else if (event.key === 'ArrowUp') state.pitch = Math.max(-1.45, Math.min(1.45, state.pitch - rotateStep));
      else if (event.key === 'ArrowDown') state.pitch = Math.max(-1.45, Math.min(1.45, state.pitch + rotateStep));
      else if (event.key === '+' || event.key === '=') state.zoom = Math.min(2.8, state.zoom * 1.08);
      else if (event.key === '-' || event.key === '_') state.zoom = Math.max(0.45, state.zoom * 0.925);
      else handled = false;
      if (handled) {
        event.preventDefault();
        render();
      }
    });
    window.addEventListener('resize', render);

    return { set: set, render: render, state: state };
  }

  window.HyparRenderer = { create: create };
}());
