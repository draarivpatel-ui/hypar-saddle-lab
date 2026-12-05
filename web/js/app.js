(function () {
  'use strict';

  const $ = function (id) { return document.getElementById(id); };
  const controls = {
    a: $('a'), b: $('b'), span: $('span'), count: $('count'),
    showU: $('showU'), showV: $('showV'), showSurface: $('showSurface'), showLabels: $('showLabels')
  };
  const renderer = window.HyparRenderer.create($('studioCanvas'));

  function currentParams() {
    return window.HyparMath.params({
      a: controls.a.value,
      b: controls.b.value,
      span: controls.span.value,
      countU: controls.count.value,
      countV: controls.count.value
    });
  }

  function download(filename, data, type) {
    const blob = data instanceof Blob ? data : new Blob([data], { type: type || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function update() {
    const p = currentParams();
    $('aValue').textContent = Number(p.a).toFixed(1);
    $('bValue').textContent = Number(p.b).toFixed(1);
    $('spanValue').textContent = Number(p.span).toFixed(2);
    $('countValue').textContent = String(p.countU);

    renderer.set({
      params: p,
      showU: controls.showU.checked,
      showV: controls.showV.checked,
      showSurface: controls.showSurface.checked,
      showLabels: controls.showLabels.checked
    });

    const bom = window.HyparMath.buildStringBOM(p);
    const center = window.HyparMath.curvatureAt(0, 0, p.a, p.b);
    $('kCenter').textContent = center.gaussian.toExponential(6) + ' mm⁻²';
    $('hCenter').textContent = center.mean.toExponential(6) + ' mm⁻¹';
    $('stringTotal').textContent = bom.totalExactLength.toFixed(2) + ' mm exact / ' + bom.totalSuggestedLength.toFixed(2) + ' mm with allowance';

    const frameX = 2 * p.a * p.span + 2 * window.HyparCAD.FRAME_DEFAULTS.blockOutward;
    const frameY = 2 * p.b * p.span + 2 * window.HyparCAD.FRAME_DEFAULTS.blockOutward;
    const fits = frameX <= 180 && frameY <= 180;
    $('bedFit').textContent = frameX.toFixed(1) + ' × ' + frameY.toFixed(1) + ' mm ' + (fits ? '(fits 180 × 180)' : '(does not fit 180 × 180)');
    $('bedFit').className = fits ? 'ok' : 'bad';

    const rows = bom.rows.map(function (row) {
      return '<tr><td>' + row.id + '</td><td>' + row.family + '</td><td>' + row.exactLength.toFixed(3) + '</td><td>' + row.suggestedCutLength.toFixed(3) + '</td></tr>';
    }).join('');
    $('bomBody').innerHTML = rows;
    $('statusLine').textContent = 'Updated offline at runtime; no network resources are used.';
  }

  Object.keys(controls).forEach(function (key) {
    controls[key].addEventListener('input', update);
    controls[key].addEventListener('change', update);
  });

  $('resetView').addEventListener('click', function () {
    renderer.set({ yaw: -0.72, pitch: 0.82, zoom: 1 });
  });
  document.querySelectorAll('[data-view]').forEach(function (button) {
    button.addEventListener('click', function () {
      const state = renderer.state;
      const action = button.getAttribute('data-view');
      const step = 0.14;
      if (action === 'left') renderer.set({ yaw: state.yaw - step });
      else if (action === 'right') renderer.set({ yaw: state.yaw + step });
      else if (action === 'up') renderer.set({ pitch: Math.max(-1.45, state.pitch - step) });
      else if (action === 'down') renderer.set({ pitch: Math.min(1.45, state.pitch + step) });
      else if (action === 'zoom-in') renderer.set({ zoom: Math.min(2.8, state.zoom * 1.12) });
      else if (action === 'zoom-out') renderer.set({ zoom: Math.max(0.45, state.zoom * 0.9) });
    });
  });
  function exportCad(kind) {
    const p = currentParams();
    try {
      $('statusLine').textContent = 'Generating exact fused ' + kind + ' geometry…';
      const mesh = kind === 'frame' ? window.HyparGeometry.frameMesh(p) : window.HyparGeometry.cradleMesh(p);
      download((kind === 'frame' ? 'hypar-frame-a' : 'hypar-display-cradle-a') + p.a + '-b' + p.b + '-s' + p.span + '.stl', window.HyparGeometry.writeBinarySTL(mesh));
      $('statusLine').textContent = 'Generated exact fused ' + kind + ' STL offline.';
    } catch (error) {
      $('statusLine').textContent = 'CAD export rejected: ' + error.message;
    }
  }
  $('exportFrame').addEventListener('click', function () { exportCad('frame'); });
  $('exportCradle').addEventListener('click', function () { exportCad('cradle'); });
  $('exportSvg').addEventListener('click', function () {
    download('hypar-assembly-template.svg', window.HyparSvg.renderAssemblySvg(currentParams()), 'image/svg+xml');
  });
  $('exportBom').addEventListener('click', function () {
    download('hypar-string-bom.json', JSON.stringify(window.HyparMath.buildStringBOM(currentParams()), null, 2) + '\n', 'application/json');
  });

  $('proof').textContent = 'u=x/a+y/b and v=x/a−y/b imply z=uv. Fixed u or fixed v gives a line with constant derivative, so both ruling families lie exactly on z=x²/a²−y²/b². For the graph, K=−4/(a²b²(1+4x²/a⁴+4y²/b⁴)²)<0 everywhere.';

  update();
}());
