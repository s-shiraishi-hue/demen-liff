// 車両のギャラリー：車種ごとの模型を台の上に並べる。写真ではなく形で見分けるためのもの
(function () {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const std = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.08, ...opts });
  const GLASS = () => std(0x14213f, { roughness: 0.15, metalness: 0.5 });
  const DARK = () => std(0x1b1d22, { roughness: 0.85 });

  function box(group, w, h, d, x, y, z, mat) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    group.add(m);
    return m;
  }
  // 横から見た形を、車幅ぶん押し出す
  function profile(group, pts, width, mat, inset = 0) {
    const s = new THREE.Shape();
    pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: width - inset, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2 });
    g.translate(0, 0, -(width - inset) / 2);
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    group.add(m);
    return m;
  }
  function wheels(group, xs, width, r = 0.2) {
    const tire = DARK(), hub = std(0xc9ced6, { metalness: 0.7, roughness: 0.3 });
    xs.forEach(x => [-1, 1].forEach(side => {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.15, 20), tire);
      t.rotation.x = Math.PI / 2;
      t.position.set(x, r, side * (width / 2));
      t.castShadow = true;
      group.add(t);
      const h = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.16, 14), hub);
      h.rotation.x = Math.PI / 2;
      h.position.copy(t.position);
      group.add(h);
    }));
  }
  function lights(group, frontX, y, width) {
    const lamp = std(0xfff4c2, { emissive: 0xffe9a0, emissiveIntensity: 0.7 });
    [-1, 1].forEach(s => box(group, 0.03, 0.1, 0.2, frontX + 0.03, y, s * (width / 2 - 0.16), lamp));
    box(group, 0.03, 0.09, width * 0.5, frontX + 0.03, y - 0.04, 0, DARK());
  }
  // 平ボディのトラック（前が＋X）
  function cabTruck(group, { color, cabLen = 0.9, double = false, width = 0.95, wheelR = 0.2, bedLen = 1.5 }) {
    const paint = std(color), front = 1.1, back = front - cabLen - (double ? 0.5 : 0);
    const base = 0.3, top = 1.3;
    profile(group, [[back, base], [front, base], [front, 0.82], [front - 0.22, top], [back, top]], width, paint);
    const glass = GLASS();
    profile(group, [[front - 0.4, 0.86], [front - 0.07, 0.86], [front - 0.26, 1.2], [front - 0.4, 1.2]], width + 0.01, glass);
    box(group, 0.03, 0.34, width - 0.16, front - 0.13, 1.02, 0, glass).rotation.z = -0.42;
    if (double) profile(group, [[back + 0.1, 0.86], [front - 0.47, 0.86], [front - 0.47, 1.2], [back + 0.1, 1.2]], width + 0.01, glass);
    lights(group, front, 0.5, width);
    box(group, front - back + bedLen, 0.08, width * 0.62, (front + back - bedLen) / 2, 0.27, 0, DARK());
    const bedX = back - 0.04 - bedLen / 2;
    box(group, bedLen, 0.06, width + 0.04, bedX, 0.44, 0, std(0xb7bcc4, { metalness: 0.4 }));
    [-1, 1].forEach(s => box(group, bedLen, 0.17, 0.03, bedX, 0.55, s * (width / 2 + 0.01), paint));
    box(group, 0.03, 0.17, width, bedX - bedLen / 2, 0.55, 0, paint);
    box(group, 0.04, 0.42, width, back - 0.06, 0.68, 0, std(0x3a3f47));
    wheels(group, [front - 0.34, bedX - bedLen * 0.18], width, wheelR);
    return { bedX, bedLen, back, width };
  }
  function van(group, { color, length = 2.5, width = 0.95, height = 1.25 }) {
    const paint = std(color), f = length / 2, b = -length / 2, base = 0.26;
    profile(group, [[b, base], [f, base], [f, 0.68], [f - 0.32, height], [b + 0.05, height], [b, height - 0.1]], width, paint);
    const glass = GLASS();
    profile(group, [[b + 0.18, 0.74], [f - 0.52, 0.74], [f - 0.52, height - 0.12], [b + 0.18, height - 0.12]], width + 0.01, glass);
    profile(group, [[f - 0.46, 0.74], [f - 0.09, 0.74], [f - 0.36, height - 0.12], [f - 0.46, height - 0.12]], width + 0.01, glass);
    box(group, 0.03, 0.4, width - 0.14, f - 0.18, 0.93, 0, glass).rotation.z = -0.62;
    box(group, 0.03, 0.36, width - 0.2, b - 0.01, 0.9, 0, glass);
    lights(group, f, 0.46, width);
    box(group, 0.05, 0.1, width, b - 0.01, 0.34, 0, DARK());
    wheels(group, [f - 0.5, b + 0.48], width);
  }
  function car(group, { color, length = 2.3, width = 0.92 }) {
    const paint = std(color), f = length / 2, b = -length / 2;
    profile(group, [[b, 0.26], [f, 0.26], [f, 0.52], [f - 0.55, 0.62], [f - 0.95, 0.98], [b + 0.5, 0.98], [b + 0.08, 0.66], [b, 0.6]], width, paint);
    const glass = GLASS();
    profile(group, [[f - 0.86, 0.66], [f - 0.62, 0.66], [f - 0.94, 0.92], [f - 0.86, 0.92]], width + 0.01, glass);
    profile(group, [[b + 0.34, 0.66], [f - 0.92, 0.66], [f - 0.92, 0.92], [b + 0.5, 0.92]], width + 0.01, glass);
    lights(group, f, 0.42, width);
    wheels(group, [f - 0.42, b + 0.42], width, 0.17);
  }

  function makeVehicle(type, color) {
    const g = new THREE.Group();
    if (type === 'unic') {
      const t = cabTruck(g, { color, cabLen: 1, wheelR: 0.24, width: 1.05, bedLen: 1.7 });
      const red = std(0xc62828), steel = std(0xd6d9de, { metalness: 0.5 });
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.56, 16), red);
      post.position.set(t.back - 0.22, 0.78, 0);
      post.castShadow = true;
      g.add(post);
      const boom = box(g, 1.65, 0.11, 0.11, t.back - 0.92, 1.28, 0, red);
      boom.rotation.z = -0.32;
      const boom2 = box(g, 0.75, 0.07, 0.07, t.back - 1.7, 1.54, 0, steel);
      boom2.rotation.z = -0.32;
      box(g, 0.02, 0.32, 0.02, t.back - 2.06, 1.48, 0, DARK());
      box(g, 0.08, 0.08, 0.08, t.back - 2.06, 1.3, 0, std(0xffd43d));
      box(g, 0.05, 0.14, t.width + 0.3, t.back - 0.22, 0.32, 0, red);
    } else if (type === 'wcab') cabTruck(g, { color, double: true, cabLen: 0.72, bedLen: 1.15 });
    else if (type === 'flat') cabTruck(g, { color, cabLen: 0.85, bedLen: 1.75 });
    else if (type === 'kei') {
      g.scale.setScalar(0.82);
      cabTruck(g, { color, cabLen: 0.8, width: 0.9, bedLen: 1.15, wheelR: 0.16 });
    } else if (type === 'keivan') { g.scale.setScalar(0.85); van(g, { color, length: 2.1, width: 0.9, height: 1.3 }); }
    else if (type === 'hiace') van(g, { color, length: 2.85, width: 1, height: 1.3 });
    else car(g, { color });
    return g;
  }

  const typeOf = name => /ユニック/.test(name) ? 'unic' : /[WＷ]キャブ/.test(name) ? 'wcab' : /軽トラ/.test(name) ? 'kei' : /軽バン/.test(name) ? 'keivan' : /ハイエース|ロング/.test(name) ? 'hiace' : /AD|プリウス/.test(name) ? 'car' : 'flat';
  const colorOf = v => /ダイナ.*2/.test(v.name) || /プリウス|ダミー/.test(v.name) ? 0xb9bec6 : /キャブ1/.test(v.name) ? 0xe8e0cf : /フロンティア/.test(v.name) ? 0x8ea3c0 : 0xf4f5f7;

  function create({ stage, labels, vehicles, ownerColor, onPick }) {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.setClearColor(0x0b1433);
    renderer.domElement.className = 'vg-canvas';
    stage.prepend(renderer.domElement);
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x0b1433, 26, 60);
    scene.add(new THREE.HemisphereLight(0xdfe9ff, 0x1a2548, 0.85));
    const sun = new THREE.DirectionalLight(0xffffff, 1.1);
    sun.position.set(-10, 20, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, far: 70 });
    scene.add(sun);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0x101c44, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    const camera = new THREE.PerspectiveCamera(32, 2, 0.5, 200);
    const narrow = () => stage.clientWidth < 700;
    const cols = () => (narrow() ? 3 : 5);
    const STEP = 4.9;
    let rows = 1;
    const goal = { x: 0, z: 0, dist: 24, pol: 0.95, az: -0.35 }, now = { ...goal, dist: 34, az: -0.9 };
    const items = vehicles.map((v, i) => {
      const group = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.2, 0.3, 48), new THREE.MeshStandardMaterial({ color: 0x1c2a5c, roughness: 0.35, metalness: 0.35 }));
      base.position.y = 0.15;
      base.receiveShadow = true;
      group.add(base);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.045, 10, 72), new THREE.MeshStandardMaterial({ color: ownerColor(v), emissive: ownerColor(v), emissiveIntensity: 0.9 }));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.3;
      group.add(ring);
      const figure = makeVehicle(typeOf(v.name), colorOf(v));
      figure.position.y = 0.31;
      figure.rotation.y = i * 0.5;
      const label = document.createElement('button');
      label.type = 'button';
      label.className = 'vg-label';
      label.textContent = v.name;
      label.style.setProperty('--owner', `#${ownerColor(v).toString(16).padStart(6, '0')}`);
      label.addEventListener('click', () => select(i, true));
      labels.append(label);
      group.add(figure);
      scene.add(group);
      return { v, group, figure, base, label, pos: new THREE.Vector3(), lift: 0, spin: 0 };
    });
    const layout = () => {
      const c = cols();
      rows = Math.ceil(items.length / c);
      items.forEach((it, i) => {
        const row = Math.floor(i / c), col = i % c;
        it.group.position.set((col - (c - 1) / 2) * STEP, 0, (row - (rows - 1) / 2) * STEP);
      });
      const fit = Math.max(c * 7.6, rows * 9);
      goal.dist = now.selected != null ? goal.dist : fit;
      goal.home = fit;
    };
    let hovered = -1, selected = -1;
    function select(i, fly) {
      selected = i;
      items.forEach((it, n) => it.label.classList.toggle('is-on', n === i));
      if (i >= 0) {
        onPick?.(items[i].v);
        if (fly) { goal.x = items[i].group.position.x; goal.z = items[i].group.position.z; goal.dist = 13; }
      }
    }
    const resize = () => {
      const w = stage.clientWidth, h = stage.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      layout();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(stage);
    resize();
    const ray = new THREE.Raycaster();
    const pick = e => {
      const r = stage.getBoundingClientRect();
      ray.setFromCamera({ x: (e.clientX - r.left) / r.width * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 }, camera);
      const hits = ray.intersectObjects(items.map(it => it.group), true);
      if (!hits.length) return -1;
      let o = hits[0].object;
      while (o.parent && !items.some(it => it.group === o)) o = o.parent;
      return items.findIndex(it => it.group === o);
    };
    let down = false, moved = 0, px = 0, py = 0, mode = 'rotate';
    const onDown = e => {
      if (e.target.closest('button, a') || (e.button !== 0 && e.button !== 2)) return;
      down = true; moved = 0; px = e.clientX; py = e.clientY;
      mode = e.button === 2 ? 'pan' : 'rotate';
      stage.classList.add('is-grabbing');
    };
    const onPointerMove = e => {
      if (down) {
        const dx = e.clientX - px, dy = e.clientY - py;
        px = e.clientX; py = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
        if (mode === 'rotate') { goal.az -= dx * 0.005; goal.pol = clamp(goal.pol - dy * 0.004, 0.3, 1.4); now.az = goal.az; now.pol = goal.pol; }
        else {
          const unit = 2 * now.dist * Math.tan(camera.fov * Math.PI / 360) / Math.max(1, stage.clientHeight), s = Math.sin(now.az), c = Math.cos(now.az);
          goal.x += -c * dx * unit - s * dy * unit; goal.z += s * dx * unit - c * dy * unit;
        }
        return;
      }
      if (!e.target.closest?.('.vg-canvas')) { hovered = -1; return; }
      hovered = pick(e);
      stage.classList.toggle('is-hot', hovered >= 0);
    };
    const onUp = e => {
      if (!down) return;
      down = false;
      stage.classList.remove('is-grabbing');
      if (moved < 5 && e.type === 'pointerup') { const i = pick(e); if (i >= 0) select(i, true); else { select(-1); goal.x = 0; goal.z = 0; goal.dist = goal.home; onPick?.(null); } }
    };
    const onWheel = e => { e.preventDefault(); goal.dist = clamp(goal.dist * Math.pow(1.0016, clamp(e.deltaY, -300, 300)), 7, 90); };
    const onContext = e => e.preventDefault();
    stage.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    stage.addEventListener('wheel', onWheel, { passive: false });
    stage.addEventListener('contextmenu', onContext);
    let alive = true, last = 0;
    const v = new THREE.Vector3();
    const frame = t => {
      if (!alive) return;
      if (!stage.isConnected) { destroy(); return; }
      requestAnimationFrame(frame);
      const dt = Math.min(0.05, (t - last) / 1000 || 0.016);
      last = t;
      const ease = reduced ? 1 : 1 - Math.pow(0.02, dt);
      ['x', 'z', 'dist', 'pol', 'az'].forEach(k => { now[k] += (goal[k] - now[k]) * ease; });
      camera.position.set(now.x + now.dist * Math.sin(now.pol) * Math.sin(now.az), now.dist * Math.cos(now.pol), now.z + now.dist * Math.sin(now.pol) * Math.cos(now.az));
      camera.lookAt(now.x, 0.6, now.z);
      camera.updateMatrixWorld();
      const w = stage.clientWidth, h = stage.clientHeight;
      items.forEach((it, i) => {
        const hot = i === hovered || i === selected;
        it.spin += ((hot ? 1.1 : 0.22) - it.spin) * Math.min(1, dt * 4);
        if (!reduced) it.figure.rotation.y += it.spin * dt;
        it.lift += ((hot ? 0.35 : 0) - it.lift) * Math.min(1, dt * 7);
        it.figure.position.y = 0.31 + it.lift;
        v.set(it.group.position.x, 0, it.group.position.z + 2.3).project(camera);
        const off = v.z > 1 || v.x < -1.1 || v.x > 1.1 || v.y < -1.1 || v.y > 1.1;
        it.label.style.visibility = off ? 'hidden' : 'visible';
        if (!off) it.label.style.transform = `translate3d(${((v.x + 1) / 2 * w).toFixed(1)}px, ${((1 - v.y) / 2 * h).toFixed(1)}px, 0) translate(-50%, -50%)`;
      });
      renderer.render(scene, camera);
    };
    requestAnimationFrame(frame);
    function destroy() {
      alive = false;
      ro.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      scene.traverse(o => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
      renderer.dispose();
    }
    return { destroy, select, home() { select(-1); goal.x = 0; goal.z = 0; goal.dist = goal.home; } };
  }
  // 車両のカード用に、模型を1枚の絵にする（2026-11-26 白石さん「こういう見せ方」：白い背景に斜め前から）。同じ形と色は1回だけ描く
  const snapCache = {};
  let snapRenderer = null;
  function snapshot(name, w = 480, h = 300) {
    const type = typeOf(name), key = `${type}|${w}|${h}`;
    if (snapCache[key]) return snapCache[key];
    try {
      if (!snapRenderer) {
        snapRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
        snapRenderer.outputEncoding = THREE.sRGBEncoding;
        snapRenderer.setClearColor(0x000000, 0);
      }
      snapRenderer.setPixelRatio(2);
      snapRenderer.setSize(w, h, false);
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa3b5, 1.05));
      const sun = new THREE.DirectionalLight(0xffffff, 0.75);
      sun.position.set(6, 10, 8);
      scene.add(sun);
      const fig = makeVehicle(type, 0xf4f5f7);
      fig.rotation.y = -0.55;
      scene.add(fig);
      const box = new THREE.Box3().setFromObject(fig), c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
      const cam = new THREE.PerspectiveCamera(26, w / h, 0.1, 100);
      const dist = Math.max(size.x, size.z) * 1.5 + 0.6; // 車に寄せる（小さい枠でも車が大きく見えるように 2026-12-23）
      cam.position.set(c.x + dist * 0.35, c.y + dist * 0.28, c.z + dist * 0.9);
      cam.lookAt(c.x, c.y - 0.05, c.z);
      snapRenderer.render(scene, cam);
      snapCache[key] = snapRenderer.domElement.toDataURL('image/png');
      scene.traverse(o => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
      return snapCache[key];
    } catch (e) { return ''; }
  }
  // 車両の詳細用：1台を台の上でゆっくり回す。つかむと左右に回せる（2026-12-23）
  function spin(stage, name) {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    stage.append(renderer.domElement);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa3b5, 1.0));
    const sun = new THREE.DirectionalLight(0xffffff, 0.85);
    sun.position.set(5, 9, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 30 });
    scene.add(sun);
    const fig = makeVehicle(typeOf(name), colorOf({ name }));
    fig.traverse(o => { if (o.isMesh) o.castShadow = true; });
    const b0 = new THREE.Box3().setFromObject(fig), c0 = b0.getCenter(new THREE.Vector3()), size = b0.getSize(new THREE.Vector3());
    fig.position.x -= c0.x; fig.position.z -= c0.z;
    const turn = new THREE.Group();
    turn.add(fig);
    scene.add(turn);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(6, 48), new THREE.ShadowMaterial({ opacity: 0.18 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = b0.min.y;
    floor.receiveShadow = true;
    scene.add(floor);
    const cam = new THREE.PerspectiveCamera(26, 2, 0.1, 100);
    const dist = Math.max(size.x, size.z) * 1.75 + 1.2;
    cam.position.set(0, c0.y + dist * 0.3, dist);
    cam.lookAt(0, c0.y - 0.05, 0);
    let rot = -0.6, vel = reduced ? 0 : 0.35, drag = false, px = 0, raf = 0, last = 0, dead = false;
    const resize = () => { const w = stage.clientWidth || 300, h = stage.clientHeight || 180; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); if (reduced) draw(); };
    const draw = () => { turn.rotation.y = rot; renderer.render(scene, cam); };
    const frame = t => {
      if (dead) return;
      // 窓が閉じた・中身が入れ替わったら、自分で片づける（close の合図が来ない所があるため）
      const dg = stage.closest('dialog');
      if (!el.isConnected || (dg && !dg.open)) { api.destroy(); return; }
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (t - last) / 1000 || 0.016); last = t;
      if (!drag) rot += vel * dt;
      draw();
    };
    const el = renderer.domElement;
    const down = e => { drag = true; px = e.clientX; el.setPointerCapture?.(e.pointerId); };
    const move = e => { if (!drag) return; rot += (e.clientX - px) * 0.012; px = e.clientX; if (reduced) draw(); };
    const up = () => { drag = false; };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.style.touchAction = 'pan-y'; el.style.cursor = 'grab';
    const ro = new ResizeObserver(resize);
    ro.observe(stage);
    resize();
    if (reduced) draw(); else raf = requestAnimationFrame(frame);
    const api = { destroy() { if (dead) return; dead = true; cancelAnimationFrame(raf); ro.disconnect(); scene.traverse(o => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); renderer.dispose(); el.remove(); } };
    return api;
  }
  window.Figures3D = { supported: () => { try { return !!window.THREE && !!document.createElement('canvas').getContext('webgl'); } catch (e) { return false; } }, create, snapshot, spin, typeOf };
})();
