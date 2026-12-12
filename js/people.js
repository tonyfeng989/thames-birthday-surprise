/* 人物建模：身份纹理驱动的全 3D 头模 + 写实人体比例/服装 + 带关节的自然动作。
   头像只作为皮肤纹理来源，实际轮廓、鼻梁、眼窝、颧骨、嘴唇和下颌均由网格承担。 */
(function () {
  'use strict';
  var H = window.HOUSE;

  var faceTexCache = {};
  function faceTexture(src, onReady, onError) {
    if (!src) return null;
    if (faceTexCache[src]) {
      var cached = faceTexCache[src];
      if (cached.userData.ready && onReady) setTimeout(onReady, 0);
      else if (cached.userData.failed && onError) setTimeout(onError, 0);
      else {
        if (onReady) cached.userData.readyListeners.push(onReady);
        if (onError) cached.userData.errorListeners.push(onError);
      }
      return cached;
    }
    var t = new THREE.TextureLoader().load(src, function () {
      t.userData.ready = true;
      t.userData.readyListeners.splice(0).forEach(function (fn) { fn(); });
    }, undefined, function () {
      t.userData.failed = true;
      t.userData.errorListeners.splice(0).forEach(function (fn) { fn(); });
    });
    t.encoding = THREE.sRGBEncoding;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.userData = {
      ready: false, failed: false, source: src,
      readyListeners: onReady ? [onReady] : [],
      errorListeners: onError ? [onError] : []
    };
    faceTexCache[src] = t;
    return t;
  }

  // ---------- 通用材质与几何小工具 ----------
  var matCache = {};
  function cloth(color, tint) {
    var key = 'c' + color + (tint || 0);
    if (!matCache[key]) matCache[key] = H.surface('fabric', {
      color: color, roughness: 0.94, normal: 0.32
    });
    return matCache[key];
  }
  function denim(color) {
    var key = 'd' + color;
    if (!matCache[key]) matCache[key] = H.surface('fabric', {
      color: color, roughness: 0.88, normal: 0.45
    });
    return matCache[key];
  }
  function skinMat(color) {
    var key = 's' + color;
    if (!matCache[key]) matCache[key] = H.mat(color, { roughness: 0.74, metalness: 0.0 });
    return matCache[key];
  }
  function plain(color, rough, metal) {
    var key = 'p' + color + rough + (metal || 0);
    if (!matCache[key]) matCache[key] = H.mat(color, { roughness: rough || 0.8, metalness: metal || 0 });
    return matCache[key];
  }
  function part(parent, geo, mat, x, y, z, cast) {
    return H.mesh(geo, mat, x || 0, y || 0, z || 0, parent, cast !== false);
  }
  function cyl(parent, rt, rb, h, mat, x, y, z, seg, cast) {
    return part(parent, new THREE.CylinderGeometry(rt, rb, h, seg || 12), mat, x, y, z, cast);
  }
  function box(parent, w, h, d, mat, x, y, z, cast) {
    return part(parent, new THREE.BoxGeometry(w, h, d), mat, x, y, z, cast);
  }
  function sph(parent, r, mat, x, y, z, seg, cast) {
    var s = seg || 10;
    return part(parent, new THREE.SphereGeometry(r, s, Math.max(6, Math.round(s * 0.7))), mat, x, y, z, cast);
  }

  // 曲面躯干：肩宽 → 收腰 → 髋部略放，前后有胸腔起伏（不再是直筒圆柱）
  function torsoGeometry(shoulder, waist, depth, h) {
    var g = new THREE.CylinderGeometry(1, 1, h, 22, 10);
    var p = g.attributes.position;
    for (var i = 0; i < p.count; i++) {
      var y = p.getY(i), x = p.getX(i), z = p.getZ(i);
      var t = H.clamp((y + h / 2) / h, 0, 1);
      var rx = waist + (shoulder - waist) * Math.pow(t, 1.65);
      rx *= 1 + 0.045 * Math.sin(t * Math.PI);
      var rz = rx * depth * (1 + 0.05 * Math.sin(t * Math.PI));
      // 背部略厚、胸口略挺
      if (z < 0) rz *= 1.04;
      p.setXYZ(i, x * rx, y, z * rz);
    }
    p.needsUpdate = true;
    g.computeVertexNormals();
    return g;
  }

  // 肢体：上下半径不同，中段有布料/肌肉的自然鼓起
  function limbGeometry(rt, rb, h, bulge) {
    var g = new THREE.CylinderGeometry(rt, rb, h, 14, 6);
    var p = g.attributes.position;
    for (var i = 0; i < p.count; i++) {
      var y = p.getY(i), x = p.getX(i), z = p.getZ(i);
      var t = H.clamp((y + h / 2) / h, 0, 1);
      var k = 1 + (bulge || 0) * Math.sin(t * Math.PI);
      p.setXYZ(i, x * k, y, z * k);
    }
    p.needsUpdate = true;
    g.computeVertexNormals();
    return g;
  }

  // ---------- 头骨 / 弧面脸壳 ----------
  function skullGeometry(r, profile) {
    profile = profile || {};
    var g = new THREE.SphereGeometry(r, 28, 22);
    var p = g.attributes.position;
    for (var i = 0; i < p.count; i++) {
      var x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      var t = H.clamp((y / r + 1) * 0.5, 0, 1);
      // 下颌、颧骨、脸长都独立可调；不再是一颗通用圆球头。
      var jawBase = profile.jaw === undefined ? 0.70 : profile.jaw;
      var jaw = jawBase + (1 - jawBase) * Math.pow(t, 0.62);
      var cheek = 1 + (profile.cheek || 0) * Math.exp(-Math.pow((t - 0.48) / 0.2, 2));
      x *= jaw * cheek * (profile.width || 1);
      z *= (0.93 + 0.07 * t) * (profile.depth || 1);
      if (z > 0) {
        z *= 1.02;
        if (profile.sculpted) {
          var nx = x / r, ny = y / r;
          function gauss(cx, cy, sx, sy) {
            return Math.exp(-Math.pow((nx - cx) / sx, 2) - Math.pow((ny - cy) / sy, 2));
          }
          z += r * (profile.noseDepth || 0.18) * gauss(0, -0.04, 0.13, 0.34);
          z += r * (profile.noseTip || 0.075) * gauss(0, -0.20, 0.18, 0.14);
          z -= r * (profile.socketDepth || 0.035) *
            (gauss(-0.38, 0.08, 0.24, 0.16) + gauss(0.38, 0.08, 0.24, 0.16));
          z += r * (profile.cheekDepth || 0.035) *
            (gauss(-0.47, -0.12, 0.28, 0.24) + gauss(0.47, -0.12, 0.28, 0.24));
          z += r * (profile.lipDepth || 0.028) * gauss(0, -0.43, 0.32, 0.11);
          z += r * (profile.chinDepth || 0.025) * gauss(0, -0.68, 0.32, 0.17);
        }
      }
      y *= 1.08 * (profile.length || 1);
      p.setXYZ(i, x, y, z);
    }
    p.needsUpdate = true;
    g.computeVertexNormals();
    return g;
  }
  function curvedFace(w, h, curve, segX, segY) {
    var g = new THREE.PlaneGeometry(w, h, segX || 20, segY || 16);
    var p = g.attributes.position;
    var halfW = w / 2, halfH = h / 2;
    for (var i = 0; i < p.count; i++) {
      var x = p.getX(i), y = p.getY(i);
      var nx = x / halfW, ny = y / halfH;
      p.setZ(i, -curve * nx * nx - curve * 0.32 * ny * ny);
    }
    p.needsUpdate = true;
    g.computeVertexNormals();
    return g;
  }

  function gameHeadGeometry(r, profile) {
    var g = skullGeometry(r, profile);
    var p = g.attributes.position;
    var uv = g.attributes.uv;
    for (var i = 0; i < p.count; i++) {
      var x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      // 按头部方位角连续展开，正脸位于纹理中央，侧脸逐渐采样到头像边缘。
      // 后脑最终落在纯肤色边缘，再由立体头发覆盖，不会产生耳前直线接缝。
      var theta = Math.atan2(x, z);
      uv.setXY(i,
        H.clamp(0.5 + (theta / Math.PI) * 0.90, 0.025, 0.975),
        H.clamp(0.5 + y / (r * 2.52), 0.045, 0.955));
    }
    uv.needsUpdate = true;
    return g;
  }

  // ---------- GTA 式身份头模：纹理贴在完整头骨上，而不是放一张脸部平面 ----------
  function buildPhotoFace(face, o) {
    var data = window.FACE_MESH_DATA;
    var points = data && data.faces && data.faces[o.faceKey];
    if (!points || !data.triangles) { buildGeoFace(face, o); return; }
    // 图片在 file:// 模式下经常被浏览器拦截。先建立一张完整的立体几何脸，
    // 身份纹理成功后再切换；即使头像加载失败，也绝不会只剩后脑勺。
    var fallbackFace = new THREE.Group();
    face.add(fallbackFace);
    buildGeoFace(fallbackFace, o);
    var headMesh = null;
    function showPhotoFace() {
      fallbackFace.visible = false;
      if (headMesh) headMesh.visible = true;
    }
    function showFallbackFace() {
      fallbackFace.visible = true;
      if (headMesh) headMesh.visible = false;
    }
    var tex = faceTexture(o.facePhoto, showPhotoFace, showFallbackFace);
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    points.forEach(function (p) {
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
      minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
    });
    var cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5;
    var targetW = o.faceMeshW || 0.53;
    var scale = targetW / (maxX - minX);
    var positions = [], uvs = [];
    points.forEach(function (p) {
      positions.push((p[0] - cx) * scale, (cy - p[1]) * scale,
        0.34 - p[2] * scale * 0.55);
      uvs.push(p[0], 1 - p[1]);
    });
    var indices = [];
    data.triangles.forEach(function (tri) {
      var a = tri[0], b = tri[1], c = tri[2];
      var ax = positions[a * 3], ay = positions[a * 3 + 1];
      var bx = positions[b * 3], by = positions[b * 3 + 1];
      var cx2 = positions[c * 3], cy2 = positions[c * 3 + 1];
      if ((bx - ax) * (cy2 - ay) - (by - ay) * (cx2 - ax) < 0) indices.push(a, c, b);
      else indices.push(a, b, c);
    });
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    var mat = new THREE.MeshStandardMaterial({
      map: tex, color: 0xffffff, roughness: 0.72, metalness: 0,
      transparent: true, alphaTest: 0.035, side: THREE.FrontSide
    });
    var skullProfile = Object.assign({}, o.faceProfile || {}, { sculpted: false });
    part(face, skullGeometry(0.25, skullProfile), skinMat(o.skin), 0, 0.01, -0.045, true);
    headMesh = part(face, geo, mat, 0, 0, 0, true);
    headMesh.name = 'landmark-face-mesh';
    headMesh.visible = !!tex.userData.ready;
    fallbackFace.visible = !tex.userData.ready;
    [-1, 1].forEach(function (s) {
      var ear = sph(face, 0.048, skinMat(o.skin), s * 0.252, -0.025, -0.018, 18, true);
      ear.scale.set(0.58, 1.02, 0.48);
    });
    face.userData.photoShell = headMesh;
    face.userData.sculptedHead = headMesh;
  }

  function buildAvatarHairDepth(head, o) {
    var hm = plain(o.hair || 0x241d1b, 0.94);
    var back = sph(head, 0.315, hm, 0, 0.045, -0.12, 28, true);
    var backScale = o.avatarBackScale || 1;
    back.scale.set((o.bobHair ? 1.04 : 1.0) * backScale,
      (o.bobHair ? 1.12 : 0.96) * backScale, 1.03 * backScale);
    var cap = part(head,
      new THREE.SphereGeometry(0.322, 32, 14, 0, Math.PI * 2, 0, Math.PI * 0.43),
      hm, 0, 0.02, 0.015, true);
    cap.scale.set((o.bobHair ? 1.04 : 1.0) * backScale, 1, 1.02 * backScale);
    if (o.bobHair) {
      [-1, 1].forEach(function (s) {
        var side = sph(head, 0.112, hm, s * 0.276, -0.20, -0.08, 18, true);
        side.scale.set(0.82, 2.35, 0.82);
      });
    }
  }

  // ---------- 照片特征驱动的模拟人生式 3D 几何脸 ----------
  function buildGeoFace(face, o) {
    var skin = o.skin, sm = skinMat(skin), fp = o.faceProfile || {};
    var eyeGap = fp.eyeGap || 0.126, eyeY = fp.eyeY === undefined ? 0.018 : fp.eyeY;
    var eyeW = fp.eyeW || 1, eyeH = fp.eyeH || 1, eyeSlant = fp.eyeSlant || 0;
    part(face, skullGeometry(0.335, fp), sm, 0, 0, 0, true);
    [-1, 1].forEach(function (s) {
      var socket = sph(face, 0.054, plain(o.socket || 0xd8a588, 0.9), s * eyeGap, eyeY, 0.293, 16, false);
      socket.scale.set(eyeW, 0.50 * eyeH, 0.70);
      socket.rotation.z = s * eyeSlant;
      var white = sph(face, 0.041, plain(0xfaf8f3, 0.86), s * eyeGap, eyeY + 0.003, 0.307, 18, false);
      white.scale.set(1.08 * eyeW, 0.48 * eyeH, 0.58);
      white.rotation.z = s * eyeSlant;
      var irisX = s * eyeGap + (fp.gaze || 0);
      var iris = sph(face, 0.022, plain(o.eye || 0x33251f, 0.5), irisX, eyeY + 0.002, 0.333, 14, false);
      iris.scale.y = 0.82;
      sph(face, 0.007, plain(0xffffff, 0.35), irisX - 0.005, eyeY + 0.011, 0.351, 8, false);
      var lid = box(face, 0.105 * eyeW, 0.011, 0.012, sm, s * eyeGap, eyeY + 0.034 * eyeH, 0.321, false);
      lid.rotation.z = s * eyeSlant;
      var browCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.070 * eyeW, fp.browStraight ? 0 : -0.003, 0),
        new THREE.Vector3(0, fp.browStraight ? 0.002 : 0.010, 0.006),
        new THREE.Vector3(0.070 * eyeW, fp.browStraight ? -0.001 : -0.001, 0)
      ]);
      var brow = new THREE.Mesh(
        new THREE.TubeGeometry(browCurve, 10, o.browH || 0.008, 5, false),
        plain(o.brow, 0.9)
      );
      brow.position.set(s * eyeGap, o.browY || (eyeY + 0.095), 0.312);
      brow.rotation.z = s * (fp.browSlant || -0.025);
      face.add(brow);
      sph(face, 0.062, sm, s * 0.315, -0.02, -0.02, 12, false);
      if (fp.blush) {
        var blush = sph(face, 0.052, plain(fp.blush, 0.95), s * (eyeGap + 0.055), -0.065, 0.304, 12, false);
        blush.scale.set(1.2, 0.48, 0.18);
        blush.material.transparent = true; blush.material.opacity = 0.22;
      }
    });
    var noseW = fp.noseW || 1, noseLen = fp.noseLen || 1;
    var bridge = sph(face, 0.033, sm, 0, -0.012, 0.329, 14, false);
    bridge.scale.set(0.48 * noseW, 1.36 * noseLen, 0.70);
    var tip = sph(face, 0.032, sm, 0, -0.064 * noseLen, 0.349, 14, false);
    tip.scale.set(1.04 * noseW, 0.72, 0.88);
    [-1, 1].forEach(function (s) {
      var nostril = sph(face, 0.006, plain(0x8a5b50, 0.92), s * 0.017 * noseW, -0.071 * noseLen, 0.363, 8, false);
      nostril.scale.set(1.2, 0.5, 0.38);
    });
    // 上下唇分别建模，女主保留参考照的丰满微嘟唇；男主为自然中性唇形。
    var lipW = fp.lipW || 1, lipFull = fp.lipFull || 1, mouthY = fp.mouthY || -0.145;
    var upper = sph(face, 0.041, plain(o.lip || 0xc2534f, 0.76), 0, mouthY + 0.010, 0.337, 16, false);
    upper.scale.set(1.72 * lipW, 0.42 * lipFull, fp.pout ? 0.52 : 0.34);
    var lower = sph(face, 0.044, plain(o.lip || 0xc2534f, 0.72), 0, mouthY - 0.013, 0.342, 16, false);
    lower.scale.set(1.62 * lipW, 0.48 * lipFull, fp.pout ? 0.58 : 0.36);
    var mouthLine = box(face, 0.104 * lipW, 0.0035, 0.008, plain(0x874a4c, 0.95), 0, mouthY, 0.363, false);
    mouthLine.scale.x = fp.pout ? 0.74 : 1;
    var chin = sph(face, 0.055, sm, 0, -0.225, 0.285, 12, false);
    chin.scale.set(fp.chinW || 0.78, 0.40, 0.46);
  }

  // ---------- 头发：女友按参考图（黑色蓬松及肩短发 + 彩色发夹 + 头顶墨镜 + 耳圈） ----------
  function buildHair(head, o) {
    var hair = o.hair, hm = plain(hair, 0.95);
    function hs(r, x, y, z, seg, sx, sy, sz) {
      var m = sph(head, r, hm, x, y, z, seg || 14, true);
      if (sx || sy || sz) m.scale.set(sx || 1, sy || 1, sz || 1);
      return m;
    }
    if (o.bobHair) {
      // 照片脸本身已含额头/发际，3D 只做后脑体积与两侧及肩发束，不再叠「发包」
      hs(0.356, 0, 0.055, -0.105, 24, 1.0, 0.94, 1.0);
      hs(0.342, 0, 0.235, -0.115, 22, 1.0, 0.54, 1.0);
      [-1, 1].forEach(function (s) {
        // 细长贴头的发束，末端外翻（不再是堆叠的圆球）
        hs(0.126, s * 0.298, -0.24, -0.055, 14, 1.0, 2.5, 0.92).rotation.z = s * 0.06;
        hs(0.118, s * 0.286, -0.60, -0.02, 12, 1.0, 1.1, 0.95).rotation.z = s * 0.10;
        var tip = part(head, new THREE.ConeGeometry(0.115, 0.26, 10), hm,
          s * 0.305, -0.76, 0.005, true);
        tip.rotation.z = s * 0.55;
        tip.scale.set(0.9, 1, 0.9);
        hs(0.17, s * 0.19, -0.30, -0.245, 12, 1.0, 1.75, 0.82);
      });
      // 头顶墨镜（参考图标志）：架在头顶上方、镜腿向后，正面看是一条横向镜框
      var glasses = new THREE.Group();
      glasses.position.set(0, 0.405, 0.12);
      glasses.rotation.x = -0.30;
      head.add(glasses);
      var frame = plain(o.hairHi || 0x2a211d, 0.45, 0.25);
      [-1, 1].forEach(function (s) {
        var lens = sph(glasses, 0.088, plain(0x231f22, 0.18, 0.35), s * 0.098, 0, 0.012, 14, false);
        lens.scale.set(1.0, 0.52, 0.26);
        var rim = part(glasses, new THREE.TorusGeometry(0.085, 0.014, 6, 18), frame, s * 0.098, 0, 0.018, false);
        rim.scale.set(1.0, 0.56, 1.0);
        // 镜腿：从镜片外缘折向后脑
        box(glasses, 0.022, 0.018, 0.20, frame, s * 0.196, 0.004, -0.095, false);
      });
      box(glasses, 0.05, 0.016, 0.02, frame, 0, 0.006, 0.012, false);
      // 彩色小发夹：贴在脸壳两侧边缘之外，避免与照片里的发夹重叠
      var clipColors = [0x6fb7d6, 0xe8899e, 0xf2c75c, 0x8fcf9a, 0xc59ae0];
      [-1, 1].forEach(function (s) {
        for (var i = 0; i < 3; i++) {
          var c = box(head, 0.016, 0.07, 0.014, plain(clipColors[(i + (s > 0 ? 2 : 0)) % 5], 0.4, 0.3),
            s * (0.305 + i * 0.008), 0.14 - i * 0.055, 0.295, false);
          c.rotation.z = s * (0.22 + i * 0.08);
        }
      });
      [-1, 1].forEach(function (s) {
        var e = part(head, new THREE.TorusGeometry(0.035, 0.008, 6, 14),
          plain(0xd8d8d2, 0.3, 0.75), s * 0.322, -0.075, 0.015, false);
        e.rotation.y = Math.PI / 2;
      });
    } else if (o.longHair) {
      hs(0.355, 0, 0.19, -0.13, 20);
      hs(0.3, 0, -0.03, -0.2, 18);
      hs(0.34, 0, 0.16, -0.2, 18, 1, 0.75, 1);
      [-1, 1].forEach(function (s) {
        hs(0.155, s * 0.295, -0.34, -0.05, 14, 0.95, 2.45, 0.95).rotation.z = s * 0.04;
        hs(0.15, s * 0.3, -0.7, -0.03, 12);
      });
      hs(0.17, 0.12, 0.23, 0.13, 14, 1.35, 0.42, 0.62).rotation.z = -0.2;
    } else {
      // 男主：黑色短碎发，发际线更写实（不盖住照片脸）
      hs(0.35, 0, 0.16, -0.13, 20);
      hs(0.34, 0, 0.23, -0.1, 18, 1, 0.62, 1);
      for (var i = 0; i < 4; i++) {
        var tuft = part(head, new THREE.ConeGeometry(0.055, 0.1, 6), hm,
          -0.2 + i * 0.13, 0.33, 0.1 - Math.abs(i - 1.5) * 0.015, false);
        tuft.rotation.x = -0.5;
        tuft.rotation.z = (i - 2.5) * 0.16;
      }
      [-1, 1].forEach(function (s) {
        box(head, 0.07, 0.14, 0.09, hm, s * 0.325, 0.03, -0.02, false);
      });
    }
  }

  // 脚下接触阴影：室内没有直射阳光时尤其实在，避免人物「飘」在地上
  var shadowTex = null;
  function contactShadow(root) {
    if (!shadowTex) {
      var cv = document.createElement('canvas');
      cv.width = cv.height = 128;
      var ctx = cv.getContext('2d');
      var g = ctx.createRadialGradient(64, 64, 3, 64, 64, 62);
      g.addColorStop(0, 'rgba(28,22,16,0.28)');
      g.addColorStop(0.55, 'rgba(28,22,16,0.12)');
      g.addColorStop(1, 'rgba(28,22,16,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
      shadowTex = new THREE.CanvasTexture(cv);
    }
    var m = new THREE.Mesh(
      new THREE.PlaneGeometry(1.35, 1.35),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, toneMapped: false })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.012;
    m.renderOrder = 1;
    root.add(m);
  }

  // ---------- 完整人体 ----------
  H.createPerson = function (o) {
    var root = new THREE.Group();
    var body = new THREE.Group();
    root.add(body);

    var skin = o.skin;
    var sm = skinMat(skin);
    var topMat = cloth(o.top);
    var pantMat = denim(o.pants);
    var shoeMat = plain(o.shoes, 0.56);
    var soleMat = plain(0x2b2622, 0.92);
    var cuffMat = cloth(o.cuff || o.top);
    var seamMat = plain(0x181c22, 0.95);
    var legR = o.legR || 0.12;
    var shoulder = o.shoulder || 0.3;
    var waist = o.waist || 0.26;
    var hipWidth = o.hipWidth || waist * 0.72;
    var torsoD = o.torsoD || 0.82;
    var front = shoulder * torsoD;

    // ===== 腿：大腿 0.46 / 小腿 0.50，站立时鞋底正好落地 =====
    function makeLeg(side) {
      var hip = new THREE.Group();
      hip.position.set(side * hipWidth, 1.02, 0);
      body.add(hip);
      part(hip, limbGeometry(legR * 1.06, legR * 0.94, 0.46, 0.09), pantMat, 0, -0.23, 0, true);
      // 裤侧缝与裤脚
      box(hip, 0.014, 0.44, 0.014, seamMat, side * legR * 1.02, -0.23, 0, false);
      var knee = new THREE.Group();
      knee.position.set(0, -0.46, 0);
      hip.add(knee);
      part(knee, limbGeometry(legR * 0.94, legR * 0.72, 0.50, 0.06), pantMat, 0, -0.25, 0, true);
      box(knee, 0.012, 0.47, 0.012, seamMat, side * legR * 0.9, -0.25, 0, false);
      cyl(knee, legR * 0.76, legR * 0.76, 0.045, cuffMat, 0, -0.48, 0, 12, false);
      // 鞋：鞋底 + 鞋帮 + 鞋头 + 鞋带
      var shoe = new THREE.Group();
      shoe.position.set(0, -0.50, 0.045);
      knee.add(shoe);
      box(shoe, 0.225, 0.042, 0.35, soleMat, 0, -0.045, 0, true);
      box(shoe, 0.205, 0.125, 0.29, shoeMat, 0, 0.035, -0.01, true);
      var toe = sph(shoe, 0.105, shoeMat, 0, 0.02, 0.135, 12, true);
      toe.scale.set(1.03, 0.60, 1.0);
      for (var i = 0; i < 3; i++) {
        box(shoe, 0.13, 0.011, 0.014, soleMat, 0, 0.102 - i * 0.018, 0.01 + i * 0.045, false);
      }
      return { hip: hip, knee: knee, foot: shoe };
    }
    var legL = makeLeg(-1), legR2 = makeLeg(1);

    // ===== 躯干：曲面肩→腰→髋 =====
    var torso = part(body, torsoGeometry(shoulder, waist, torsoD, 0.86), topMat, 0, 1.44, 0, true);
    // 左右独立的三角肌体积，替代横跨胸口的“大圆筒肩”。
    [-1, 1].forEach(function (s) {
      var deltoid = sph(body, shoulder * 0.34, topMat,
        s * shoulder * 0.93, 1.77, 0, 18, true);
      deltoid.scale.set(0.95, 0.82, torsoD * 0.92);
    });
    // 腰线 / 皮带
    cyl(body, waist * 1.05, waist * 1.05, 0.075, plain(0x2a2723, 0.7), 0, 1.045, 0, 18, false);
    box(body, 0.075, 0.055, 0.03, plain(0xb99a5e, 0.35, 0.75), 0, 1.045, front * 0.72, false);

    // 上衣结构：领口、门襟/纽扣、口袋、下摆罗纹
    if (o.turtleneck) {
      cyl(body, 0.175, 0.19, 0.20, topMat, 0, 1.97, 0, 16, true);
      cyl(body, 0.186, 0.182, 0.05, cuffMat, 0, 2.075, 0, 16, false);
      // 针织下摆罗纹
      cyl(body, waist * 1.03, waist * 1.03, 0.055, cuffMat, 0, 1.03, 0, 16, false);
    } else {
      // 衬衫翻领 + 门襟 + 纽扣 + 胸袋
      cyl(body, 0.135, 0.155, 0.20, sm, 0, 1.94, 0, 12, true);
      [-1, 1].forEach(function (s) {
        var lap = box(body, 0.13, 0.17, 0.02, cuffMat, s * 0.088, 1.965, front * 0.62, false);
        lap.rotation.z = s * 0.42;
        lap.rotation.x = -0.28;
      });
      box(body, 0.05, 0.60, 0.018, cuffMat, 0, 1.50, front + 0.012, false);
      for (var b = 0; b < 4; b++) {
        sph(body, 0.014, plain(0xd8d2c4, 0.5), 0, 1.28 + b * 0.145, front + 0.026, 8, false);
      }
      box(body, 0.16, 0.15, 0.014, topMat, 0.20, 1.62, front * 0.86, false);
      cyl(body, waist * 1.02, waist * 1.02, 0.05, cuffMat, 0, 1.035, 0, 16, false);
    }

    // 围裙（小昊做家务）：胸兜 + 系带 + 腰带 + 口袋
    if (o.apron) {
      var apronMat = cloth(o.apron);
      box(body, 0.46, 0.56, 0.035, apronMat, 0, 1.36, front + 0.035, true);
      box(body, 0.30, 0.16, 0.03, apronMat, 0, 1.56, front + 0.055, false);
      [-1, 1].forEach(function (s) {
        box(body, 0.055, 0.32, 0.02, apronMat, s * 0.15, 1.83, front * 0.55, false);
      });
      cyl(body, waist * 1.06, waist * 1.06, 0.055, apronMat, 0, 1.10, 0, 16, false);
      box(body, 0.18, 0.15, 0.02, apronMat, -0.11, 1.24, front + 0.055, false);
    }
    // 裙装（明星 NPC 可选）
    if (o.skirt) {
      var skirtMat = cloth(o.skirt);
      var sk = part(body, new THREE.CylinderGeometry(waist * 1.02, waist * 1.9, 0.56, 18), skirtMat, 0, 0.88, 0, true);
      sk.scale.z = torsoD;
    }

    // ===== 手臂：上臂 / 肘 / 前臂 / 袖口 / 手掌与手指 =====
    function makeArm(side) {
      var arm = new THREE.Group();
      arm.position.set(side * (shoulder + 0.035), 1.78, 0);
      body.add(arm);
      part(arm, limbGeometry(0.105, 0.09, 0.38, 0.07), topMat, 0, -0.19, 0, true);
      var elbow = new THREE.Group();
      elbow.position.set(0, -0.38, 0);
      arm.add(elbow);
      part(elbow, limbGeometry(0.09, 0.076, 0.34, 0.05), topMat, 0, -0.17, 0, true);
      cyl(elbow, 0.084, 0.084, 0.055, cuffMat, 0, -0.325, 0, 12, false);
      // 手：掌 + 四指 + 拇指
      var hand = new THREE.Group();
      hand.position.set(0, -0.36, 0);
      elbow.add(hand);
      var palm = sph(hand, 0.072, sm, 0, -0.045, 0.012, 10, true);
      palm.scale.set(1, 1.15, 0.62);
      for (var f = 0; f < 4; f++) {
        var fg = cyl(hand, 0.017, 0.014, 0.105, sm, -0.045 + f * 0.03, -0.135, 0.012, 6, false);
        fg.rotation.x = 0.12;
      }
      var thumb = cyl(hand, 0.02, 0.016, 0.078, sm, -0.078, -0.062, 0.05, 6, false);
      thumb.rotation.z = -0.62;
      // 手表（小昊）/ 细手链
      if (o.watch) cyl(elbow, 0.088, 0.088, 0.035, plain(0x33383d, 0.4, 0.6), 0, -0.30, 0, 12, false);
      return { arm: arm, elbow: elbow };
    }
    var armL = makeArm(-1), armR = makeArm(1);

    // ===== 头 =====
    var head = new THREE.Group();
    head.position.set(0, 2.10, 0);
    head.scale.setScalar(o.headScale || 0.72);
    body.add(head);
    var face = new THREE.Group();
    face.scale.set(o.faceW || 1, o.faceH || 1, o.faceD || 1);
    head.add(face);
    // file:// 会阻止头像纹理进入 WebGL。直接双击时使用完整立体五官，
    // 通过本地服务器或线上地址打开时才使用身份头像纹理。
    if (o.facePhoto && window.location.protocol !== 'file:') buildPhotoFace(face, o);
    else buildGeoFace(face, o);
    if (o.avatarFace) buildAvatarHairDepth(head, o);
    else buildHair(head, o);

    contactShadow(root);

    root.userData = {
      body: body, hipL: legL.hip, hipR: legR2.hip,
      kneeL: legL.knee, kneeR: legR2.knee,
      footL: legL.foot, footR: legR2.foot,
      armL: armL.arm, armR: armR.arm,
      elbowL: armL.elbow, elbowR: armR.elbow,
      head: head, face: face, torso: torso,
      baseHeadY: 2.10,
      cur: {}, mode: 'idle', gaitPhase: 0, motionSpeed: 0
    };
    return root;
  };

  function set(u, key, value, k) {
    var c = u.cur;
    if (c[key] === undefined) c[key] = value;
    c[key] += (value - c[key]) * k;
  }
  function apply(u) {
    var c = u.cur;
    u.hipL.rotation.x = c.hipL; u.hipR.rotation.x = c.hipR;
    u.hipL.rotation.y = c.hipLy || 0; u.hipR.rotation.y = c.hipRy || 0;
    u.hipL.rotation.z = c.hipLz || 0; u.hipR.rotation.z = c.hipRz || 0;
    u.kneeL.rotation.x = c.kneeL; u.kneeR.rotation.x = c.kneeR;
    u.footL.rotation.x = c.footL || 0; u.footR.rotation.x = c.footR || 0;
    u.footL.rotation.z = c.footLz || 0; u.footR.rotation.z = c.footRz || 0;
    u.armL.rotation.x = c.armL; u.armR.rotation.x = c.armR;
    u.armL.rotation.y = c.armLy || 0; u.armR.rotation.y = c.armRy || 0;
    u.armL.rotation.z = c.armLz; u.armR.rotation.z = c.armRz;
    u.elbowL.rotation.x = c.elbowL; u.elbowR.rotation.x = c.elbowR;
    u.elbowL.rotation.z = c.elbowLz || 0; u.elbowR.rotation.z = c.elbowRz || 0;
    u.body.position.y = c.bodyY || 0;
    u.body.position.x = c.bodySide || 0;
    u.body.rotation.z = c.bodyZ || 0;
    u.body.rotation.x = c.bodyX || 0;
    u.body.rotation.y = c.bodyYaw || 0;
    u.head.position.y = c.headY;
    u.head.rotation.x = c.headX || 0;
    u.head.rotation.y = c.headYaw || 0;
    u.head.rotation.z = c.headRoll || 0;
  }

  H.pose = function (p, mode, t, dt) {
    var u = p.userData;
    if (!u) return;
    var k = dt ? Math.min(1, dt * 11) : 0.32;
    // 步态由真实移动速度推进，不再原地按绝对时间机械摆动。
    // 起步会逐渐放大步幅，停下会自然收腿，NPC 与玩家也不会完全同频。
    var speed = H.clamp(u.motionSpeed || 0, 0, 4.5);
    if (mode === 'walk') u.gaitPhase += (dt || 0.016) * (4.15 + speed * 0.88);
    var ph = mode === 'walk' ? u.gaitPhase : t * 1.35;
    var s = Math.sin(ph), s2 = Math.sin(ph + Math.PI);
    set(u, 'bodySide', 0, k);
    set(u, 'headRoll', 0, k);
    ['hipLy', 'hipRy', 'hipLz', 'hipRz', 'footLz', 'footRz',
      'armLy', 'armRy', 'elbowLz', 'elbowRz'].forEach(function (key) { set(u, key, 0, k); });

    if (mode === 'walk') {
      var stride = 0.17 + Math.min(1, speed / 3.8) * 0.27;
      var liftL = Math.max(0, -s), liftR = Math.max(0, -s2);
      set(u, 'hipL', s * stride, k); set(u, 'hipR', s2 * stride, k);
      set(u, 'hipLy', -s * 0.026, k); set(u, 'hipRy', -s2 * 0.026, k);
      set(u, 'hipLz', -s * 0.016, k); set(u, 'hipRz', -s2 * 0.016, k);
      set(u, 'kneeL', liftL * (0.34 + stride * 0.30) + 0.025, k);
      set(u, 'kneeR', liftR * (0.34 + stride * 0.30) + 0.025, k);
      // 脚掌在摆动末端抬脚尖，着地前回正，避免木偶式平脚滑行。
      set(u, 'footL', -liftL * 0.22 + Math.max(0, s) * 0.06, k);
      set(u, 'footR', -liftR * 0.22 + Math.max(0, s2) * 0.06, k);
      set(u, 'footLz', -s * 0.008, k); set(u, 'footRz', -s2 * 0.008, k);
      set(u, 'armL', -s * stride * 0.80, k); set(u, 'armR', s * stride * 0.80, k);
      set(u, 'armLy', s * 0.032, k); set(u, 'armRy', s2 * 0.032, k);
      set(u, 'armLz', 0.065 + s * 0.010, k); set(u, 'armRz', -0.065 + s * 0.010, k);
      set(u, 'elbowL', -0.21 - Math.max(0, s) * 0.14, k);
      set(u, 'elbowR', -0.21 - Math.max(0, -s) * 0.14, k);
      set(u, 'elbowLz', -0.018, k); set(u, 'elbowRz', 0.018, k);
      set(u, 'bodyY', Math.abs(Math.sin(ph)) * (0.006 + stride * 0.016), k);
      set(u, 'bodySide', s * 0.011, k);
      set(u, 'bodyZ', s * 0.014, k); set(u, 'bodyX', 0.01 + speed * 0.0025, k);
      set(u, 'bodyYaw', -s * 0.026, k);
      set(u, 'headY', u.baseHeadY - 0.004, k);
      set(u, 'headX', -0.008, k); set(u, 'headYaw', -s * 0.014, k);
    } else if (mode === 'sit') {
      // 大腿近水平、小腿垂直：髋落在 0.58m（沙发坐垫附近），鞋底正好贴地。
      // headY 不再额外下沉，否则头会相对躯干「缩进去」两次。
      set(u, 'hipL', -1.52, k); set(u, 'hipR', -1.52, k);
      set(u, 'kneeL', 1.52, k); set(u, 'kneeR', 1.52, k);
      set(u, 'footL', 0.03, k); set(u, 'footR', 0.03, k);
      set(u, 'armL', -0.34, k); set(u, 'armR', -0.34, k);
      set(u, 'armLz', 0.05, k); set(u, 'armRz', -0.05, k);
      set(u, 'elbowL', -0.42, k); set(u, 'elbowR', -0.42, k);
      set(u, 'bodyY', -0.442, k); set(u, 'bodyZ', 0, k); set(u, 'bodyX', 0.02, k);
      set(u, 'bodyYaw', 0, k);
      set(u, 'headY', u.baseHeadY, k); set(u, 'headX', 0, k); set(u, 'headYaw', 0, k);
    } else if (mode === 'wave') {
      set(u, 'hipL', 0, k); set(u, 'hipR', 0, k);
      set(u, 'kneeL', 0.04, k); set(u, 'kneeR', 0.04, k);
      set(u, 'footL', 0, k); set(u, 'footR', 0, k);
      set(u, 'armR', -2.5, k);
      set(u, 'armRz', -0.28 + Math.sin(t * 7) * 0.24, k);
      set(u, 'armL', -0.06, k); set(u, 'armLz', 0.03, k);
      set(u, 'elbowL', -0.12, k); set(u, 'elbowR', -0.2, k);
      set(u, 'bodyY', 0, k); set(u, 'bodyZ', Math.sin(t * 2) * 0.015, k);
      set(u, 'bodyYaw', 0, k);
      set(u, 'bodyX', 0, k); set(u, 'headY', u.baseHeadY + Math.sin(t * 2) * 0.012, k);
      set(u, 'headX', 0, k); set(u, 'headYaw', 0, k);
    } else if (mode === 'cook') {
      set(u, 'hipL', 0, k); set(u, 'hipR', 0, k);
      set(u, 'kneeL', 0.04, k); set(u, 'kneeR', 0.04, k);
      set(u, 'footL', 0, k); set(u, 'footR', 0, k);
      set(u, 'armR', -0.95 + Math.sin(t * 3.6) * 0.32, k);
      set(u, 'armL', -0.42, k);
      set(u, 'armRz', -0.22, k); set(u, 'armLz', 0.12, k);
      set(u, 'elbowR', -0.7, k); set(u, 'elbowL', -0.45, k);
      set(u, 'bodyY', 0, k); set(u, 'bodyZ', 0, k);
      set(u, 'bodyYaw', Math.sin(t * 0.8) * 0.018, k);
      set(u, 'bodyX', 0.1, k); set(u, 'headY', u.baseHeadY - 0.03, k);
      set(u, 'headX', 0.16, k); set(u, 'headYaw', 0, k);
    } else if (mode === 'clean') {
      set(u, 'hipL', 0, k); set(u, 'hipR', 0, k);
      set(u, 'kneeL', 0.04, k); set(u, 'kneeR', 0.04, k);
      set(u, 'footL', 0, k); set(u, 'footR', 0, k);
      set(u, 'armR', -0.78 + Math.sin(t * 4.4) * 0.5, k);
      set(u, 'armL', -0.25, k);
      set(u, 'armRz', -0.16, k); set(u, 'armLz', 0.06, k);
      set(u, 'elbowR', -0.4, k); set(u, 'elbowL', -0.2, k);
      set(u, 'bodyY', 0, k); set(u, 'bodyZ', Math.sin(t * 4.4) * 0.05, k);
      set(u, 'bodyYaw', Math.sin(t * 2.2) * 0.035, k);
      set(u, 'bodyX', 0.13, k); set(u, 'headY', u.baseHeadY, k);
      set(u, 'headX', 0.1, k); set(u, 'headYaw', 0, k);
    } else if (mode === 'read') {
      set(u, 'hipL', -1.52, k); set(u, 'hipR', -1.52, k);
      set(u, 'kneeL', 1.52, k); set(u, 'kneeR', 1.52, k);
      set(u, 'footL', 0.02, k); set(u, 'footR', 0.02, k);
      set(u, 'armL', -1.0, k); set(u, 'armR', -1.0, k);
      set(u, 'armLz', 0.2, k); set(u, 'armRz', -0.2, k);
      set(u, 'elbowL', -0.65, k); set(u, 'elbowR', -0.65, k);
      set(u, 'bodyY', -0.442, k); set(u, 'bodyZ', 0, k); set(u, 'bodyX', 0.08, k);
      set(u, 'bodyYaw', 0, k);
      set(u, 'headY', u.baseHeadY, k); set(u, 'headX', 0.26, k); set(u, 'headYaw', 0, k);
    } else if (mode === 'water') {
      set(u, 'hipL', 0, k); set(u, 'hipR', 0, k);
      set(u, 'kneeL', 0.04, k); set(u, 'kneeR', 0.04, k);
      set(u, 'footL', 0, k); set(u, 'footR', 0, k);
      set(u, 'armR', -1.15 + Math.sin(t * 3) * 0.2, k);
      set(u, 'armL', -0.3, k);
      set(u, 'armRz', -0.2, k); set(u, 'armLz', 0.05, k);
      set(u, 'elbowR', -0.5, k); set(u, 'elbowL', -0.18, k);
      set(u, 'bodyY', Math.sin(t * 1.6) * 0.012, k);
      set(u, 'bodyZ', 0, k); set(u, 'bodyX', 0, k);
      set(u, 'bodyYaw', Math.sin(t * 0.9) * 0.025, k);
      set(u, 'headY', u.baseHeadY, k); set(u, 'headX', 0.08, k); set(u, 'headYaw', 0, k);
    } else {
      var breathe = Math.sin(t * 1.25);
      var weight = Math.sin(t * 0.48);
      set(u, 'hipL', 0, k); set(u, 'hipR', 0, k);
      set(u, 'hipLy', weight * 0.014, k); set(u, 'hipRy', weight * 0.014, k);
      set(u, 'hipLz', -weight * 0.026, k); set(u, 'hipRz', -weight * 0.026, k);
      set(u, 'kneeL', 0.025 + Math.max(0, weight) * 0.045, k);
      set(u, 'kneeR', 0.025 + Math.max(0, -weight) * 0.045, k);
      set(u, 'footL', -Math.max(0, weight) * 0.025, k); set(u, 'footR', -Math.max(0, -weight) * 0.025, k);
      set(u, 'armL', -0.055 + breathe * 0.022, k);
      set(u, 'armR', 0.045 - breathe * 0.022, k);
      set(u, 'armLy', weight * 0.018, k); set(u, 'armRy', -weight * 0.018, k);
      set(u, 'armLz', 0.075 + weight * 0.018, k); set(u, 'armRz', -0.075 + weight * 0.018, k);
      set(u, 'elbowL', -0.15, k); set(u, 'elbowR', -0.13, k);
      set(u, 'elbowLz', -0.025, k); set(u, 'elbowRz', 0.025, k);
      set(u, 'bodyY', breathe * 0.007, k);
      set(u, 'bodySide', weight * 0.016, k);
      set(u, 'bodyZ', weight * 0.012, k);
      set(u, 'bodyX', 0, k);
      set(u, 'bodyYaw', weight * 0.024, k);
      set(u, 'headY', u.baseHeadY + breathe * 0.006, k);
      set(u, 'headX', -0.018 + Math.sin(t * 0.31) * 0.018, k);
      set(u, 'headYaw', Math.sin(t * 0.38) * 0.11 + Math.sin(t * 0.17) * 0.045, k);
      set(u, 'headRoll', -weight * 0.022, k);
    }
    apply(u);
  };

  H.createGirl = function () {
    return H.createPerson({
      skin: 0xebba9d, brow: 0x4a3128, eye: 0x3a2a22,
      hair: 0x241d1b, hairHi: 0x2f2622, bobHair: true, hairStyle: 'bob',
      facePhoto: 'photos/avatar-her-ai.png', faceKey: 'her', avatarFace: true,
      // 按参考照片提取：柔和圆椭圆脸、较宽颧部、杏眼、圆鼻尖、丰满微嘟唇。
      faceW: 0.99, faceH: 1.01, faceD: 0.98,
      faceProfile: {
        sculpted: true, jaw: 0.77, cheek: 0.075, width: 1.02, length: 0.98, depth: 0.98,
        noseDepth: 0.15, noseTip: 0.065, socketDepth: 0.028, cheekDepth: 0.042,
        eyeGap: 0.129, eyeY: 0.018, eyeW: 1.16, eyeH: 1.02, eyeSlant: 0.048, gaze: 0.006,
        browSlant: -0.025, noseW: 1.12, noseLen: 0.93,
        lipW: 1.00, lipFull: 1.06, pout: true, mouthY: -0.145,
        chinW: 0.84, blush: 0xd87979
      },
      lip: 0xc85e61, socket: 0xd9a68e,
      top: 0x2c323c, collar: 0x353b46, turtleneck: true, cuff: 0x353b46,
      pants: 0x3c4452, shoes: 0x4a3a34, torsoD: 0.76,
      shoulder: 0.265, waist: 0.225, hipWidth: 0.165, legR: 0.096, headScale: 0.60
    });
  };
  H.createBoy = function () {
    return H.createPerson({
      skin: 0xe3ae8f, brow: 0x2f2723, eye: 0x2d2522, hair: 0x211d1b, hairStyle: 'short',
      facePhoto: 'photos/avatar-him-ai.png', faceKey: 'him', avatarFace: true,
      // 按参考照片提取：较宽的软方脸、厚直眉、窄长眼、宽鼻和自然中性唇。
      faceW: 1.05, faceH: 0.99, faceD: 1.01,
      faceProfile: {
        sculpted: true, jaw: 0.82, cheek: 0.05, width: 1.04, length: 0.97, depth: 1.01,
        noseDepth: 0.18, noseTip: 0.075, socketDepth: 0.034, cheekDepth: 0.038,
        eyeGap: 0.126, eyeY: 0.014, eyeW: 1.02, eyeH: 0.78, eyeSlant: -0.018,
        browStraight: true, browSlant: -0.01, noseW: 1.20, noseLen: 0.98,
        lipW: 1.02, lipFull: 0.80, pout: false, mouthY: -0.144,
        chinW: 0.92
      },
      lip: 0x9c5a5c, socket: 0xd09b82,
      top: 0x394554, pants: 0x3e4757, shoes: 0x4b4038, torsoD: 0.88,
      shoulder: 0.365, waist: 0.295, hipWidth: 0.175, legR: 0.122,
      apron: 0x8fa6ae, watch: true, headScale: 0.60
    });
  };
})();
