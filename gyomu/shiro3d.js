// 会社の AI キャラ「しろ」（2026-11-26 白石さん「PC の業務管理ページの隅に置いて」）
// 元の絵：shiro/workspace/character/shiro-3d.html（three.js r128）。組み立てはそのまま関数にした。
// 右下に小さく置いて、ふわふわ揺れるだけ。押すと大きい枠が開き、指（マウス）で回せる。表情4つ・トントン。
// 画面にないとき・別のタブのときは描かない。「動きを減らす」設定のときは揺らさない
(function () {
  if (!window.THREE) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function build() {
    const C = {
      white: new THREE.MeshStandardMaterial({ color: 0xFFFFFF, roughness: .55, emissive: 0xFFF6E0, emissiveIntensity: .18 }),
      rim: new THREE.MeshStandardMaterial({ color: 0xFFFFFF, roughness: .6, emissive: 0xFFEFC8, emissiveIntensity: .22 }),
      ink: new THREE.MeshStandardMaterial({ color: 0x3B4466, roughness: .35 }),
      hi: new THREE.MeshBasicMaterial({ color: 0xFFFFFF }),
      cheek: new THREE.MeshBasicMaterial({ color: 0xFFB27A, transparent: true, opacity: .55, depthWrite: false }),
      navy: new THREE.MeshStandardMaterial({ color: 0x18224A, roughness: .5, metalness: .15 }),
      rib: new THREE.MeshStandardMaterial({ color: 0x4E5D90, roughness: .4, metalness: .3 }),
      gold: new THREE.MeshStandardMaterial({ color: 0xFFD43D, roughness: .4, metalness: .2, emissive: 0x6B4E00, emissiveIntensity: .15 }),
      galv: new THREE.MeshStandardMaterial({ color: 0xC9D1DE, roughness: .28, metalness: .75, side: THREE.DoubleSide }),
      wood: new THREE.MeshStandardMaterial({ color: 0xC98B4A, roughness: .7 }),
      mouth: new THREE.MeshBasicMaterial({ color: 0xE87A6A, side: THREE.DoubleSide }),
      drop: new THREE.MeshStandardMaterial({ color: 0x8FD3FF, roughness: .1, transparent: true, opacity: .9 }),
      sign: new THREE.MeshStandardMaterial({ color: 0xFFD43D, roughness: .4 }),
    };
    const outlineMat = new THREE.ShaderMaterial({
      uniforms: { c: { value: new THREE.Color(0x4A5070) }, t: { value: 0.028 } },
      vertexShader: 'uniform float t; void main(){ vec3 p = position + normal * t; gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.0); }',
      fragmentShader: 'uniform vec3 c; void main(){ gl_FragColor = vec4(c,1.0); }',
      side: THREE.BackSide,
    });
    const mesh = (geo, mat, outline) => { const m = new THREE.Mesh(geo, mat); if (outline) m.add(new THREE.Mesh(geo, outlineMat)); return m; };
    const onSurface = (obj, x, y, r) => { const z = Math.sqrt(Math.max(0, r * r - x * x - y * y)); obj.position.set(x, y, z); obj.lookAt(x * 2, y * 2, z * 2); return obj; };
    const shiro = new THREE.Group(), root = new THREE.Group();
    root.add(shiro);
    // 後ろの光
    const cv = document.createElement('canvas'); cv.width = cv.height = 256;
    const g = cv.getContext('2d'), rg = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    rg.addColorStop(0, 'rgba(255,224,138,.65)'); rg.addColorStop(1, 'rgba(255,224,138,0)'); g.fillStyle = rg; g.fillRect(0, 0, 256, 256);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthWrite: false, transparent: true }));
    glow.scale.set(4.4, 4.4, 1); glow.position.set(0, 0, -0.4); shiro.add(glow);
    // 体
    const body = mesh(new THREE.SphereGeometry(1, 48, 32), C.white, true); body.scale.set(1, 1, .88); shiro.add(body);
    const rimGeo = new THREE.SphereGeometry(.29, 24, 16);
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, s = mesh(rimGeo, C.rim, true); s.position.set(Math.sin(a) * .98, Math.cos(a) * .98, -.08); s.scale.set(1, 1, .62); shiro.add(s); }
    // 足と手
    const legGeo = new THREE.SphereGeometry(.23, 24, 16);
    [-1, 1].forEach(sx => { const l = mesh(legGeo, C.white, true); l.position.set(sx * .34, -1.3, .12); l.scale.set(1, .8, 1.15); shiro.add(l); });
    const handR = mesh(new THREE.SphereGeometry(.2, 24, 16), C.white, true); handR.position.set(1.22, -.42, .25); handR.scale.set(1, .8, .9); shiro.add(handR);
    const handL = mesh(new THREE.SphereGeometry(.2, 24, 16), C.white, true); handL.scale.set(1, .8, .9);
    // 顔
    const face = {};
    face.normal = new THREE.Group();
    [-1, 1].forEach(sx => { const e = onSurface(new THREE.Mesh(new THREE.SphereGeometry(.095, 20, 14), C.ink), sx * .31, -.02, .9); e.scale.set(1, 1, .45); const h = new THREE.Mesh(new THREE.SphereGeometry(.03, 10, 8), C.hi); h.position.set(.035, .035, .04); e.add(h); face.normal.add(e); });
    const mouthCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(-.1, -.25, 0), new THREE.Vector3(-.05, -.31, 0), new THREE.Vector3(0, -.255, 0), new THREE.Vector3(.05, -.31, 0), new THREE.Vector3(.1, -.25, 0)]);
    const mouthN = new THREE.Mesh(new THREE.TubeGeometry(mouthCurve, 24, .018, 8, false), C.ink); mouthN.position.z = .86; face.normal.add(mouthN);
    face.happy = new THREE.Group();
    [-1, 1].forEach(sx => face.happy.add(onSurface(new THREE.Mesh(new THREE.TorusGeometry(.085, .022, 8, 20, Math.PI), C.ink), sx * .31, -.06, .9)));
    face.happy.add(onSurface(new THREE.Mesh(new THREE.CircleGeometry(.11, 24, Math.PI, Math.PI), C.mouth), 0, -.22, .91));
    face.think = new THREE.Group();
    [-1, 1].forEach(sx => { const e = onSurface(new THREE.Mesh(new THREE.SphereGeometry(.09, 20, 14), C.ink), sx * .31 + .08, .06, .9); e.scale.set(1, 1, .45); const h = new THREE.Mesh(new THREE.SphereGeometry(.028, 10, 8), C.hi); h.position.set(.035, .035, .04); e.add(h); face.think.add(e); });
    const mt = onSurface(new THREE.Mesh(new THREE.CylinderGeometry(.016, .016, .14, 8), C.ink), .04, -.27, .9); mt.rotateZ(Math.PI / 2 + .15); face.think.add(mt);
    const bubble = new THREE.Group();
    const bb = mesh(new THREE.SphereGeometry(.3, 24, 16), C.white, true); bb.scale.set(1.25, 1, .6); bubble.add(bb);
    [-.13, 0, .13].forEach(x => { const d = new THREE.Mesh(new THREE.SphereGeometry(.045, 10, 8), C.ink); d.position.set(x, 0, .18); bubble.add(d); });
    const bs = mesh(new THREE.SphereGeometry(.09, 16, 12), C.white, true); bs.position.set(-.38, -.36, 0); bubble.add(bs);
    bubble.position.set(1.5, 1.35, .3); face.think.add(bubble);
    face.alert = new THREE.Group();
    [-1, 1].forEach(sx => { const w = onSurface(mesh(new THREE.SphereGeometry(.13, 20, 14), C.hi, true), sx * .31, 0, .88); w.scale.set(1, 1, .4); const p = new THREE.Mesh(new THREE.SphereGeometry(.06, 14, 10), C.ink); p.position.z = .1; w.add(p); face.alert.add(w); });
    const ma = onSurface(new THREE.Mesh(new THREE.SphereGeometry(.06, 14, 10), C.ink), 0, -.3, .9); ma.scale.set(.9, 1.2, .4); face.alert.add(ma);
    const sign = new THREE.Group();
    const sd = mesh(new THREE.CylinderGeometry(.3, .3, .08, 32), C.sign, true); sd.rotation.x = Math.PI / 2; sign.add(sd);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(.08, .24, .04), C.navy); bar.position.set(0, .05, .06); sign.add(bar);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(.045, 10, 8), C.navy); dot.position.set(0, -.15, .06); sign.add(dot);
    sign.position.set(-1.45, 1.35, .3); face.alert.add(sign);
    const cheeks = new THREE.Group();
    [-1, 1].forEach(sx => { const c = onSurface(new THREE.Mesh(new THREE.CircleGeometry(.13, 24), C.cheek), sx * .57, -.24, .92); c.scale.set(1, .6, 1); cheeks.add(c); });
    shiro.add(cheeks);
    Object.keys(face).forEach(k => { face[k].visible = k === 'normal'; shiro.add(face[k]); });
    // 帽子（立平の屋根＋雨どい）
    const hat = new THREE.Group(); hat.position.set(0, 1.12, 0); hat.rotation.z = .1; shiro.add(hat);
    const W = .98, H = .98, D = 1.5;
    const tri = new THREE.Shape(); tri.moveTo(-W, 0); tri.lineTo(0, H); tri.lineTo(W, 0); tri.lineTo(-W, 0);
    const roofGeo = new THREE.ExtrudeGeometry(tri, { depth: D, bevelEnabled: true, bevelThickness: .02, bevelSize: .02, bevelSegments: 2 }); roofGeo.translate(0, 0, -D / 2);
    hat.add(new THREE.Mesh(roofGeo, C.navy));
    hat.add(new THREE.LineSegments(new THREE.EdgesGeometry(roofGeo, 30), new THREE.LineBasicMaterial({ color: 0x4A5070 })));
    const slope = Math.atan2(H, W), len = Math.hypot(W, H);
    [-1, 1].forEach(sx => { for (let k = -2; k <= 2; k++) { const r = new THREE.Mesh(new THREE.BoxGeometry(len * .96, .05, .035), C.rib); r.position.set(sx * W / 2 + sx * Math.sin(slope) * .03, H / 2 + Math.cos(slope) * .03, k * .3); r.rotation.z = -sx * slope; hat.add(r); } });
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(.17, .17, D + .1), C.gold); ridge.position.set(0, H - .03, 0); ridge.rotation.z = Math.PI / 4; hat.add(ridge);
    [-1, 1].forEach(sx => {
      const k = new THREE.Mesh(new THREE.BoxGeometry(.14, .05, D + .08), C.galv); k.position.set(sx * (W + .02), -.01, 0); hat.add(k);
      const gut = new THREE.Mesh(new THREE.CylinderGeometry(.1, .1, D + .12, 24, 1, true, -Math.PI / 2, Math.PI), C.galv); gut.rotation.x = Math.PI / 2; gut.position.set(sx * (W + .1), -.03, 0); hat.add(gut);
      [-1, 1].forEach(sz => { const cap = new THREE.Mesh(new THREE.CircleGeometry(.1, 20, Math.PI, Math.PI), C.galv); cap.position.set(sx * (W + .1), -.03, sz * (D + .12) / 2); hat.add(cap); });
    });
    const pipe = mesh(new THREE.CylinderGeometry(.065, .065, 1.05, 20), C.galv, false); pipe.position.set(W + .1, -.58, .66); hat.add(pipe);
    const elbow = mesh(new THREE.CylinderGeometry(.065, .065, .28, 20), C.galv, false); elbow.position.set(W + .2, -1.14, .66); elbow.rotation.z = Math.PI / 3; hat.add(elbow);
    const drop = new THREE.Mesh(new THREE.SphereGeometry(.055, 14, 10), C.drop); drop.scale.set(1, 1.3, 1); hat.add(drop);
    // 板金ハンマー（左手）
    const hammer = new THREE.Group(), pivot = new THREE.Group();
    pivot.position.set(-.92, -.72, .55); shiro.add(pivot); pivot.add(hammer); pivot.add(handL);
    const handle = mesh(new THREE.CylinderGeometry(.055, .065, 1.0, 16), C.wood, true); handle.position.y = .42; hammer.add(handle);
    const head = mesh(new THREE.BoxGeometry(.62, .2, .22), C.galv, false); head.position.set(-.02, .95, 0); hammer.add(head);
    head.add(new THREE.LineSegments(new THREE.EdgesGeometry(head.geometry), new THREE.LineBasicMaterial({ color: 0x4A5070 })));
    const face1 = mesh(new THREE.CylinderGeometry(.11, .11, .1, 20), C.galv, false); face1.rotation.z = Math.PI / 2; face1.position.set(.34, .95, 0); hammer.add(face1);
    hammer.rotation.z = .5;
    // 床の影
    const sc = document.createElement('canvas'); sc.width = sc.height = 128;
    const sg = sc.getContext('2d'), srg = sg.createRadialGradient(64, 64, 0, 64, 64, 64);
    srg.addColorStop(0, 'rgba(30,37,71,.22)'); srg.addColorStop(1, 'rgba(30,37,71,0)'); sg.fillStyle = srg; sg.fillRect(0, 0, 128, 128);
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = -1.5; root.add(shadow);

    let mood = 'normal', tonT = -1;
    return {
      root,
      setMood(m) { mood = m; Object.keys(face).forEach(k => { face[k].visible = k === m; }); },
      tonton() { tonT = 0; },
      tick(t, dt) {
        const jump = mood === 'happy' ? Math.abs(Math.sin(t * 5)) * .22 : 0;
        shiro.position.y = Math.sin(t * 1.6) * .04 + jump;
        shiro.rotation.z = Math.sin(t * 1.1) * .035;
        shadow.scale.setScalar(1 - shiro.position.y * .6);
        let target = mood === 'happy' ? 1.6 + Math.sin(t * 5) * .25 : .5;
        if (tonT >= 0) { tonT += dt; target = .5 - Math.abs(Math.sin(tonT * 9)) * .9; if (tonT > 1.05) tonT = -1; }
        hammer.rotation.z += (target - hammer.rotation.z) * Math.min(1, dt * 14);
        const dp = (t % 2.2) / 2.2; drop.visible = dp < .55; drop.position.set(W + .3, -1.25 - dp * 1.1, .66);
        bubble.position.y = 1.35 + Math.sin(t * 2) * .05;
        sign.rotation.z = Math.sin(t * 6) * .12;
      },
    };
  }

  // 1つの canvas に、しろを描く。見えているときだけ動かす
  function stage(canvas, { fps = 60, drag = false, fov = 32 } = {}) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.outputEncoding = THREE.sRGBEncoding;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xFFFFFF, 0xC9D2E6, 0.85));
    const sun = new THREE.DirectionalLight(0xFFF4DC, 0.75); sun.position.set(3, 5, 4); scene.add(sun);
    const fill = new THREE.DirectionalLight(0xDDE6FF, 0.35); fill.position.set(-4, 1, -2); scene.add(fill);
    const s = build(); scene.add(s.root);
    const cam = new THREE.PerspectiveCamera(fov, 1, 0.1, 100);
    const target = new THREE.Vector3(0, .35, 0);
    let az = 0, pol = Math.PI / 2 - .07, dist = 7, goal = null, alive = true, visible = true;
    const place = () => { cam.position.set(target.x + dist * Math.sin(pol) * Math.sin(az), target.y + dist * Math.cos(pol), target.z + dist * Math.sin(pol) * Math.cos(az)); cam.lookAt(target); };
    const resize = () => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); const tv = Math.tan(cam.fov * Math.PI / 360); dist = Math.max(5.5, 2.45 / tv, 2.5 / (tv * cam.aspect)) * 1.08; place(); };
    const ro = new ResizeObserver(resize); ro.observe(canvas); resize();
    const io = new IntersectionObserver(es => { visible = es[0].isIntersecting; }); io.observe(canvas);
    if (drag) {
      let down = null;
      canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); goal = null; });
      canvas.addEventListener('pointermove', e => { if (!down) return; az -= (e.clientX - down.x) * .01; pol = Math.min(Math.PI - .2, Math.max(.15, pol - (e.clientY - down.y) * .008)); down = { x: e.clientX, y: e.clientY }; place(); });
      canvas.addEventListener('pointerup', () => { down = null; });
      canvas.addEventListener('wheel', e => { e.preventDefault(); dist = Math.min(14, Math.max(3.5, dist * Math.pow(1.0015, e.deltaY))); place(); }, { passive: false });
    }
    const clock = new THREE.Clock();
    let last = 0;
    const frame = now => {
      if (!alive) return;
      if (!canvas.isConnected) { api.destroy(); return; }
      requestAnimationFrame(frame);
      if (document.hidden || !visible) return;
      if (now - last < 1000 / fps - 2) return;
      last = now;
      const dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime;
      if (goal) { az += (goal.az - az) * Math.min(1, dt * 6); pol += (goal.pol - pol) * Math.min(1, dt * 6); if (Math.abs(goal.az - az) < .002 && Math.abs(goal.pol - pol) < .002) goal = null; place(); }
      if (!reduced) s.tick(t, dt);
      renderer.render(scene, cam);
    };
    if (reduced) { s.tick(0, 0); renderer.render(scene, cam); }
    requestAnimationFrame(frame);
    const api = {
      view(k) { const V = { front: [0, Math.PI / 2 - .07], side: [Math.PI / 2, Math.PI / 2 - .07], back: [Math.PI, Math.PI / 2 - .07], top: [0, .32] }[k]; if (V) { goal = { az: Math.round(az / (Math.PI * 2)) * Math.PI * 2 + V[0], pol: V[1] }; } },
      mood(m) { s.setMood(m); if (reduced) renderer.render(scene, cam); },
      tonton() { s.tonton(); },
      destroy() { alive = false; ro.disconnect(); io.disconnect(); renderer.dispose(); },
    };
    return api;
  }

  window.Shiro3D = {
    supported: () => { try { return !!document.createElement('canvas').getContext('webgl'); } catch (e) { return false; } },
    stage,
  };
})();
