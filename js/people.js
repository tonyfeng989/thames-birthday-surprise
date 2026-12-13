/* 人物建模：统一的精致 Q 版几何脸 + 圆润人体比例 + 带关节和重心变化的自然动作。 */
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

  // 圆润躯干：用多段旋转曲面塑出肩坡、胸腔和收腰，避免直筒/方盒轮廓。
  function torsoGeometry(shoulder, waist, depth, h) {
    var profile = [
      [waist * 1.02, -h * 0.50], [waist * 0.96, -h * 0.38],
      [waist * 0.98, -h * 0.22], [waist * 1.04, 0],
      [shoulder * 0.86, h * 0.20], [shoulder * 1.00, h * 0.35],
      [shoulder * 0.97, h * 0.43], [shoulder * 0.72, h * 0.50]
    ].map(function (v) { return new THREE.Vector2(v[0], v[1]); });
    var g = new THREE.LatheGeometry(profile, 24);
    g.scale(1, 1, depth);
    g.computeVertexNormals();
    return g;
  }

  // 肢体也使用圆弧截面：关节端略收、中段轻微鼓起，不再像硬圆管。
  function limbGeometry(rt, rb, h, bulge) {
    var swell = 1 + (bulge || 0);
    var middle = (rt + rb) * 0.5;
    var profile = [
      [rb * 0.88, -h * 0.50], [rb * 1.01, -h * 0.38],
      [middle * swell, 0], [rt * 1.03, h * 0.36], [rt * 0.88, h * 0.50]
    ].map(function (v) { return new THREE.Vector2(v[0], v[1]); });
    var g = new THREE.LatheGeometry(profile, 16);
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

  // ---------- 统一的精致 Q 版脸：大眼、高光、柔和轮廓和简化表情 ----------
  function buildGeoFace(face, o) {
    var skin = o.skin, sm = skinMat(skin), fp = o.faceProfile || {};
    var eyeGap = fp.eyeGap || 0.128, eyeY = fp.eyeY === undefined ? 0.025 : fp.eyeY;
    var eyeW = fp.eyeW || 1, eyeH = fp.eyeH || 1, eyeSlant = fp.eyeSlant || 0;
    var softProfile = Object.assign({}, fp, {
      sculpted: false,
      jaw: fp.jaw === undefined ? 0.76 : Math.max(0.72, fp.jaw),
      cheek: Math.max(0.045, fp.cheek || 0)
    });
    part(face, skullGeometry(0.345, softProfile), sm, 0, 0, 0, true);
    [-1, 1].forEach(function (s) {
      var white = sph(face, 0.055, plain(0xfffdf8, 0.74), s * eyeGap, eyeY, 0.313, 20, false);
      white.scale.set(1.15 * eyeW, 0.72 * eyeH, 0.54);
      white.rotation.z = s * eyeSlant;
      var irisX = s * eyeGap + (fp.gaze || 0);
      var iris = sph(face, 0.031, plain(o.eye || 0x33251f, 0.34), irisX, eyeY - 0.002, 0.351, 18, false);
      iris.scale.set(0.92, 1.02 * eyeH, 0.48);
      sph(face, 0.015, plain(0x151719, 0.28), irisX, eyeY - 0.003, 0.370, 12, false);
      sph(face, 0.009, plain(0xffffff, 0.25), irisX - 0.009, eyeY + 0.014, 0.379, 9, false);
      sph(face, 0.004, plain(0xffffff, 0.25), irisX + 0.009, eyeY - 0.013, 0.380, 7, false);
      var lid = box(face, 0.116 * eyeW, 0.010, 0.010, plain(o.brow, 0.82), s * eyeGap, eyeY + 0.047 * eyeH, 0.346, false);
      lid.rotation.z = s * eyeSlant;
      var browCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.066 * eyeW, fp.browStraight ? 0 : -0.002, 0),
        new THREE.Vector3(0, fp.browStraight ? 0.002 : 0.009, 0.004),
        new THREE.Vector3(0.066 * eyeW, fp.browStraight ? 0 : -0.002, 0)
      ]);
      var brow = new THREE.Mesh(
        new THREE.TubeGeometry(browCurve, 10, o.browH || 0.009, 6, false),
        plain(o.brow, 0.9)
      );
      brow.position.set(s * eyeGap, o.browY || (eyeY + 0.105), 0.331);
      brow.rotation.z = s * (fp.browSlant || -0.025);
      face.add(brow);
      sph(face, 0.063, sm, s * 0.322, -0.018, -0.015, 14, false);
      var blush = sph(face, 0.055, plain(fp.blush || 0xd97979, 0.96), s * (eyeGap + 0.060), -0.074, 0.318, 14, false);
      blush.scale.set(1.28, 0.48, 0.16);
      blush.material.transparent = true; blush.material.opacity = o.bobHair || o.longHair ? 0.24 : 0.13;
    });
    // Q 版鼻子只保留小巧的高光体积，不再刻画写实鼻孔。
    var nose = sph(face, 0.022, sm, 0, -0.055, 0.366, 14, false);
    nose.scale.set(0.72 * (fp.noseW || 1), 0.92, 0.78);
    sph(face, 0.0045, plain(0xffffff, 0.4), -0.006, -0.047, 0.383, 7, false);
    // 轻微上扬的弧形嘴，远景也能读出友好表情。
    var lipW = fp.lipW || 1, mouthY = fp.mouthY || -0.145;
    var smileCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.064 * lipW, mouthY + 0.006, 0.356),
      new THREE.Vector3(0, mouthY - 0.016, 0.369),
      new THREE.Vector3(0.064 * lipW, mouthY + 0.006, 0.356)
    ]);
    face.add(new THREE.Mesh(new THREE.TubeGeometry(smileCurve, 14, 0.0075, 7, false), plain(o.lip || 0xb95c64, 0.7)));
    var lowerLip = sph(face, 0.025, plain(o.lip || 0xb95c64, 0.78), 0, mouthY - 0.020, 0.355, 12, false);
    lowerLip.scale.set(1.35 * lipW, 0.30, 0.28);
    var chin = sph(face, 0.052, sm, 0, -0.228, 0.29, 12, false);
    chin.scale.set(fp.chinW || 0.82, 0.34, 0.42);
  }

  // ---------- 头发：圆润及肩短发 + 单侧细发夹 + 头顶墨镜 ----------
  function buildHair(head, o) {
    var hair = o.hair, hm = plain(hair, 0.95);
    function hs(r, x, y, z, seg, sx, sy, sz) {
      var m = sph(head, r, hm, x, y, z, seg || 14, true);
      if (sx || sy || sz) m.scale.set(sx || 1, sy || 1, sz || 1);
      return m;
    }
    if (o.bobHair) {
      // 后脑、发冠和后颈连成一个整体。旧版两侧用了纵向拉伸的大球，
      // 正面看会像两块“肩甲”；这里改用贴着脸部轮廓的细弧形发束。
      hs(0.356, 0, 0.055, -0.125, 26, 1.0, 0.96, 0.96);
      hs(0.338, 0, 0.235, -0.115, 24, 1.0, 0.54, 0.96);
      hs(0.245, 0, -0.205, -0.155, 20, 1.10, 1.15, 0.78);
      function curvedLock(side, rear) {
        // 前层发束略向脸侧包裹，后层负责厚度；都使用细管曲线而不是拉伸球体。
        var z = rear ? -0.17 : 0.145;
        var x = rear ? 0.245 : 0.278;
        var curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * x, 0.13, z),
          new THREE.Vector3(side * (x + 0.025), -0.03, z + 0.004),
          new THREE.Vector3(side * (x + 0.010), -0.23, z - 0.006),
          new THREE.Vector3(side * (x - 0.030), -0.42, z - 0.020)
        ]);
        var lock = new THREE.Mesh(
          new THREE.TubeGeometry(curve, 18, rear ? 0.072 : 0.061, 9, false), hm
        );
        lock.castShadow = true;
        head.add(lock);
        hs(rear ? 0.074 : 0.063, side * (x - 0.030), -0.42, z - 0.020, 12, 0.92, 1.08, 0.86);
      }
      [-1, 1].forEach(function (s) {
        curvedLock(s, true);
        curvedLock(s, false);
      });
      // 连续的中分弧形发际线。旧版两颗压扁球在额头上会像贴了两个圆团。
      function fringe(points, radius) {
        var f = new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 14, radius, 9, false), hm
        );
        f.castShadow = true;
        head.add(f);
      }
      fringe([
        new THREE.Vector3(-0.278, 0.145, 0.245),
        new THREE.Vector3(-0.205, 0.235, 0.305),
        new THREE.Vector3(-0.090, 0.292, 0.322),
        new THREE.Vector3(-0.018, 0.305, 0.316)
      ], 0.047);
      fringe([
        new THREE.Vector3(0.018, 0.305, 0.316),
        new THREE.Vector3(0.095, 0.292, 0.322),
        new THREE.Vector3(0.205, 0.235, 0.305),
        new THREE.Vector3(0.278, 0.145, 0.245)
      ], 0.047);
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
      // 只保留一枚贴在鬓角的横向小发夹。旧版两侧各三根竖条落在脸颊旁，
      // 缩小后很像蓝白色“泪痕”。
      var clip = box(head, 0.060, 0.015, 0.012, plain(0xd6b66f, 0.38, 0.55),
        -0.278, 0.105, 0.282, false);
      clip.rotation.z = -0.24;
      var clip2 = box(head, 0.045, 0.010, 0.010, plain(0xf0d99a, 0.34, 0.42),
        -0.268, 0.083, 0.284, false);
      clip2.rotation.z = -0.24;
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
      // 男主：黑色短碎发，保留清楚的 Q 版额头和眉眼区域。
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
    // 胸腔独立于骨盆，可在步行时做轻微反向扭转；旧版整个人共用一个刚性轴。
    var upper = new THREE.Group();
    body.add(upper);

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
      var kneeCap = sph(knee, legR * 0.78, pantMat, 0, 0, 0.006, 14, true);
      kneeCap.scale.set(0.94, 0.66, 0.76);
      part(knee, limbGeometry(legR * 0.94, legR * 0.72, 0.50, 0.06), pantMat, 0, -0.25, 0, true);
      box(knee, 0.012, 0.47, 0.012, seamMat, side * legR * 0.9, -0.25, 0, false);
      cyl(knee, legR * 0.76, legR * 0.76, 0.045, cuffMat, 0, -0.48, 0, 12, false);
      // 鞋：鞋底 + 鞋帮 + 鞋头 + 鞋带
      var shoe = new THREE.Group();
      shoe.position.set(0, -0.50, 0.045);
      knee.add(shoe);
      box(shoe, 0.225, 0.042, 0.35, soleMat, 0, -0.045, 0, true);
      var upperShoe = sph(shoe, 0.125, shoeMat, 0, 0.035, 0.025, 16, true);
      upperShoe.scale.set(0.86, 0.57, 1.28);
      var toe = sph(shoe, 0.108, shoeMat, 0, 0.018, 0.145, 14, true);
      toe.scale.set(1.02, 0.58, 1.03);
      for (var i = 0; i < 3; i++) {
        box(shoe, 0.13, 0.011, 0.014, soleMat, 0, 0.102 - i * 0.018, 0.01 + i * 0.045, false);
      }
      return { hip: hip, knee: knee, foot: shoe };
    }
    var legL = makeLeg(-1), legR2 = makeLeg(1);

    // ===== 躯干：曲面肩→腰→髋 =====
    var torso = part(upper, torsoGeometry(shoulder, waist, torsoD, 0.78), topMat, 0, 1.47, 0, true);
    // 左右独立的三角肌只做轻微过渡，不再形成外翻的肩垫轮廓。
    [-1, 1].forEach(function (s) {
      var deltoid = sph(upper, shoulder * 0.27, topMat,
        s * shoulder * 0.96, 1.73, 0, 18, true);
      deltoid.scale.set(0.92, 0.72, torsoD * 0.78);
    });
    // 腰线 / 皮带
    cyl(body, waist * 1.05, waist * 1.05, 0.075, plain(0x2a2723, 0.7), 0, 1.045, 0, 18, false);
    box(body, 0.075, 0.055, 0.03, plain(0xb99a5e, 0.35, 0.75), 0, 1.045, front * 0.72, false);
    var pelvis = sph(body, waist * 1.08, pantMat, 0, 1.075, 0, 18, true);
    pelvis.scale.set(1.04, 0.50, torsoD * 0.94);

    // 上衣结构：领口、门襟/纽扣、口袋、下摆罗纹
    if (o.turtleneck) {
      cyl(upper, 0.175, 0.19, 0.20, topMat, 0, 1.97, 0, 16, true);
      cyl(upper, 0.186, 0.182, 0.05, cuffMat, 0, 2.075, 0, 16, false);
      // 针织下摆罗纹
      cyl(body, waist * 1.03, waist * 1.03, 0.055, cuffMat, 0, 1.03, 0, 16, false);
    } else {
      // 衬衫翻领 + 门襟 + 纽扣 + 胸袋
      cyl(upper, 0.135, 0.155, 0.20, sm, 0, 1.94, 0, 12, true);
      [-1, 1].forEach(function (s) {
        var lap = box(upper, 0.13, 0.17, 0.02, cuffMat, s * 0.088, 1.965, front * 0.62, false);
        lap.rotation.z = s * 0.42;
        lap.rotation.x = -0.28;
      });
      box(upper, 0.05, 0.60, 0.018, cuffMat, 0, 1.50, front + 0.012, false);
      for (var b = 0; b < 4; b++) {
        sph(upper, 0.014, plain(0xd8d2c4, 0.5), 0, 1.28 + b * 0.145, front + 0.026, 8, false);
      }
      box(upper, 0.16, 0.15, 0.014, topMat, 0.20, 1.62, front * 0.86, false);
      cyl(body, waist * 1.02, waist * 1.02, 0.05, cuffMat, 0, 1.035, 0, 16, false);
    }

    // 围裙（小昊做家务）：胸兜 + 系带 + 腰带 + 口袋
    if (o.apron) {
      var apronMat = cloth(o.apron);
      box(upper, 0.46, 0.56, 0.035, apronMat, 0, 1.36, front + 0.035, true);
      box(upper, 0.30, 0.16, 0.03, apronMat, 0, 1.56, front + 0.055, false);
      [-1, 1].forEach(function (s) {
        box(upper, 0.055, 0.32, 0.02, apronMat, s * 0.15, 1.83, front * 0.55, false);
      });
      cyl(body, waist * 1.06, waist * 1.06, 0.055, apronMat, 0, 1.10, 0, 16, false);
      box(upper, 0.18, 0.15, 0.02, apronMat, -0.11, 1.24, front + 0.055, false);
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
      // 给腋下留出清楚的负空间；旧版锚点太靠内，手臂会整条陷进躯干。
      arm.position.set(side * (shoulder + 0.070), 1.72, 0);
      upper.add(arm);
      part(arm, limbGeometry(0.105, 0.09, 0.38, 0.07), topMat, 0, -0.19, 0, true);
      var elbow = new THREE.Group();
      elbow.position.set(0, -0.38, 0);
      arm.add(elbow);
      var elbowCap = sph(elbow, 0.092, topMat, 0, 0, 0, 14, true);
      elbowCap.scale.set(1, 0.78, 0.92);
      part(elbow, limbGeometry(0.09, 0.076, 0.34, 0.05), topMat, 0, -0.17, 0, true);
      cyl(elbow, 0.084, 0.084, 0.055, cuffMat, 0, -0.325, 0, 12, false);
      // Q 版手掌：柔和的连体手型，避免四根僵硬小圆柱像叉子。
      var hand = new THREE.Group();
      hand.position.set(0, -0.36, 0);
      elbow.add(hand);
      var palm = sph(hand, 0.078, sm, 0, -0.069, 0.012, 14, true);
      palm.scale.set(0.88, 1.30, 0.64);
      var thumb = sph(hand, 0.036, sm, -side * 0.070, -0.058, 0.035, 10, false);
      thumb.scale.set(0.72, 1.25, 0.64);
      thumb.rotation.z = side * 0.62;
      // 手表（小昊）/ 细手链
      if (o.watch) cyl(elbow, 0.088, 0.088, 0.035, plain(0x33383d, 0.4, 0.6), 0, -0.30, 0, 12, false);
      return { arm: arm, elbow: elbow };
    }
    var armL = makeArm(-1), armR = makeArm(1);

    // ===== 头 =====
    var head = new THREE.Group();
    head.position.set(0, 2.04, 0);
    head.scale.setScalar(o.headScale || 0.80);
    upper.add(head);
    var face = new THREE.Group();
    face.scale.set(o.faceW || 1, o.faceH || 1, o.faceD || 1);
    head.add(face);
    // 全体角色统一使用几何 Q 版脸，不再把照片贴成面具；身份由发型、轮廓和服装表达。
    buildGeoFace(face, o);
    buildHair(head, o);

    contactShadow(root);

    root.userData = {
      body: body, upper: upper, hipL: legL.hip, hipR: legR2.hip,
      kneeL: legL.knee, kneeR: legR2.knee,
      footL: legL.foot, footR: legR2.foot,
      armL: armL.arm, armR: armR.arm,
      elbowL: armL.elbow, elbowR: armR.elbow,
      head: head, face: face, torso: torso,
      baseHeadY: 2.04,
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
    if (u.upper) u.upper.rotation.y = c.upperYaw || 0;
    u.head.position.y = c.headY;
    u.head.rotation.x = c.headX || 0;
    u.head.rotation.y = c.headYaw || 0;
    u.head.rotation.z = c.headRoll || 0;
  }

  H.pose = function (p, mode, t, dt) {
    var u = p.userData;
    if (!u) return;
    var k = dt ? Math.min(1, dt * 9.2) : 0.30;
    // 步态由真实移动速度推进，不再原地按绝对时间机械摆动。
    // 起步会逐渐放大步幅，停下会自然收腿，NPC 与玩家也不会完全同频。
    var speed = H.clamp(u.motionSpeed || 0, 0, 4.5);
    if (mode === 'walk') u.gaitPhase += (dt || 0.016) * (4.15 + speed * 0.88);
    var ph = mode === 'walk' ? u.gaitPhase : t * 1.35;
    var s = Math.sin(ph), s2 = Math.sin(ph + Math.PI);
    // 不同家具的坐垫高度不同。由坐垫高度反解大腿角度，让骨盆落在坐垫上、
    // 小腿保持竖直、鞋底同时贴地，避免高沙发里只露出半截身体。
    var seatHeight = u.seatHeight === undefined ? 0.58 : u.seatHeight;
    var seatedHipY = seatHeight + 0.08;
    var thighCos = H.clamp((seatedHipY - 0.586) / 0.46, 0.04, 0.84);
    var seatedAngle = Math.acos(thighCos);
    var seatedBodyY = seatedHipY - 1.02;
    set(u, 'bodySide', 0, k);
    set(u, 'headRoll', 0, k);
    set(u, 'upperYaw', 0, k);
    ['hipLy', 'hipRy', 'hipLz', 'hipRz', 'footLz', 'footRz',
      'armLy', 'armRy', 'elbowLz', 'elbowRz'].forEach(function (key) { set(u, key, 0, k); });

    if (mode === 'walk') {
      var stride = 0.13 + Math.min(1, speed / 3.8) * 0.25;
      var liftL = Math.max(0, -s), liftR = Math.max(0, -s2);
      set(u, 'hipL', s * stride, k); set(u, 'hipR', s2 * stride, k);
      set(u, 'hipLy', -s * 0.034, k); set(u, 'hipRy', -s2 * 0.034, k);
      set(u, 'hipLz', -s * 0.022, k); set(u, 'hipRz', -s2 * 0.022, k);
      set(u, 'kneeL', liftL * (0.40 + stride * 0.34) + 0.035, k);
      set(u, 'kneeR', liftR * (0.40 + stride * 0.34) + 0.035, k);
      // 脚掌在摆动末端抬脚尖，着地前回正，避免木偶式平脚滑行。
      set(u, 'footL', -liftL * 0.28 + Math.max(0, s) * 0.075, k);
      set(u, 'footR', -liftR * 0.28 + Math.max(0, s2) * 0.075, k);
      set(u, 'footLz', -s * 0.012, k); set(u, 'footRz', -s2 * 0.012, k);
      set(u, 'armL', -s * stride * 0.72 - 0.035, k); set(u, 'armR', s * stride * 0.72 - 0.035, k);
      set(u, 'armLy', s * 0.040, k); set(u, 'armRy', s2 * 0.040, k);
      set(u, 'armLz', -0.060 + s * 0.012, k); set(u, 'armRz', 0.060 + s * 0.012, k);
      set(u, 'elbowL', -0.27 - Math.max(0, s) * 0.12, k);
      set(u, 'elbowR', -0.27 - Math.max(0, -s) * 0.12, k);
      set(u, 'elbowLz', -0.018, k); set(u, 'elbowRz', 0.018, k);
      set(u, 'bodyY', 0.009 - Math.cos(ph * 2) * (0.006 + stride * 0.012), k);
      set(u, 'bodySide', s * 0.015, k);
      set(u, 'bodyZ', -s * 0.018, k); set(u, 'bodyX', 0.012 + speed * 0.0022, k);
      set(u, 'bodyYaw', -s * 0.034, k);
      set(u, 'upperYaw', s * 0.076, k);
      set(u, 'headY', u.baseHeadY - 0.004, k);
      set(u, 'headX', -0.010, k); set(u, 'headYaw', -s * 0.030, k);
      set(u, 'headRoll', s * 0.012, k);
    } else if (mode === 'sit') {
      set(u, 'hipL', -seatedAngle, k); set(u, 'hipR', -seatedAngle, k);
      set(u, 'kneeL', seatedAngle, k); set(u, 'kneeR', seatedAngle, k);
      set(u, 'footL', 0.03, k); set(u, 'footR', 0.03, k);
      set(u, 'armL', -0.34, k); set(u, 'armR', -0.34, k);
      set(u, 'armLz', -0.045, k); set(u, 'armRz', 0.045, k);
      set(u, 'elbowL', -0.42, k); set(u, 'elbowR', -0.42, k);
      set(u, 'bodyY', seatedBodyY, k); set(u, 'bodyZ', 0, k); set(u, 'bodyX', 0.02, k);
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
      set(u, 'hipL', -seatedAngle, k); set(u, 'hipR', -seatedAngle, k);
      set(u, 'kneeL', seatedAngle, k); set(u, 'kneeR', seatedAngle, k);
      set(u, 'footL', 0.02, k); set(u, 'footR', 0.02, k);
      set(u, 'armL', -1.0, k); set(u, 'armR', -1.0, k);
      set(u, 'armLz', 0.2, k); set(u, 'armRz', -0.2, k);
      set(u, 'elbowL', -0.65, k); set(u, 'elbowR', -0.65, k);
      set(u, 'bodyY', seatedBodyY, k); set(u, 'bodyZ', 0, k); set(u, 'bodyX', 0.08, k);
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
      set(u, 'armLz', -0.062 + weight * 0.012, k); set(u, 'armRz', 0.062 + weight * 0.012, k);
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
      shoulder: 0.285, waist: 0.235, hipWidth: 0.17, legR: 0.104, headScale: 0.82
    });
  };
  H.createBoy = function () {
    return H.createPerson({
      skin: 0xe3ae8f, brow: 0x2f2723, eye: 0x2d2522, hair: 0x211d1b, hairStyle: 'short',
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
      shoulder: 0.35, waist: 0.285, hipWidth: 0.18, legR: 0.118,
      apron: 0x8fa6ae, watch: true, headScale: 0.78
    });
  };
})();
