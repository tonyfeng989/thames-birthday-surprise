/* 泰晤士河生日夜空秀：程序化烟花 + 无人机点阵字，不依赖外部图片。 */
(function () {
  'use strict';
  var H = window.HOUSE;
  var scene = null, drone = null, droneBase = null;
  var bursts = [], active = false, elapsed = 0, nextBurst = 0;
  var palette = [0xffc857, 0xff5d8f, 0x72ddf7, 0xb8f26b, 0xc99cff, 0xff8c42, 0xf7f4ea];

  function glowTexture() {
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var x = c.getContext('2d');
    var g = x.createRadialGradient(32, 32, 1, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.22, 'rgba(255,255,255,.95)');
    g.addColorStop(0.58, 'rgba(255,255,255,.34)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }
  var glow = null;

  function buildDroneText(name) {
    if (drone) { scene.remove(drone); drone.geometry.dispose(); drone.material.dispose(); }
    var c = document.createElement('canvas'); c.width = 640; c.height = 260;
    var x = c.getContext('2d');
    x.clearRect(0, 0, c.width, c.height);
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = '900 78px PingFang SC, Microsoft YaHei, sans-serif';
    x.fillText('祝 ' + (name || '宝贝'), 320, 72);
    x.font = '900 92px PingFang SC, Microsoft YaHei, sans-serif';
    x.fillText('生日快乐', 320, 174);
    // 两侧心形编队
    function heart(cx, cy, size) {
      x.beginPath();
      x.moveTo(cx, cy + size * 0.32);
      x.bezierCurveTo(cx - size, cy - size * 0.35, cx - size * 0.55, cy - size, cx, cy - size * 0.42);
      x.bezierCurveTo(cx + size * 0.55, cy - size, cx + size, cy - size * 0.35, cx, cy + size * 0.32);
      x.fill();
    }
    heart(74, 122, 44); heart(566, 122, 44);
    var data = x.getImageData(0, 0, c.width, c.height).data;
    var pos = [], col = [];
    for (var py = 3; py < c.height; py += 6) for (var px = 3; px < c.width; px += 6) {
      if (data[(py * c.width + px) * 4 + 3] < 90) continue;
      pos.push((px - c.width / 2) * 0.030, (c.height - py) * 0.030 + 7.0, -50);
      var cc = new THREE.Color(palette[(px + py) % palette.length]);
      col.push(cc.r, cc.g, cc.b);
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    droneBase = new Float32Array(pos);
    drone = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.25, map: glow, transparent: true, opacity: 0,
      vertexColors: true, depthWrite: false, depthTest: false,
      blending: THREE.NormalBlending, alphaTest: 0.035, sizeAttenuation: true
    }));
    drone.frustumCulled = false;
    scene.add(drone);
  }

  function spawnBurst() {
    var count = 105 + Math.floor(Math.random() * 45);
    var origin = new THREE.Vector3(-17 + Math.random() * 34, 9 + Math.random() * 9, -31 - Math.random() * 18);
    var positions = new Float32Array(count * 3), colors = new Float32Array(count * 3), velocity = [];
    var baseColor = new THREE.Color(palette[Math.floor(Math.random() * palette.length)]);
    for (var i = 0; i < count; i++) {
      positions[i * 3] = origin.x; positions[i * 3 + 1] = origin.y; positions[i * 3 + 2] = origin.z;
      var tint = baseColor.clone().lerp(new THREE.Color(0xffffff), Math.random() * 0.28);
      colors[i * 3] = tint.r; colors[i * 3 + 1] = tint.g; colors[i * 3 + 2] = tint.b;
      var a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1;
      var ring = Math.sqrt(1 - u * u), speed = 2.8 + Math.random() * 4.0;
      velocity.push(new THREE.Vector3(Math.cos(a) * ring * speed, u * speed + 1.1, Math.sin(a) * ring * speed * 0.58));
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    var mat = new THREE.PointsMaterial({
      size: 0.32, map: glow, transparent: true, opacity: 1, vertexColors: true,
      depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true
    });
    var points = new THREE.Points(geo, mat); scene.add(points);
    var light = new THREE.PointLight(baseColor, 2.2, 24); light.position.copy(origin); scene.add(light);
    bursts.push({ points: points, velocity: velocity, life: 2.9, max: 2.9, light: light });
  }

  H.initSkyShow = function (s) { scene = s; glow = glow || glowTexture(); };
  H.startSkyShow = function () {
    if (!scene) return;
    if (active) { H.stopSkyShow(); return; }
    active = true; elapsed = 0; nextBurst = 0;
    buildDroneText(H.config.her || '宝贝');
    if (H.sky) { H.sky.material.color.set(0x26364b); H.sky.material.needsUpdate = true; }
    if (scene.fog) scene.fog.color.set(0x304252);
    if (H.sun) { H.sun.intensity = 0.24; H.sun.color.set(0xaec8e8); }
    if (H.hemi) H.hemi.intensity = 0.48;
    spawnBurst(); spawnBurst();
    H.state.skyShow = true;
  };
  H.stopSkyShow = function () {
    active = false; H.state.skyShow = false;
    if (drone) drone.material.opacity = 0;
    bursts.forEach(function (b) {
      scene.remove(b.points); scene.remove(b.light); b.points.geometry.dispose(); b.points.material.dispose();
    });
    bursts.length = 0;
    if (H.sky) H.sky.material.color.set(0xffffff);
    if (scene && scene.fog) scene.fog.color.set(0xaeb9bd);
    if (H.sun) { H.sun.intensity = 0.84; H.sun.color.set(0xffe4bd); }
    if (H.hemi) H.hemi.intensity = 0.44;
  };
  H.updateSkyShow = function (dt) {
    if (!active) return;
    elapsed += dt;
    if (elapsed >= nextBurst) { spawnBurst(); nextBurst = elapsed + 0.48 + Math.random() * 0.55; }
    if (drone) {
      var p = drone.geometry.attributes.position.array;
      for (var i = 0; i < p.length / 3; i++) {
        p[i * 3] = droneBase[i * 3] + Math.sin(elapsed * 0.8 + i * 0.17) * 0.025;
        p[i * 3 + 1] = droneBase[i * 3 + 1] + Math.sin(elapsed * 1.3 + i * 0.11) * 0.045;
      }
      drone.geometry.attributes.position.needsUpdate = true;
      drone.material.opacity = Math.min(0.94, elapsed * 0.42) * (0.91 + Math.sin(elapsed * 2.0) * 0.07);
    }
    for (var bi = bursts.length - 1; bi >= 0; bi--) {
      var b = bursts[bi], arr = b.points.geometry.attributes.position.array;
      b.life -= dt;
      for (var j = 0; j < b.velocity.length; j++) {
        var v = b.velocity[j];
        v.multiplyScalar(Math.pow(0.987, dt * 60)); v.y -= 1.65 * dt;
        arr[j * 3] += v.x * dt; arr[j * 3 + 1] += v.y * dt; arr[j * 3 + 2] += v.z * dt;
      }
      b.points.geometry.attributes.position.needsUpdate = true;
      b.points.material.opacity = Math.max(0, b.life / b.max);
      b.light.intensity = Math.max(0, b.life / b.max) * 2.2;
      if (b.life <= 0) {
        scene.remove(b.points); scene.remove(b.light); b.points.geometry.dispose(); b.points.material.dispose(); bursts.splice(bi, 1);
      }
    }
  };
})();
