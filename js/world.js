/* 场景：写实向乔治亚式泰晤士河畔别墅 + 室内 + 河岸 */
(function () {
  'use strict';
  var H = window.HOUSE;

  var WOOD = 0x8a5f42, DARKWOOD = 0x4f3b2e;
  var METAL = 0x5d6467, BRASS = 0xb99a5e;

  // ---------- 真实材质快捷方式 ----------
  function tex(p, w, h, d, key, x, y, z, tile, color, rough, extra) {
    var e = { tile: tile, color: color, roughness: rough, normal: extra && extra.normal };
    if (extra && extra.noShadow) e.noShadow = true;
    return H.boxMat(p, w, h, d, key, x, y, z, e);
  }
  function brick(p, w, h, d, x, y, z, e)   { return tex(p, w, h, d, 'brick', x, y, z, 1.25, 0xffffff, 0.96, e); }
  function stone(p, w, h, d, x, y, z, e)   { return tex(p, w, h, d, 'plaster', x, y, z, 1.6, 0xece6da, 0.88, e); }
  function marble(p, w, h, d, x, y, z, e)  { return tex(p, w, h, d, 'marble', x, y, z, 1.5, 0xf2eee4, 0.72, e); }
  function wood(p, w, h, d, x, y, z, e)    { return tex(p, w, h, d, 'wood', x, y, z, 1.4, 0xd8b48a, 0.78, e); }
  function oak(p, w, h, d, x, y, z, e)     { return tex(p, w, h, d, 'oak', x, y, z, 2.0, 0xbd9a73, 0.78, e); }
  function parquet(p, w, h, d, x, y, z, e) { return tex(p, w, h, d, 'parquet', x, y, z, 2.0, 0xd6b48b, 0.72, e); }
  function carpet(p, w, h, d, x, y, z, e)  { return tex(p, w, h, d, 'carpet', x, y, z, 2.4, 0xe0c7b2, 0.98, e); }
  function cloth(p, w, h, d, x, y, z, e)   { return tex(p, w, h, d, 'fabric', x, y, z, 1.4, 0xb9c3c2, 0.94, e); }
  function paving(p, w, h, d, x, y, z, e)  { return tex(p, w, h, d, 'paving', x, y, z, 1.8, 0xd9d2c4, 0.95, e); }
  function roofTile(p, w, h, d, x, y, z, e) { return tex(p, w, h, d, 'roof', x, y, z, 2.0, 0xd8cbc2, 0.92, e); }
  function lawn(p, w, d, x, y, z, e) {
    var m = H.mesh(new THREE.PlaneGeometry(w, d), H.surface('grass', {
      color: e && e.color ? e.color : 0x8fae7a, roughness: 0.98, normal: 0.5
    }), x, y, z, p, false);
    m.rotation.x = -Math.PI / 2;
    var uv = m.geometry.attributes.uv;
    for (var i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 3, uv.getY(i) * d / 3);
    uv.needsUpdate = true;
    return m;
  }

  // ---------- 墙体 ----------
  function wallPieceZ(z, x1, x2, parent, skipTop) {
    var len = x2 - x1, cx = (x1 + x2) / 2;
    var inside = parent === H.floor;
    var target = inside ? H.innerWalls : parent;
    tex(target, len, 3.4, 0.26, inside ? 'plaster' : 'brick', cx, 1.7, z,
      inside ? 3 : 1.25, inside ? 0xf6f2e9 : 0xffffff, 0.95);
    stone(target, len, 0.2, 0.34, cx, 0.1, z, { noShadow: true });
    if (!skipTop) stone(target, len, 0.14, 0.34, cx, 3.32, z, { noShadow: true });
    // 室内隔墙只在室外视角可见，室内不参与碰撞（消除空气墙）
    H.obstacle(cx, z, len, 0.26, inside ? 'interior' : 'solid');
  }
  function wallPieceX(x, z1, z2, parent, skipTop) {
    var len = z2 - z1, cz = (z1 + z2) / 2;
    var inside = parent === H.floor;
    var target = inside ? H.innerWalls : parent;
    tex(target, 0.26, 3.4, len, inside ? 'plaster' : 'brick', x, 1.7, cz,
      inside ? 3 : 1.25, inside ? 0xf6f2e9 : 0xffffff, 0.95);
    stone(target, 0.34, 0.2, len, x, 0.1, cz, { noShadow: true });
    if (!skipTop) stone(target, 0.34, 0.14, len, x, 3.32, cz, { noShadow: true });
    H.obstacle(x, cz, 0.26, len, inside ? 'interior' : 'solid');
  }
  function wallZ(z, x1, x2, gaps, parent, skipTop) {
    var cur = x1;
    gaps.slice().sort(function (a, b) { return a[0] - b[0]; }).forEach(function (g) {
      if (g[0] > cur) wallPieceZ(z, cur, g[0], parent, skipTop);
      cur = Math.max(cur, g[1]);
    });
    if (cur < x2) wallPieceZ(z, cur, x2, parent, skipTop);
  }
  function wallX(x, z1, z2, gaps, parent, skipTop) {
    var cur = z1;
    gaps.slice().sort(function (a, b) { return a[0] - b[0]; }).forEach(function (g) {
      if (g[0] > cur) wallPieceX(x, cur, g[0], parent, skipTop);
      cur = Math.max(cur, g[1]);
    });
    if (cur < z2) wallPieceX(x, cur, z2, parent, skipTop);
  }

  // 英式推拉窗：石套 + 六格玻璃 + 窗台 + 过梁
  function windowAt(parent, x, y, z, rotY, w, h) {
    var g = new THREE.Group();
    g.position.set(x, y, z); g.rotation.y = rotY || 0; parent.add(g);
    stone(g, w + 0.36, h + 0.34, 0.14, 0, 0, -0.05, { noShadow: true });
    wood(g, w + 0.1, h + 0.1, 0.13, 0, 0, 0.03, { noShadow: true });
    var glass = H.box(g, w - 0.04, h - 0.04, 0.06, 0x6f8fa0, 0, 0, 0.08, {
      noShadow: true, mat: { roughness: 0.14, metalness: 0.32, emissive: 0x27455c, emissiveIntensity: 0.12 }
    });
    // 六格窗棂
    [-1, 1].forEach(function (s) {
      wood(g, 0.045, h - 0.04, 0.1, s * (w - 0.04) / 6, 0, 0.1, { noShadow: true });
    });
    [-1, 1].forEach(function (s) {
      wood(g, w - 0.04, 0.045, 0.1, 0, s * (h - 0.04) / 6, 0.1, { noShadow: true });
    });
    wood(g, w - 0.04, 0.045, 0.1, 0, 0, 0.1, { noShadow: true });
    // 中挺与窗台、过梁
    wood(g, 0.07, h, 0.12, 0, 0, 0.11, { noShadow: true });
    marble(g, w + 0.5, 0.11, 0.34, 0, -h / 2 - 0.19, 0.1, { noShadow: true });
    stone(g, w + 0.46, 0.15, 0.3, 0, h / 2 + 0.2, 0.02, { noShadow: true });
    return glass;
  }

  function bowWindow(parent, x, z) {
    var g = new THREE.Group(); g.position.set(x, 0, z); parent.add(g);
    [[-1.05, 0.12, 0.11], [-0.35, 0.55, 0.04], [0.35, 0.55, -0.04], [1.05, 0.12, -0.11]].forEach(function (s) {
      var w = new THREE.Group(); w.position.set(s[0], 1.78, s[1]); w.rotation.y = s[2]; g.add(w);
      stone(w, 1.12, 1.94, 0.12, 0, 0, -0.04, { noShadow: true });
      H.box(w, 0.9, 1.7, 0.06, 0x6f8fa0, 0, 0, 0.05, {
        noShadow: true, mat: { roughness: 0.15, metalness: 0.3, emissive: 0x27455c, emissiveIntensity: 0.1 }
      });
      [-0.3, 0, 0.3].forEach(function (u) { wood(w, 0.04, 1.7, 0.09, u, 0, 0.08, { noShadow: true }); });
      [-0.55, 0, 0.55].forEach(function (v) { wood(w, 0.9, 0.04, 0.09, 0, v, 0.08, { noShadow: true }); });
    });
    marble(g, 3.6, 0.16, 1.05, 0, 0.82, 0.34, { noShadow: true });
    stone(g, 3.65, 0.2, 1.05, 0, 2.8, 0.34, { noShadow: true });
  }

  // ---------- 建筑外壳 ----------
  function buildShell(scene) {
    H.floor = new THREE.Group(); scene.add(H.floor);
    H.outside = new THREE.Group(); scene.add(H.outside);
    H.frontWall = new THREE.Group(); scene.add(H.frontWall);
    H.innerWalls = new THREE.Group(); scene.add(H.innerWalls);
    H.roof = new THREE.Group(); H.roof.visible = false; scene.add(H.roof);

    // 地板：不同房间不同材质
    parquet(H.floor, 14.5, 0.2, 10.5, 0, -0.1, 0, { noShadow: true });
    parquet(H.floor, 6.9, 0.035, 4.9, -3.5, 0.015, 2.5, { noShadow: true });
    marble(H.floor, 6.9, 0.035, 4.9, 3.5, 0.015, 2.5, { noShadow: true });
    parquet(H.floor, 6.9, 0.035, 4.9, -3.5, 0.015, -2.5, { noShadow: true });
    parquet(H.floor, 6.9, 0.035, 4.9, 3.5, 0.015, -2.5, { noShadow: true });

    wallZ(-5, -7, 7, [[-1.7, 1.7]], H.outside);
    wallX(-7, -5, 5, [], H.outside);
    wallX(7, -5, 5, [], H.outside);
    wallZ(5, -7, 7, [[-1.25, 1.25]], H.frontWall);
    wallX(0, -3.0, 3.0, [[-2.4, -1.2], [1.2, 2.4]], H.floor, true);
    wallZ(0, -7, 7, [[-4.2, -2.8], [2.8, 4.2]], H.floor, true);

    // 门廊：石柱 + 檐口 + 三角楣
    [-2.25, -0.85, 0.85, 2.25].forEach(function (x) {
      H.cyl(H.frontWall, 0.18, 0.2, 2.9, H.surface('plaster', { color: 0xeee8dc, roughness: 0.85 }), x, 1.45, 5.9, 16);
      H.cyl(H.frontWall, 0.25, 0.25, 0.14, H.surface('marble', { color: 0xf2ede2, roughness: 0.7 }), x, 3.0, 5.9, 16);
      H.cyl(H.frontWall, 0.27, 0.24, 0.16, H.surface('marble', { color: 0xf2ede2, roughness: 0.7 }), x, 0.13, 5.9, 16);
      // 柱身凹槽
      for (var i = 0; i < 8; i++) {
        var a = i / 8 * Math.PI * 2;
        H.cyl(H.frontWall, 0.012, 0.012, 2.72, 0xdfd8cb, x + Math.cos(a) * 0.19, 1.45, 5.9 + Math.sin(a) * 0.19, 5, { noShadow: true });
      }
    });
    stone(H.frontWall, 5.6, 0.3, 1.6, 0, 3.26, 5.9);
    var pediment = new THREE.Shape();
    pediment.moveTo(-2.95, 3.42); pediment.lineTo(2.95, 3.42); pediment.lineTo(0, 4.55); pediment.closePath();
    H.mesh(new THREE.ShapeGeometry(pediment), H.surface('plaster', { color: 0xf1ebe0, roughness: 0.86 }), 0, 0, 5.86, H.frontWall, false);
    // 门套：石质过梁 + 实木门框，门洞 x∈[-1.25,1.25]
    wood(H.frontWall, 0.15, 3.02, 0.30, -1.30, 1.51, 5.16);
    wood(H.frontWall, 0.15, 3.02, 0.30, 1.30, 1.51, 5.16);
    wood(H.frontWall, 2.75, 0.15, 0.30, 0, 3.12, 5.16);
    stone(H.frontWall, 3.05, 0.22, 0.40, 0, 3.25, 5.16, { noShadow: true });
    // 双扇门常开：门轴在洞边、门板向门廊敞开，中间通道完全无遮挡
    // （旧版是一扇偏左的关闭门板，玩家/NPC 从门洞走过去必然穿门）
    H.frontDoors = [];
    [-1, 1].forEach(function (s) {
      var hinge = new THREE.Group();
      hinge.position.set(s * 1.22, 0.14, 5.16);  // 门板下沿抬离门廊台阶，避免插进石阶
      hinge.rotation.y = 0;
      H.frontWall.add(hinge);
      var leaf = new THREE.Group();
      leaf.position.x = -s * 0.59;   // 门板从门轴向门洞中心延伸
      hinge.add(leaf);
      wood(leaf, 1.18, 2.60, 0.09, 0, 1.30, 0);
      [[-0.30, 0.72], [0.30, 0.72], [-0.30, 1.82], [0.30, 1.82]].forEach(function (p) {
        wood(leaf, 0.48, 0.80, 0.035, p[0], p[1], 0.06, { noShadow: true });
      });
      // 门把、锁孔、门铰
      H.sph(leaf, 0.052, BRASS, -s * 0.46, 1.30, 0.075, 12, { noShadow: true });
      H.box(leaf, 0.075, 0.045, 0.02, BRASS, -s * 0.46, 1.02, 0.075, { noShadow: true });
      [0.55, 1.32, 2.08].forEach(function (hy) {
        H.box(hinge, 0.05, 0.14, 0.055, BRASS, -s * 0.02, hy, 0.05, { noShadow: true });
      });
      H.frontDoors.push({ hinge: hinge, openAngle: s * 1.35 });
    });
    // 台阶
    marble(H.frontWall, 3.0, 0.18, 0.62, 0, 0.04, 6.1, { noShadow: true });
    marble(H.frontWall, 3.3, 0.16, 0.6, 0, -0.12, 6.6, { noShadow: true });

    // 窗户
    windowAt(H.frontWall, -4.6, 1.9, 5.18, 0, 1.52, 1.68);
    windowAt(H.frontWall, 4.6, 1.9, 5.18, 0, 1.52, 1.68);
    windowAt(H.frontWall, -4.6, 3.65, 5.18, 0, 1.12, 0.92);
    windowAt(H.frontWall, 4.6, 3.65, 5.18, 0, 1.12, 0.92);
    windowAt(H.outside, -6.9, 1.9, -2.5, Math.PI / 2, 1.5, 1.6);
    windowAt(H.outside, 6.9, 1.9, -2.5, -Math.PI / 2, 1.5, 1.6);
    windowAt(H.outside, -6.9, 1.9, 2.5, Math.PI / 2, 1.5, 1.6);
    windowAt(H.outside, 6.9, 1.9, 2.5, -Math.PI / 2, 1.5, 1.6);
    windowAt(H.outside, -4.4, 1.9, -5.18, Math.PI, 1.6, 1.55);
    windowAt(H.outside, 4.4, 1.9, -5.18, Math.PI, 1.6, 1.55);
    bowWindow(H.outside, -4.6, 5.3);

    // 后门单独成组：从正门朝里看时隐藏，避免前后两套门框重叠成“灰色杆子”。
    H.backEntrance = new THREE.Group(); H.outside.add(H.backEntrance);
    wood(H.backEntrance, 0.15, 3.18, 0.30, -1.72, 1.59, -5.12);
    wood(H.backEntrance, 0.15, 3.18, 0.30, 1.72, 1.59, -5.12);
    wood(H.backEntrance, 3.58, 0.15, 0.30, 0, 3.24, -5.12);
    H.backDoors = [];
    [-1, 1].forEach(function (s) {
      var hinge = new THREE.Group();
      hinge.position.set(s * 1.66, 0.17, -5.12);  // 下沿抬离后门台阶
      hinge.rotation.y = 0;
      H.backEntrance.add(hinge);
      var leaf = new THREE.Group();
      leaf.position.x = -s * 0.79;
      hinge.add(leaf);
      wood(leaf, 1.58, 2.76, 0.10, 0, 1.38, 0, { noShadow: true });
      H.box(leaf, 1.34, 2.50, 0.05, 0xa9c9d2, 0, 1.38, 0.06, {
        noShadow: true, mat: {
          roughness: 0.08, metalness: 0.12, transparent: true, opacity: 0.30,
          depthWrite: false, emissive: 0x365c68, emissiveIntensity: 0.08
        }
      });
      [-0.44, 0.44].forEach(function (u) { wood(leaf, 0.04, 2.50, 0.09, u, 1.38, 0.10, { noShadow: true }); });
      [-0.88, -0.29, 0.29, 0.88].forEach(function (v) { wood(leaf, 1.34, 0.04, 0.09, 0, 1.38 + v, 0.10, { noShadow: true }); });
      H.sph(leaf, 0.045, BRASS, -s * 0.62, 1.35, 0.13, 10, { noShadow: true });
      [0.55, 1.47, 2.40].forEach(function (hy) {
        H.box(hinge, 0.05, 0.14, 0.05, BRASS, -s * 0.02, hy, 0.05, { noShadow: true });
      });
      H.backDoors.push({ hinge: hinge, openAngle: -s * 1.30 });
    });
    marble(H.backEntrance, 3.8, 0.16, 0.85, 0, 0.08, -5.55, { noShadow: true });

    // 二层：石腰带 + 红砖墙 + 推拉窗 + 法式小阳台（挂在屋顶组，室内视角自动隐藏）
    var up = new THREE.Group(); up.position.y = 3.0; H.roof.add(up);
    brick(up, 14.2, 3.0, 0.26, 0, 1.9, -5);
    brick(up, 0.26, 3.0, 10, -7, 1.9, 0);
    brick(up, 0.26, 3.0, 10, 7, 1.9, 0);
    brick(up, 14.2, 3.0, 0.26, 0, 1.9, 5);
    stone(up, 14.2, 0.16, 0.36, 0, 0.42, 5.18, { noShadow: true });
    stone(up, 14.2, 0.16, 0.36, 0, 0.42, -5.18, { noShadow: true });
    [-7.05, 7.05].forEach(function (x) {
      marble(up, 0.34, 0.3, 10.4, x, 0.6, 0, { noShadow: true });
      marble(up, 0.34, 0.3, 10.4, x, 2.9, 0, { noShadow: true });
    });
    windowAt(up, -4.7, 1.9, 5.18, 0, 1.42, 1.6);
    windowAt(up, 4.7, 1.9, 5.18, 0, 1.42, 1.6);
    windowAt(up, 0, 1.9, 5.18, 0, 1.45, 1.7);
    windowAt(up, -4.5, 1.9, -5.18, Math.PI, 1.45, 1.6);
    windowAt(up, 4.5, 1.9, -5.18, Math.PI, 1.45, 1.6);
    windowAt(up, -6.9, 1.9, -2.5, Math.PI / 2, 1.35, 1.5);
    windowAt(up, 6.9, 1.9, 2.5, -Math.PI / 2, 1.35, 1.5);
    // 白色百叶窗
    [-4.7, 4.7].forEach(function (x) {
      [-1, 1].forEach(function (s) {
        var sh = new THREE.Group(); sh.position.set(x + s * 1.08, 1.9, 5.32); up.add(sh);
        wood(sh, 0.42, 1.64, 0.06, 0, 0, 0, { noShadow: true });
        for (var i = 0; i < 8; i++) wood(sh, 0.36, 0.035, 0.03, 0, -0.65 + i * 0.19, 0.05, { noShadow: true });
      });
    });
    // 中央法式小阳台
    wood(up, 1.8, 0.1, 0.5, 0, 1.0, 5.5, { noShadow: true });
    for (var br = -0.8; br <= 0.8; br += 0.2) {
      H.cyl(up, 0.018, 0.018, 0.52, 0x3f4442, br, 1.28, 5.72, 6, { noShadow: true });
    }
    H.box(up, 1.75, 0.035, 0.035, 0x3f4442, 0, 1.54, 5.72, { noShadow: true });
    [-6.85, 6.85].forEach(function (x) {
      H.cyl(up, 0.07, 0.07, 3.0, 0x6b6258, x, 1.9, 4.9, 10, { noShadow: true });
    });
    // 屋顶：板岩瓦 + 屋脊 + 山墙 + 烟囱
    var r1 = roofTile(up, 7.6, 0.28, 11.4, -3.52, 4.52, 0);
    r1.rotation.z = 0.305;
    var r2 = roofTile(up, 7.6, 0.28, 11.4, 3.52, 4.52, 0);
    r2.rotation.z = -0.305;
    roofTile(up, 0.5, 0.34, 11.4, 0, 5.65, 0, { noShadow: true });
    [-5.05, 5.05].forEach(function (z) {
      var s = new THREE.Shape();
      s.moveTo(-7, 3.4); s.lineTo(7, 3.4); s.lineTo(0, 5.6); s.closePath();
      H.mesh(new THREE.ShapeGeometry(s), H.surface('brick', { color: 0xf5efe6, roughness: 0.95 }), 0, 0, z, up, false);
      stone(up, 14.2, 0.18, 0.34, 0, 3.42, z + (z > 0 ? 0.03 : -0.03), { noShadow: true });
      H.box(up, 0.3, 2.2, 0.3, 0xeee7da, 0, 4.5, z + (z > 0 ? 0.03 : -0.03), { noShadow: true });
    });
    [-4.6, 4.6].forEach(function (x) {
      brick(up, 0.82, 2.15, 0.82, x, 5.3, -2.2);
      marble(up, 1.02, 0.18, 1.02, x, 6.42, -2.2, { noShadow: true });
      [-0.18, 0.18].forEach(function (o) {
        H.cyl(up, 0.14, 0.17, 0.42, 0x6d6059, x + o, 6.66, -2.2, 10, { noShadow: true });
      });
    });
    // 老虎窗
    [-3.2, 3.2].forEach(function (x) {
      var d = new THREE.Group(); d.position.set(x, 4.18, 2.4); up.add(d);
      wood(d, 1.2, 1.1, 0.9, 0, 0.55, 0);
      H.box(d, 0.9, 0.82, 0.06, 0x6f8fa0, 0, 0.58, 0.47, { noShadow: true, mat: { roughness: 0.15 } });
      var cap = roofTile(d, 1.5, 0.15, 1.1, 0, 1.18, 0.06, { noShadow: true });
      cap.rotation.z = 0;
    });

    // 腰线、角石、落水管
    // 外墙腰线必须在门洞处断开；整条贯穿会直接横在人物头部高度。
    [-4.20, 4.20].forEach(function (x) {
      stone(H.frontWall, 5.80, 0.14, 0.36, x, 2.05, 5.18, { noShadow: true });
    });
    [-4.425, 4.425].forEach(function (x) {
      stone(H.outside, 5.35, 0.14, 0.36, x, 2.05, -5.18, { noShadow: true });
    });
    [-7.05, 7.05].forEach(function (x) {
      [0.42, 1.78, 3.1].forEach(function (y) {
        marble(H.outside, 0.36, 0.34, 10.4, x, y, 0, { noShadow: true });
      });
    });
    [-6.85, 6.85].forEach(function (x) {
      H.cyl(H.outside, 0.07, 0.07, 3.5, 0x6b6258, x, 1.75, 4.9, 10, { noShadow: true });
      H.cyl(H.outside, 0.09, 0.07, 3.5, 0x6b6258, x, 1.75, -4.9, 10, { noShadow: true });
    });
  }

  // ---------- 室内墙面饰面：灰泥墙 + 窗洞收口 + 护墙板 + 线脚 + 壁灯 ----------
  // 外墙原本两面都是红砖，室内看过去很粗糙；这里在内侧贴一层暖白灰泥，
  // 并按门洞/窗洞分段，做出真实的英式室内墙面。
  // 室内墙面用「暖白漆面」而非灰色水泥贴图，才像英式乔治亚住宅的刷漆墙
  function paintPanel(parent, w, h, d, x, y, z, color) {
    return H.box(parent, w, h, d, color, x, y, z, {
      noShadow: true, mat: { roughness: 0.94, metalness: 0.0 }
    });
  }
  function panelsAlong(axis, fixed, from, to, gaps, matKey, color, thickness) {
    var cur = from;
    var segs = [];
    gaps.slice().sort(function (a, b) { return a[0] - b[0]; }).forEach(function (g) {
      if (g[0] > cur) segs.push([cur, g[0]]);
      cur = Math.max(cur, g[1]);
    });
    if (cur < to) segs.push([cur, to]);
    var th = thickness || 0.045;
    segs.forEach(function (s) {
      var len = s[1] - s[0], mid = (s[0] + s[1]) / 2;
      if (len < 0.05) return;
      if (axis === 'z') paintPanel(H.floor, len, 3.3, th, mid, 1.72, fixed, color);
      else paintPanel(H.floor, th, 3.3, len, fixed, 1.72, mid, color);
    });
    return segs;
  }
  // 门窗洞四边收口：盖住外墙砖的断面，避免室内露裸砖
  function revealJamb(axis, fixed, center, wide, tall, y, color) {
    var jamb = 0.17;
    if (axis === 'z') {
      [-1, 1].forEach(function (s) {
        paintPanel(H.floor, jamb, tall + 0.3, 0.07, center + s * (wide / 2 + jamb / 2), y, fixed, color);
      });
      paintPanel(H.floor, wide + jamb * 2, 0.16, 0.07, center, y + tall / 2 + 0.13, fixed, color);
      paintPanel(H.floor, wide + jamb * 2, 0.12, 0.12, center, y - tall / 2 - 0.1, fixed, color);
    } else {
      [-1, 1].forEach(function (s) {
        paintPanel(H.floor, 0.07, tall + 0.3, jamb, fixed, y, center + s * (wide / 2 + jamb / 2), color);
      });
      paintPanel(H.floor, 0.07, 0.16, wide + jamb * 2, fixed, y + tall / 2 + 0.13, center, color);
      paintPanel(H.floor, 0.12, 0.12, wide + jamb * 2, fixed, y - tall / 2 - 0.1, center, color);
    }
  }
  function trimLine(axis, fixed, from, to, y, w, h, color) {
    if (axis === 'z') H.box(H.floor, to - from, h, w, color, (from + to) / 2, y, fixed, { noShadow: true });
    else H.box(H.floor, w, h, to - from, color, fixed, y, (from + to) / 2, { noShadow: true });
  }
  // 室内窗洞：深色窗框 + 玻璃 + 窗台，让墙上的窗在屋里看得见
  function windowReveal(axis, fixed, center, wide, tall, y, side) {
    var g = new THREE.Group();
    if (axis === 'z') { g.position.set(center, y, fixed); g.rotation.y = side; }
    else { g.position.set(fixed, y, center); g.rotation.y = side; }
    H.floor.add(g);
    H.box(g, wide + 0.22, tall + 0.22, 0.06, 0xf0e9dc, 0, 0, 0.005, { noShadow: true });
    var glass = H.box(g, wide, tall, 0.035, 0x9ab6bf, 0, 0, 0.055, {
      noShadow: true, mat: { roughness: 0.16, metalness: 0.34, emissive: 0x3a5c6c, emissiveIntensity: 0.14 }
    });
    // 窗棂
    wood(g, 0.045, tall, 0.03, 0, 0, 0.085, { noShadow: true });
    wood(g, wide, 0.045, 0.03, 0, 0, 0.085, { noShadow: true });
    [-1, 1].forEach(function (s) { wood(g, 0.035, tall, 0.03, s * wide / 3, 0, 0.085, { noShadow: true }); });
    wood(g, wide + 0.3, 0.09, 0.2, 0, -tall / 2 - 0.09, 0.11, { noShadow: true });
    return glass;
  }
  function wallSconce(x, y, z, rotY) {
    var g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rotY; H.floor.add(g);
    H.cyl(g, 0.05, 0.05, 0.14, BRASS, 0, 0, 0.045, 10, { noShadow: true }).rotation.x = Math.PI / 2;
    H.cone(g, 0.15, 0.2, 0xf6e6c6, 0, 0.14, 0.13, 12, {
      noShadow: true, mat: { emissive: 0xffc27a, emissiveIntensity: 0.75, roughness: 0.6 }
    });
  }
  function framedArt(x, y, z, rotY, w, h, color) {
    var g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rotY; H.floor.add(g);
    wood(g, w + 0.14, h + 0.14, 0.05, 0, 0, 0, { noShadow: true });
    H.box(g, w, h, 0.055, color, 0, 0, 0.032, { noShadow: true });
    H.box(g, w - 0.1, h - 0.1, 0.02, 0xf3ead8, 0, 0, 0.062, { noShadow: true });
    H.box(g, w - 0.2, h - 0.2, 0.012, color, 0, 0, 0.075, {
      noShadow: true, mat: { roughness: 0.55 }
    });
  }

  function buildInteriorFinish() {
    var WALL = 0xf3ecdf, WOODTRIM = 0x8a6a4c;
    // 外墙内侧是实心砖，室内漆面必须完整覆盖（只在门洞留空），
    // 否则挖空处会露出砖。窗用「贴片假窗」表现，不再真的挖穿漆面。
    var backDoor = [[-1.75, 1.75]];   // 后墙中央法式门（通河边）
    var frontDoor = [[-1.3, 1.3]];    // 前墙中央大门
    panelsAlong('z', -4.845, -7, 7, backDoor, 'plaster', WALL);
    panelsAlong('z', 4.845, -7, 7, frontDoor, 'plaster', WALL);
    panelsAlong('x', -6.845, -5, 5, [], 'plaster', WALL);
    panelsAlong('x', 6.845, -5, 5, [], 'plaster', WALL);

    // 门洞四边收口，盖住砖墙断面
    revealJamb('z', -4.80, 0, 3.5, 3.05, 1.525, WALL);
    revealJamb('z', 4.80, 0, 2.6, 3.05, 1.525, WALL);

    // 通长踢脚线、护墙压条、顶角线
    // 正门和后门洞范围必须断开；旧版通长线脚横穿门洞，看起来像几根悬空杆。
    [['z', -4.80, -7, -1.75], ['z', -4.80, 1.75, 7],
     ['z', 4.80, -7, -1.30], ['z', 4.80, 1.30, 7],
     ['x', -6.80, -5, 5], ['x', 6.80, -5, 5]].forEach(function (w) {
      trimLine(w[0], w[1], w[2], w[3], 0.14, 0.1, 0.2, WOODTRIM);
      trimLine(w[0], w[1], w[2], w[3], 1.02, 0.07, 0.09, WOODTRIM);
      trimLine(w[0], w[1], w[2], w[3], 3.24, 0.14, 0.14, 0xfbf6ec);
    });
    // 护墙板：下部暖木色，仅在门洞处断开
    function wainscot(axis, fixed, from, to, gaps) {
      var cur = from, segs = [];
      gaps.forEach(function (g) { if (g[0] > cur) segs.push([cur, g[0]]); cur = Math.max(cur, g[1]); });
      if (cur < to) segs.push([cur, to]);
      segs.forEach(function (s) {
        var len = s[1] - s[0]; if (len < 0.06) return;
        var mid = (s[0] + s[1]) / 2;
        if (axis === 'z') wood(H.floor, len, 0.86, 0.025, mid, 0.53, fixed, { noShadow: true });
        else wood(H.floor, 0.025, 0.86, len, fixed, 0.53, mid, { noShadow: true });
      });
    }
    wainscot('z', -4.815, -7, 7, backDoor);
    wainscot('z', 4.815, -7, 7, frontDoor);
    wainscot('x', -6.815, -5, 5, []);
    wainscot('x', 6.815, -5, 5, []);

    // 室内侧「贴片假窗」：深色窗框 + 玻璃 + 窗台 + 窗帘盒，不挖穿漆面
    windowReveal('z', -4.78, -4.4, 1.5, 1.5, 1.95, 0);
    windowReveal('z', -4.78, 4.4, 1.5, 1.5, 1.95, 0);
    windowReveal('z', 4.78, -4.6, 1.42, 1.6, 1.95, Math.PI);
    windowReveal('z', 4.78, 4.6, 1.42, 1.6, 1.95, Math.PI);
    windowReveal('x', -6.79, -2.5, 1.4, 1.5, 1.95, Math.PI / 2);
    windowReveal('x', 6.79, -2.5, 1.4, 1.5, 1.95, -Math.PI / 2);
    windowReveal('x', 6.79, 2.5, 1.4, 1.5, 1.95, -Math.PI / 2);

    // 壁灯 + 装饰画，补足生活气息
    wallSconce(-6.78, 2.35, -0.9, Math.PI / 2);
    wallSconce(-6.78, 2.35, 0.9, Math.PI / 2);
    wallSconce(6.78, 2.35, -0.9, -Math.PI / 2);
    wallSconce(6.78, 2.35, 0.9, -Math.PI / 2);
    framedArt(-2.5, 2.2, -4.79, 0, 0.9, 0.72, 0x8fa5a8);
    framedArt(2.5, 2.2, -4.79, 0, 0.9, 0.72, 0xc0a48c);
    framedArt(-2.45, 2.2, 4.79, Math.PI, 0.9, 0.72, 0x9d8fa8);
    // 圆镜移到客厅一侧，不再正对大门悬在人物头后。
    var mirror = new THREE.Group(); mirror.position.set(-2.35, 2.35, 4.79); mirror.rotation.y = Math.PI; H.floor.add(mirror);
    var mr = H.cyl(mirror, 0.46, 0.46, 0.05, BRASS, 0, 0, 0, 28, { noShadow: true });
    mr.rotation.x = Math.PI / 2;
    var mg = H.cyl(mirror, 0.4, 0.4, 0.055, 0xb9ced2, 0, 0, 0.03, 28, {
      noShadow: true, mat: { roughness: 0.12, metalness: 0.55 }
    });
    mg.rotation.x = Math.PI / 2;
  }

  // ---------- 室内细节 ----------
  function skirting() {
    [[-6.8, 0, 0.14, 10], [6.8, 0, 0.14, 10]].forEach(function (v) {
      wood(H.floor, 0.1, 0.16, v[3], v[0], 0.08, 0, { noShadow: true });
    });
    // 正门与后门处完全断开，不再让踢脚线横跨通道。
    [[-4.15, 5, 5.3], [4.15, 5, 5.3], [-4.45, -5, 5.1], [4.45, -5, 5.1]].forEach(function (v) {
      wood(H.floor, v[2], 0.16, 0.1, v[0], 0.08, v[1], { noShadow: true });
    });
  }
  function curtains(x, z, rotY, w) {
    var g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rotY || 0; H.floor.add(g);
    [-1, 1].forEach(function (s) {
      var c = cloth(g, w * 0.3, 2.5, 0.12, s * w * 0.36, 1.85, 0.14, { noShadow: true });
      c.rotation.z = s * 0.04;
      H.cyl(g, 0.025, 0.025, 2.5, 0x6b5b4c, s * w * 0.2, 1.85, 0.2, 8, { noShadow: true });
    });
    wood(g, w + 0.3, 0.07, 0.07, 0, 3.15, 0.1, { noShadow: true });
  }

  // 单层地毯 + 独立边条。旧版把两张大面积材质面几乎贴在一起，
  // 深度缓冲会在移动镜头时争抢像素，形成用户看到的白色来回闪烁。
  function areaRug(parent, w, d, x, z) {
    var base = carpet(parent, w, 0.05, d, x, 0.045, z, { noShadow: true });
    var trimY = 0.083;
    cloth(parent, w - 0.12, 0.018, 0.055, x, trimY, z - d / 2 + 0.07, { noShadow: true });
    cloth(parent, w - 0.12, 0.018, 0.055, x, trimY, z + d / 2 - 0.07, { noShadow: true });
    cloth(parent, 0.055, 0.018, d - 0.12, x - w / 2 + 0.07, trimY, z, { noShadow: true });
    cloth(parent, 0.055, 0.018, d - 0.12, x + w / 2 - 0.07, trimY, z, { noShadow: true });
    return base;
  }

  function buildLiving() {
    areaRug(H.floor, 4.6, 2.9, -3.5, 2.5);

    var sofa = new THREE.Group(); sofa.position.set(-5.15, 0, 1.55); H.floor.add(sofa);
    cloth(sofa, 2.78, 0.42, 1.08, 0, 0.42, 0);
    cloth(sofa, 2.78, 0.76, 0.25, 0, 1.0, -0.44);
    cloth(sofa, 0.25, 0.64, 1.08, -1.27, 0.74, 0);
    cloth(sofa, 0.25, 0.64, 1.08, 1.27, 0.74, 0);
    [-0.62, 0.62].forEach(function (x) {
      cloth(sofa, 1.16, 0.18, 0.72, x, 0.74, 0.06);
      cloth(sofa, 0.44, 0.34, 0.18, x, 0.98, -0.3, { noShadow: true });
    });
    [-1.1, 1.1].forEach(function (x) { wood(sofa, 0.12, 0.28, 0.12, x, 0.14, 0.4, { noShadow: true }); });
    H.obstacle(-5.15, 1.55, 2.8, 1.2, 'furniture');
    H.addInteractable(sofa.children[0], '坐一会儿（小昊端来热茶）', function () {
      // 坐姿按实际坐垫高度反解髋、膝角度，骨盆在坐垫上且鞋底贴地。
      H.sitDown({ x: -5.15, y: 0, z: 1.52, rotY: 0, seatHeight: 0.83, exit: { x: -5.15, z: 2.95 } });
      H.showToast(H.config.her + '，坐下来歇会儿吧 ☕（按方向键起身）');
      H.setBubble('沙发是你的专座，累了' + H.config.him + '来伺候 ❤️', 3.6);
    }, new THREE.Vector3(-5.15, 0, 1.55), 2.1);

    var table = new THREE.Group(); table.position.set(-3.4, 0, 2.55); H.floor.add(table);
    wood(table, 1.55, 0.1, 0.95, 0, 0.51, 0);
    marble(table, 1.35, 0.02, 0.78, 0, 0.57, 0, { noShadow: true });
    [[-0.62, -0.34], [0.62, -0.34], [-0.62, 0.34], [0.62, 0.34]].forEach(function (p) {
      wood(table, 0.09, 0.46, 0.09, p[0], 0.25, p[1]);
    });
    H.obstacle(-3.4, 2.55, 1.5, 0.9, 'furniture');
    // 桌上花瓶与书
    H.cyl(table, 0.09, 0.12, 0.22, 0xb9cfd4, 0.5, 0.69, 0.15, 12, { noShadow: true });
    H.sph(table, 0.08, 0xd98fa3, 0.5, 0.9, 0.15, 8, { noShadow: true });
    wood(table, 0.3, 0.04, 0.22, -0.42, 0.6, 0.02, { noShadow: true });

    var gift = new THREE.Group(); gift.position.set(-3.4, 0.6, 2.55); H.floor.add(gift);
    var giftBase = H.box(gift, 0.58, 0.36, 0.58, 0xe3a2b6, 0, 0.18, 0);
    cloth(gift, 0.13, 0.37, 0.6, 0, 0.19, 0, { noShadow: true });
    cloth(gift, 0.6, 0.37, 0.13, 0, 0.19, 0, { noShadow: true });
    H.giftLid = new THREE.Group(); H.giftLid.position.set(0, 0.38, -0.29); gift.add(H.giftLid);
    H.box(H.giftLid, 0.66, 0.12, 0.66, 0xd98aa4, 0, 0.06, 0.29);
    H.giftGlow = H.sph(gift, 0.16, 0xffe9a8, 0, 0.45, 0, 12); H.giftGlow.visible = false;
    var ge = H.addInteractable(giftBase, '打开生日礼物 🎁', H.openGift, new THREE.Vector3(-3.4, 0, 2.55), 1.9);
    H.giftLid.children.forEach(function (c) { c.userData.interact = ge; });

    // 电视柜与电视
    wood(H.floor, 2.0, 0.58, 0.52, -5.4, 0.29, 4.58);
    wood(H.floor, 2.1, 0.08, 0.58, -5.4, 0.62, 4.58, { noShadow: true });
    H.tvScreen = H.box(H.floor, 1.66, 0.98, 0.1, 0x161c21, -5.4, 1.3, 4.6, {
      mat: { roughness: 0.12, metalness: 0.4, emissive: 0x000000, emissiveIntensity: 0 }
    });
    H.box(H.floor, 1.8, 1.12, 0.08, 0x2b2926, -5.4, 1.3, 4.53, { noShadow: true });
    H.obstacle(-5.4, 4.6, 2.0, 0.6, 'furniture');
    H.addInteractable(H.tvScreen, '打开 / 关闭电视', function () {
      H.state.tvOn = !H.state.tvOn;
      H.tvScreen.material.emissive.setHex(H.state.tvOn ? 0x3e7592 : 0x000000);
      H.tvScreen.material.emissiveIntensity = H.state.tvOn ? 0.85 : 0;
      H.showToast(H.state.tvOn ? '放着你最爱的电影 🎬' : '电视关了');
    }, new THREE.Vector3(-5.4, 0, 4.2), 2.1);

    // 双面壁炉作为一楼中央偏左的视觉锚点，围合客厅但给正门—后门主通道留足宽度。
    var fp = new THREE.Group(); fp.position.set(-1.75, 0, 1.25); fp.rotation.y = Math.PI / 2; H.floor.add(fp);
    var fireplaceBody = tex(fp, 1.02, 2.5, 1.7, 'plaster', 0, 1.25, 0, 2.2, 0xded2bd, 0.92);
    // 四角竖向石线脚、基座、壁炉架腰线
    [[-0.49, -0.83], [-0.49, 0.83], [0.49, -0.83], [0.49, 0.83]].forEach(function (c) {
      H.box(fp, 0.1, 2.5, 0.1, 0xd3c6ae, c[0], 1.25, c[1], { noShadow: true });
    });
    H.box(fp, 1.12, 0.16, 1.82, 0xe7dcc6, 0, 0.12, 0, { noShadow: true });
    H.box(fp, 1.16, 0.18, 1.86, 0xe7dcc6, 0, 1.62, 0, { noShadow: true });
    // 木壁炉架搁板
    wood(fp, 1.26, 0.09, 1.96, 0, 1.75, 0, { noShadow: true });
    // 双面炉膛（朝 ±z）：内凹黑膛 + 砖内壁 + 石框 + 木柴
    [-1, 1].forEach(function (s) {
      H.box(fp, 0.72, 1.0, 0.06, 0x2b2620, 0, 0.68, s * 0.86, { noShadow: true });
      brick(fp, 0.66, 0.88, 0.05, 0, 0.66, s * 0.83, { noShadow: true });
      [-0.4, 0.4].forEach(function (x) {
        H.box(fp, 0.14, 1.08, 0.1, 0xd3c6ae, x, 0.68, s * 0.88, { noShadow: true });
      });
      H.box(fp, 0.94, 0.14, 0.1, 0xd3c6ae, 0, 1.26, s * 0.88, { noShadow: true });
      [-0.22, 0, 0.22].forEach(function (x) {
        var log = H.cyl(fp, 0.075, 0.085, 0.44, 0x6d4b36, x, 0.18, s * 0.76, 8, { noShadow: true });
        log.rotation.z = Math.PI / 2 + x * 0.12;
      });
    });
    // 壁炉架上的生活摆件：相框、烛台、小花瓶
    wood(fp, 0.3, 0.38, 0.05, -0.34, 2.0, 0, { noShadow: true }).rotation.y = Math.PI / 2;
    H.box(fp, 0.055, 0.3, 0.24, 0xc8a98a, -0.31, 2.0, 0, { noShadow: true });
    [[-0.28, 0.34], [0.28, 0.34]].forEach(function (p) {
      H.cyl(fp, 0.035, 0.05, 0.26, 0xb99a5e, p[0], 1.92, p[1], 10, { noShadow: true });
      H.cone(fp, 0.05, 0.12, 0xffe6b0, p[0], 2.12, p[1], 10, {
        noShadow: true, mat: { emissive: 0xffbe70, emissiveIntensity: 0.5 }
      });
    });
    H.cyl(fp, 0.07, 0.09, 0.2, 0xb9cfd4, 0.32, 1.9, -0.3, 12, { noShadow: true });
    H.sph(fp, 0.075, 0xd98fa3, 0.32, 2.04, -0.3, 10, { noShadow: true });
    // 烟囱前后两面各挂一面小圆镜
    [-1, 1].forEach(function (s) {
      var fpm = new THREE.Group(); fpm.position.set(0, 2.16, s * 0.87); fp.add(fpm);
      var fmr = H.cyl(fpm, 0.22, 0.22, 0.05, 0xb99a5e, 0, 0, 0, 20, { noShadow: true });
      fmr.rotation.x = Math.PI / 2;
      var fmg = H.cyl(fpm, 0.18, 0.18, 0.055, 0xb9ced2, 0, 0, s * 0.03, 20, {
        noShadow: true, mat: { roughness: 0.14, metalness: 0.5 }
      });
      fmg.rotation.x = Math.PI / 2;
    });
    // 双面火焰（两个炉膛里各一组，点燃时同时亮起）
    H.fireplaceFire = new THREE.Group(); fp.add(H.fireplaceFire);
    [-1, 1].forEach(function (s) {
      var fz = s * 0.78;
      H.cone(H.fireplaceFire, 0.15, 0.5, 0xff9b42, -0.14, 0.46, fz);
      H.cone(H.fireplaceFire, 0.19, 0.68, 0xffbd57, 0, 0.54, fz);
      H.cone(H.fireplaceFire, 0.13, 0.44, 0xff7a3c, 0.14, 0.44, fz);
    });
    H.fireplaceFire.visible = false;
    H.obstacle(-1.75, 1.25, 1.7, 1.02, 'furniture');
    H.addInteractable(fireplaceBody, '点燃壁炉', function () {
      H.state.fireOn = !H.state.fireOn;
      H.applyLighting();
      H.showToast(H.state.fireOn ? '壁炉暖起来了 🔥' : '壁炉熄了');
    }, new THREE.Vector3(-2.65, 0, 1.25), 2.0);

    // 书架
    wood(H.floor, 0.48, 2.1, 1.7, -6.55, 1.05, 0.7);
    H.obstacle(-6.55, 0.7, 0.48, 1.7, 'furniture');
    [0.42, 0.98, 1.54].forEach(function (y) { wood(H.floor, 0.5, 0.07, 1.62, -6.55, y, 0.7, { noShadow: true }); });
    for (var i = 0; i < 14; i++) {
      H.box(H.floor, 0.3, 0.28 + Math.random() * 0.14, 0.1,
        [0xa9615e, 0x6b849c, 0xc2a36a, 0x7f9a78, 0x8d708f][i % 5],
        -6.55, 0.59 + (i % 3) * 0.56, 0.08 + Math.floor(i / 3) * 0.34, { noShadow: true });
    }

    // 绿植
    var plant = new THREE.Group(); plant.position.set(-6.15, 0, 2.9); H.floor.add(plant);
    H.cyl(plant, 0.3, 0.24, 0.52, 0xba9a7c, 0, 0.26, 0);
    H.sph(plant, 0.44, 0x6b9a6c, 0, 0.82, 0, 12);
    H.sph(plant, 0.32, 0x83b47d, 0.28, 1.02, 0.1, 10);
    H.sph(plant, 0.3, 0x5f9066, -0.26, 0.94, -0.1, 10);
    H.addInteractable(plant.children[0], '给绿植浇水', function () {
      H.spawnDust(new THREE.Vector3(-6.15, 1.1, 2.9), 0x7ec8e8, 10);
      H.showToast('绿植喝饱水了 🌿');
    }, new THREE.Vector3(-6.15, 0, 2.9), 1.8);

    // 吊灯：吊杆顶端收在天花线以下，灯罩用织物材质 + 极弱自发光（收敛卡通感）
    H.cyl(H.floor, 0.02, 0.02, 0.72, BRASS, -3.4, 2.94, 2.5, 8, { noShadow: true });
    H.cone(H.floor, 0.44, 0.42, 0xe8dcc2, -3.4, 2.5, 2.5, 20, { noShadow: true, mat: { roughness: 0.94, emissive: 0xffbe70, emissiveIntensity: 0.14 } });
    H.cyl(H.floor, 0.1, 0.1, 0.05, BRASS, -3.4, 2.25, 2.5, 14, { noShadow: true });

    // 墙画与窗帘
    [[-6.85, 2.15], [-6.85, 3.35]].forEach(function (p, i) {
      wood(H.floor, 0.08, 0.78, 0.62, p[0], p[1], p[2] === undefined ? 0.9 : 0.9, { noShadow: true });
      H.box(H.floor, 0.09, 0.62, 0.5, i ? 0x9fb2b8 : 0xc4a68c, p[0] + 0.01, p[1], 0.9, { noShadow: true });
    });
    curtains(-4.6, 4.85, 0, 1.8);
  }

  function buildKitchen() {
    stone(H.floor, 5.7, 0.92, 0.74, 3.5, 0.46, 4.64);
    marble(H.floor, 5.85, 0.1, 0.82, 3.5, 0.97, 4.64, { noShadow: true });
    H.obstacle(3.5, 4.64, 5.85, 0.82, 'furniture');
    // 柜门与拉手
    for (var i = 0; i < 5; i++) {
      var cx = 1.15 + i * 1.17;
      wood(H.floor, 1.02, 0.68, 0.05, cx, 0.46, 4.25, { noShadow: true });
      H.box(H.floor, 0.18, 0.035, 0.04, BRASS, cx, 0.62, 4.21, { noShadow: true });
    }
    // 大理石防溅板
    marble(H.floor, 5.7, 0.85, 0.06, 3.5, 1.62, 4.93, { noShadow: true });
    stone(H.floor, 2.5, 0.82, 0.44, 2.4, 2.62, 4.78);
    stone(H.floor, 1.7, 0.82, 0.44, 5.6, 2.62, 4.78);
    // 水槽与龙头
    marble(H.floor, 0.9, 0.08, 0.52, 1.9, 1.04, 4.62, { noShadow: true });
    H.box(H.floor, 0.68, 0.04, 0.36, 0x9fa9ad, 1.9, 1.09, 4.62, { noShadow: true });
    H.cyl(H.floor, 0.04, 0.04, 0.46, 0xc3c9c9, 1.9, 1.3, 4.86).rotation.z = -0.25;
    // 灶台与锅
    H.box(H.floor, 1.14, 0.07, 0.66, 0x33343a, 4.2, 1.05, 4.6, { noShadow: true });
    [[3.95, 4.42], [4.45, 4.42], [3.95, 4.75], [4.45, 4.75]].forEach(function (p) {
      H.cyl(H.floor, 0.16, 0.16, 0.018, 0x1f2024, p[0], 1.09, p[1], 14, { noShadow: true });
    });
    H.pot = H.cyl(H.floor, 0.35, 0.29, 0.3, 0x8b9598, 4.2, 1.26, 4.6, 18);
    H.cyl(H.floor, 0.32, 0.32, 0.035, 0xd2a86f, 4.2, 1.43, 4.6, 18, { noShadow: true });
    H.cyl(H.floor, 0.32, 0.02, 0.06, 0x7a523c, 5.05, 1.32, 4.6, 10, { noShadow: true }).rotation.z = Math.PI / 2;
    // 冰箱
    stone(H.floor, 1.2, 2.14, 0.84, 6.35, 1.07, 4.36);
    H.fridgeDoor = new THREE.Group(); H.fridgeDoor.position.set(5.76, 0, 3.92); H.floor.add(H.fridgeDoor);
    stone(H.fridgeDoor, 1.1, 1.9, 0.08, 0.55, 1.08, 0);
    H.box(H.fridgeDoor, 0.05, 0.34, 0.09, 0xa9afb0, 1.0, 1.2, 0.07, { noShadow: true });
    H.obstacle(6.35, 4.36, 1.2, 0.84, 'furniture');
    H.addInteractable(H.fridgeDoor.children[0], '打开冰箱', function () {
      H.fridgeDoor.rotation.y = H.fridgeDoor.rotation.y > 0.5 ? 0 : 1.2;
      H.showToast(H.fridgeDoor.rotation.y > 0.5 ? '便签："记得买草莓蛋糕" 🍓' : '冰箱关上了');
    }, new THREE.Vector3(6.35, 0, 3.9), 2.0);
    // 餐桌
    var dt = new THREE.Group(); dt.position.set(3.0, 0, 2.0); H.floor.add(dt);
    oak(dt, 2.2, 0.12, 1.25, 0, 0.79, 0);
    [[-0.88, -0.46], [0.88, -0.46], [-0.88, 0.46], [0.88, 0.46]].forEach(function (p) {
      wood(dt, 0.1, 0.73, 0.1, p[0], 0.37, p[1]);
    });
    [[-1.55, 0], [1.55, 0], [0, -1.05], [0, 1.05]].forEach(function (p) {
      cloth(dt, 0.54, 0.09, 0.54, p[0], 0.47, p[1]);
      cloth(dt, 0.54, 0.64, 0.09, p[0], 0.8, p[1] + (p[1] > 0 ? 0.24 : -0.24));
    });
    H.obstacle(3.0, 2.0, 2.2, 1.25, 'furniture');
    // 蛋糕
    var cake = new THREE.Group(); cake.position.set(2.7, 0.87, 2.0); H.floor.add(cake);
    var cakeBase = H.cyl(cake, 0.43, 0.43, 0.24, 0xf7ead8, 0, 0.12, 0, 20);
    H.cyl(cake, 0.45, 0.45, 0.05, 0xf2bfd1, 0, 0.26, 0, 20, { noShadow: true });
    H.sph(cake, 0.07, 0xd45b7b, 0, 0.32, 0, 10, { noShadow: true });
    H.candleFlames = new THREE.Group(); H.candleFlames.position.y = 0.32; cake.add(H.candleFlames);
    [-0.2, 0, 0.2].forEach(function (x) {
      H.cyl(cake, 0.025, 0.025, 0.22, 0xfff6e8, x, 0.43, 0, 8, { noShadow: true });
      H.cone(H.candleFlames, 0.045, 0.14, 0xffc44d, x, 0.61, 0, 8, { noShadow: true, mat: { emissive: 0xff9b2f, emissiveIntensity: 0.8 } });
    });
    H.candleFlames.visible = false;
    H.addInteractable(cakeBase, '点亮生日蜡烛', function () {
      H.state.candleOn = !H.state.candleOn;
      H.applyLighting();
      H.showToast(H.state.candleOn ? H.config.her + '，快许个愿 🕯️' : '愿望收好了');
      if (H.state.candleOn) H.setBubble('许愿吧，愿望一定会实现 ✨', 3.5);
    }, new THREE.Vector3(2.7, 0, 2.0), 2.0);
    // 果盘与吊灯
    marble(H.floor, 0.42, 0.05, 0.42, 0.7, 1.06, 4.55, { noShadow: true });
    H.sph(H.floor, 0.1, 0xd45f5f, 0.62, 1.2, 4.5, 10, { noShadow: true });
    H.sph(H.floor, 0.09, 0xe2a34c, 0.8, 1.18, 4.6, 10, { noShadow: true });
    H.cyl(H.floor, 0.02, 0.02, 0.62, BRASS, 3.0, 2.96, 2.0, 8, { noShadow: true });
    H.cone(H.floor, 0.4, 0.38, 0xe8dcc2, 3.0, 2.63, 2.0, 20, { noShadow: true, mat: { roughness: 0.94, emissive: 0xffbe70, emissiveIntensity: 0.12 } });
    curtains(4.4, 4.85, 0, 1.6);
  }

  function buildEntertainmentLounge() {
    // 一楼后侧改为休闲客厅：不再出现床，卧室只保留在二楼。
    areaRug(H.floor, 4.7, 3.55, -3.6, -2.45);

    // 可躺的软包贵妃椅，面向影音墙。
    var chaise = new THREE.Group(); chaise.position.set(-5.05, 0, -2.35); chaise.rotation.y = Math.PI; H.floor.add(chaise);
    cloth(chaise, 1.28, 0.34, 2.05, 0, 0.42, 0);
    cloth(chaise, 1.20, 0.18, 1.75, 0, 0.67, 0.13, { noShadow: true });
    var back = cloth(chaise, 1.28, 0.94, 0.24, 0, 0.93, -0.90);
    back.rotation.x = -0.13;
    [-1, 1].forEach(function (s) {
      cloth(chaise, 0.18, 0.50, 1.72, s * 0.58, 0.68, 0.04, { noShadow: true });
      wood(chaise, 0.10, 0.24, 0.10, s * 0.47, 0.12, 0.72, { noShadow: true });
    });
    var cushion = cloth(chaise, 0.96, 0.18, 0.54, 0, 0.88, -0.63, { noShadow: true });
    cushion.rotation.x = -0.10;
    H.obstacle(-5.05, -2.35, 1.42, 2.18, 'furniture');
    H.addInteractable(chaise.children[0], '躺进贵妃椅看一会儿电影', function () {
      H.sitDown({ x: -5.05, y: 0, z: -2.30, rotY: Math.PI, seatHeight: 0.78, exit: { x: -3.95, z: -1.45 } });
      H.showToast('靠背刚刚好，电影和零食也准备好了 🍿（按方向键起身）');
    }, new THREE.Vector3(-4.45, 0, -2.15), 2.25);

    // 影音墙：电视、音响、游戏机和手柄。
    wood(H.floor, 2.95, 0.54, 0.50, -3.55, 0.27, -4.55);
    wood(H.floor, 3.10, 0.08, 0.58, -3.55, 0.58, -4.55, { noShadow: true });
    H.loungeTvScreen = H.box(H.floor, 2.38, 1.28, 0.10, 0x171d22, -3.55, 1.47, -4.63, {
      mat: { roughness: 0.12, metalness: 0.38, emissive: 0x000000, emissiveIntensity: 0 }
    });
    H.box(H.floor, 2.58, 1.47, 0.07, 0x292825, -3.55, 1.47, -4.69, { noShadow: true });
    [-4.92, -2.18].forEach(function (x) {
      H.box(H.floor, 0.34, 0.75, 0.30, 0x34383d, x, 0.54, -4.48, { noShadow: true });
      [0.34, 0.58, 0.78].forEach(function (y) { H.sph(H.floor, 0.075, 0x151719, x, y, -4.31, 12, { noShadow: true }); });
    });
    var console = H.box(H.floor, 0.52, 0.13, 0.34, 0xe8e5df, -3.55, 0.69, -4.42, { noShadow: true });
    H.box(H.floor, 0.25, 0.05, 0.12, 0x31363c, -3.92, 0.69, -4.24, { noShadow: true });
    H.box(H.floor, 0.25, 0.05, 0.12, 0x31363c, -3.18, 0.69, -4.24, { noShadow: true });
    H.obstacle(-3.55, -4.58, 3.1, 0.68, 'furniture');
    H.addInteractable(H.loungeTvScreen, '打开休闲区电视 / 游戏机', function () {
      H.state.loungeTvOn = !H.state.loungeTvOn;
      H.loungeTvScreen.material.emissive.setHex(H.state.loungeTvOn ? 0x6f4f86 : 0x000000);
      H.loungeTvScreen.material.emissiveIntensity = H.state.loungeTvOn ? 0.82 : 0;
      H.showToast(H.state.loungeTvOn ? '电影、游戏和零食，今晚慢慢选 🎮' : '休闲区电视关了');
    }, new THREE.Vector3(-3.55, 0, -3.75), 2.35);
    H.addInteractable(console, '拿起双人游戏手柄', function () {
      H.showToast('已切换到双人模式：输的人负责准备夜宵 🎮');
      H.playNotes([392, 523, 659, 784], 0.11);
    }, new THREE.Vector3(-3.55, 0, -3.85), 2.0);

    // 黑胶角与暖光落地灯，让休闲区与主客厅功能不同但视觉连贯。
    var vinyl = new THREE.Group(); vinyl.position.set(-6.25, 0, -4.05); H.floor.add(vinyl);
    wood(vinyl, 0.90, 0.70, 0.58, 0, 0.35, 0);
    var disc = H.cyl(vinyl, 0.25, 0.25, 0.025, 0x17151a, 0, 0.74, 0, 24, { noShadow: true });
    H.cyl(vinyl, 0.055, 0.055, 0.029, 0xd98aa4, 0, 0.76, 0, 16, { noShadow: true });
    var arm = H.box(vinyl, 0.035, 0.035, 0.36, BRASS, 0.26, 0.79, 0.02, { noShadow: true });
    arm.rotation.y = -0.35;
    H.obstacle(-6.25, -4.05, 0.95, 0.65, 'furniture');
    H.addInteractable(disc, '播放一张黑胶', function () {
      H.playNotes([261.63, 329.63, 392, 523.25], 0.24);
      H.showToast('黑胶唱针落下，房间安静地响起来 ♪');
    }, new THREE.Vector3(-6.0, 0, -3.55), 1.9);

    H.cyl(H.floor, 0.06, 0.08, 1.25, BRASS, -2.15, 0.63, -4.05, 12);
    H.cone(H.floor, 0.36, 0.48, 0xe8dcc2, -2.15, 1.42, -4.05, 20, {
      noShadow: true, mat: { roughness: 0.94, emissive: 0xffbe70, emissiveIntensity: 0.14 }
    });
    var lampSwitch = H.box(H.floor, 0.14, 0.07, 0.14, 0xffd98a, -2.15, 0.86, -4.05, { noShadow: true });
    H.addInteractable(lampSwitch, '开关休闲区落地灯', function () {
      H.state.lampOn = !H.state.lampOn;
      H.applyLighting();
      H.showToast(H.state.lampOn ? '休闲区的暖灯亮了' : '休闲区的灯关了');
    }, new THREE.Vector3(-2.15, 0, -4.05), 1.9);
    curtains(-4.4, -4.85, Math.PI, 1.8);
  }

  function buildStudy() {
    var desk = new THREE.Group(); desk.position.set(3.0, 0, -3.6); H.floor.add(desk);
    oak(desk, 2.1, 0.12, 1.0, 0, 0.79, 0);
    [[-0.86, -0.38], [0.86, -0.38], [-0.86, 0.38], [0.86, 0.38]].forEach(function (p) {
      wood(desk, 0.1, 0.73, 0.1, p[0], 0.37, p[1]);
    });
    H.obstacle(3.0, -3.6, 2.1, 1.0, 'furniture');
    H.box(desk, 0.74, 0.05, 0.52, 0x303b42, 0, 0.89, -0.1, { noShadow: true });
    H.box(desk, 0.66, 0.4, 0.03, 0x607d8b, 0, 1.11, -0.33, { noShadow: true });
    wood(H.floor, 0.55, 0.09, 0.55, 3.0, 0.45, -2.35);
    wood(H.floor, 0.55, 0.58, 0.09, 3.0, 0.76, -2.10);
    wood(H.floor, 0.58, 2.2, 1.8, 6.4, 1.1, -2.6);
    H.obstacle(6.4, -2.6, 0.58, 1.8, 'furniture');
    for (var i = 0; i < 14; i++) {
      H.box(H.floor, 0.48, 0.3 + Math.random() * 0.14, 0.11,
        [0x6b849c, 0xa9615e, 0xc2a36a, 0x7f9a78][i % 4],
        6.4, 0.44 + Math.floor(i / 7) * 0.9, -3.2 + (i % 7) * 0.25, { noShadow: true });
    }
    var piano = new THREE.Group(); piano.position.set(5.2, 0, -4.15); H.floor.add(piano);
    var pianoBody = wood(piano, 1.6, 0.94, 0.68, 0, 0.47, 0);
    wood(piano, 1.45, 0.06, 0.34, 0, 0.76, 0.3, { noShadow: true });
    H.box(piano, 1.4, 0.035, 0.28, 0xf7f2e8, 0, 0.81, 0.3, { noShadow: true });
    for (var j = 0; j < 10; j++) {
      H.box(piano, 0.1, 0.02, 0.16, 0x33302d, -0.62 + j * 0.138, 0.85, 0.24, { noShadow: true });
    }
    H.obstacle(5.2, -4.15, 1.6, 0.68, 'furniture');
    H.addInteractable(pianoBody, '弹一小段旋律', function () {
      H.playNotes([523.25, 659.25, 783.99, 1046.5], 0.22);
      H.showToast('琴声飘满了整个屋子 🎹');
    }, new THREE.Vector3(5.2, 0, -4.15), 2.1);
    areaRug(H.floor, 3.5, 2.2, 3.5, -2.6);
    curtains(4.4, -4.85, Math.PI, 1.7);
  }

  // ---------- 户外 ----------
  function leaf(g, r, color, x, y, z) {
    var geo = new THREE.SphereGeometry(r, 14, 10);
    var uv = geo.attributes.uv;
    for (var i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * 2);
    uv.needsUpdate = true;
    return H.mesh(geo, H.surface('grass', { color: color, roughness: 1, normal: 0.35 }), x, y, z, g, true);
  }
  function tree(x, z, s, tint) {
    var g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s); H.outside.add(g);
    H.cyl(g, 0.19, 0.28, 2.1, H.surface('wood', { color: 0x6b5238, roughness: 0.95 }), 0, 1.05, 0);
    // 主枝从树干向四方斜出，撑起宽而扁的冠幅
    for (var b = 0; b < 6; b++) {
      var a = b / 6 * Math.PI * 2;
      var br = H.cyl(g, 0.045, 0.075, 1.35, 0x7d6449, Math.cos(a) * 0.24, 2.05, Math.sin(a) * 0.24, 6, { noShadow: true });
      br.rotation.z = Math.cos(a) * 0.62; br.rotation.x = -Math.sin(a) * 0.62;
    }
    var c = tint || 0x6f9c66;
    // 不规则多层扁椭球树冠（不再是单个圆球），颜色有明暗层次
    var blobs = [
      [0,     2.78,  0,     1.16, 0.72, c],
      [0.72,  2.56,  0.30,  0.94, 0.62, 0x638e5e],
      [-0.70, 2.62, -0.28,  0.90, 0.60, 0x7ba36c],
      [0.18,  3.16, -0.35,  0.88, 0.58, 0x8bb17c],
      [-0.35, 3.06,  0.42,  0.80, 0.55, 0x5d8859],
      [0.86,  3.02, -0.25,  0.68, 0.50, 0x86ac79],
      [-0.94, 2.96,  0.18,  0.66, 0.48, 0x6d9965],
      [0.05,  3.48,  0.05,  0.64, 0.46, 0x93b585]
    ];
    blobs.forEach(function (d, i) {
      var m = leaf(g, 1.0, d[5], d[0], d[1], d[2]);
      m.scale.set(d[3], d[4], d[3] * (0.86 + (i % 3) * 0.07));
      m.rotation.y = i * 0.7;
    });
    return g;
  }
  function hedge(x, z, w, d) {
    tex(H.outside, w, 0.82, d, 'grass', x, 0.42, z, 2.0, 0x58754e, 0.98, { normal: 0.4 });
    tex(H.outside, w + 0.08, 0.12, d + 0.08, 'grass', x, 0.87, z, 2.0, 0x6c8b5c, 0.98, { normal: 0.4, noShadow: true });
  }
  function flowerBed(x, z) {
    H.cyl(H.outside, 0.88, 0.88, 0.36, 0x9c8068, x, -0.12, z, 16);
    H.cyl(H.outside, 0.76, 0.76, 0.06, 0x6b5a48, x, 0.07, z, 16, { noShadow: true });
    for (var i = 0; i < 10; i++) {
      var a = i / 10 * Math.PI * 2;
      H.sph(H.outside, 0.12, [0xd986a3, 0xf0c473, 0xcb7373, 0xb79bd2][i % 4],
        x + Math.cos(a) * 0.52, 0.26, z + Math.sin(a) * 0.52, 8, { noShadow: true });
    }
  }

  function buildGarden() {
    lawn(H.outside, 200, 200, 0, -0.29, -20);
    paving(H.outside, 14.6, 0.2, 0.62, 0, -0.18, 5.4, { noShadow: true });

    // 临街面先铺出真实道路与人行道；车辆只在沥青车道内移动，不再横穿草坪。
    H.box(H.outside, 60, 0.16, 3.55, 0x343a3d, 0, -0.18, 11.05, {
      noShadow: true, mat: { roughness: 0.9, metalness: 0.02 }
    });
    paving(H.outside, 60, 0.14, 0.92, 0, -0.14, 8.82, { noShadow: true });
    H.box(H.outside, 60, 0.15, 0.16, 0xb9b4a9, 0, -0.09, 9.34, { noShadow: true });
    H.box(H.outside, 60, 0.15, 0.16, 0xb9b4a9, 0, -0.09, 12.84, { noShadow: true });
    for (var lane = -27; lane <= 27; lane += 3.1) {
      H.box(H.outside, 1.55, 0.012, 0.08, 0xe5dfc9, lane, -0.092, 11.05, { noShadow: true });
    }
    // 正门步道在靠近人行道处结束，形成清晰的“家门—人行道—车道”层级。
    for (var z = 5.8; z < 8.75; z += 0.85) {
      paving(H.outside, 1.75, 0.05, 0.73, 0, -0.22, z, { noShadow: true });
    }
    // 正门中轴只留一条清楚的步道；旧版末端两段横向绿篱叠成“双护栏”。
    hedge(-3.6, 7.05, 0.42, 3.35); hedge(3.6, 7.05, 0.42, 3.35);
    tree(-9, 7.5, 1.15); tree(9, 7, 1.05); tree(-11, 1, 0.95); tree(11, -1, 0.92);
    flowerBed(-5.5, 6.3); flowerBed(5.5, 6.3);

    [2.6, -2.6].forEach(function (x) {
      H.cyl(H.outside, 0.08, 0.11, 2.95, METAL, x, 1.48, 6.6);
      H.sph(H.outside, 0.25, 0xffe3a8, x, 3.05, 6.6, 12, { noShadow: true, mat: { emissive: 0xffc46a, emissiveIntensity: 0.35 } });
      H.cone(H.outside, 0.3, 0.22, METAL, x, 3.28, 6.6, 10, { noShadow: true });
    });
    H.bench(-5.2, 8.4, Math.PI / 2);

    // 后院露台、台阶、草坪
    paving(H.outside, 8.2, 0.16, 3.1, 0, -0.16, -6.5, { noShadow: true });
    for (var i = 0; i < 6; i++) {
      paving(H.outside, 8.2, 0.015, 0.025, 0, -0.08, -5.2 - i * 0.5, { noShadow: true });
    }
    [0, 1].forEach(function (k) {
      marble(H.outside, 3.5, 0.2, 0.44, 0, -0.18 + k * 0.18, -8.15 - k * 0.34, { noShadow: true });
    });
    lawn(H.outside, 15, 5.6, 0, -0.25, -10.7);
    hedge(-6.4, -9.5, 0.42, 5.0); hedge(6.4, -9.5, 0.42, 5.0);
    tree(-8.5, -11, 1.05, 0x6c9563); tree(8.2, -11.2, 1.1, 0x7fa874);

    // 垂柳
    var willow = new THREE.Group(); willow.position.set(-5.5, 0, -13.2); H.outside.add(willow);
    H.cyl(willow, 0.22, 0.3, 2.5, H.surface('wood', { color: 0x6b5238, roughness: 0.95 }), 0, 1.25, 0);
    leaf(willow, 1.15, 0x7ca46f, 0, 2.8, 0);
    for (var w = 0; w < 9; w++) {
      var ang = w / 9 * Math.PI * 2;
      var br = H.cyl(willow, 0.035, 0.045, 1.75, 0x2b5030, Math.cos(ang) * 0.9, 2.05, Math.sin(ang) * 0.9, 6, { noShadow: true });
      br.rotation.z = Math.cos(ang) * 0.2; br.rotation.x = Math.sin(ang) * 0.2;
      leaf(willow, 0.28, 0x8bb17d, Math.cos(ang) * 1.15, 1.4, Math.sin(ang) * 1.15);
    }

    // 河岸步道与石堤
    paving(H.outside, 30, 0.14, 2.7, 0, -0.18, -13.4, { noShadow: true });
    for (var p = 0; p < 16; p++) {
      paving(H.outside, 1.8, 0.012, 0.03, -14 + p * 1.9, -0.1, -13.4, { noShadow: true });
    }
    brick(H.outside, 40, 0.66, 0.72, 0, -0.08, -14.82, { noShadow: true });
    marble(H.outside, 40, 0.12, 0.82, 0, 0.3, -14.82, { noShadow: true });
    var sitBench = H.bench(3.2, -12.7, Math.PI);
    H.bench(-3.4, -12.7, Math.PI);
    for (var r = -7; r <= 7; r += 1.4) {
      H.cyl(H.outside, 0.045, 0.045, 0.78, METAL, r, 0.28, -14.42, 8, { noShadow: true });
    }
    H.box(H.outside, 19.6, 0.06, 0.06, METAL, 0, 0.66, -14.42, { noShadow: true });
    H.box(H.outside, 19.6, 0.05, 0.05, METAL, 0, 0.4, -14.42, { noShadow: true });

    // 木码头
    wood(H.outside, 3.05, 0.18, 8.2, 0, -0.05, -18.2, { noShadow: true });
    for (var d = 0; d < 9; d++) {
      wood(H.outside, 3.08, 0.012, 0.03, 0, 0.05, -14.4 - d * 0.92, { noShadow: true });
    }
    [0.8, 2.8, 4.8, 6.8].forEach(function (z) {
      [-1.25, 1.25].forEach(function (x) {
        H.cyl(H.outside, 0.12, 0.14, 1.2, 0x5b4333, x, -0.62, -z, 10);
      });
    });
    H.cyl(H.outside, 0.15, 0.17, 0.55, 0x5b4333, -1.6, 0.12, -16.2, 10);

    // 系泊小船：船身 + 船舷 + 座位 + 桨
    H.boat = new THREE.Group(); H.boat.position.set(3.8, -0.14, -18.6); H.outside.add(H.boat);
    wood(H.boat, 2.9, 0.38, 1.05, 0, 0.19, 0, { noShadow: true });
    wood(H.boat, 2.6, 0.14, 0.9, 0, 0.44, 0, { noShadow: true });
    H.box(H.boat, 0.55, 0.07, 0.78, 0xb99b73, -0.2, 0.53, 0, { noShadow: true });
    var bow = H.sph(H.boat, 0.46, 0xa5825e, 1.45, 0.22, 0, 12, { noShadow: true });
    bow.scale.set(1.5, 0.42, 1.0);
    H.cyl(H.boat, 0.035, 0.035, 2.2, 0xe8dcc4, 0.3, 0.62, 0.3, 6, { noShadow: true }).rotation.z = 0.25;
    // 芦苇
    for (var q = 0; q < 26; q++) {
      var rx = -14 + Math.random() * 28, rz = -14.9 - Math.random() * 1.8;
      if (Math.abs(rx) < 2) continue;
      H.cyl(H.outside, 0.018, 0.03, 0.7 + Math.random() * 0.55, 0x8fa873, rx, 0.16, rz, 5, { noShadow: true });
    }
    H.addInteractable(sitBench.children[0], '坐看泰晤士河', function () {
      // 坐在椅面上、面朝河；按方向键即起身
      H.sitDown({ x: 3.2, y: 0, z: -12.7, rotY: Math.PI, seatHeight: 0.58, exit: { x: 3.2, z: -11.75 } });
      H.showToast('河水缓缓流过，伦敦就在眼前 🌊（按方向键起身）');
      H.setBubble('陪你坐一会儿，什么都不用想 ❤️', 4);
    }, new THREE.Vector3(3.2, 0, -12.7), 2.2);
  }

  // 伦敦街头生活层：铸铁河岸灯、湿润石板、行人、黑色出租车与双层巴士。
  // 这些可移动物件不加入碰撞，保持玩家通行顺畅。
  function buildRiversideAtmosphere() {
    // 雨后石板的轻微深色反光，打破大面积均匀铺装。
    [-12.1, -7.4, -1.8, 4.9, 10.8].forEach(function (x, i) {
      var patch = H.box(H.outside, 2.1 + (i % 2) * 0.7, 0.008, 0.42, 0x667276,
        x, -0.092, -13.25 + (i % 3) * 0.18, {
          noShadow: true,
          mat: { roughness: 0.24, metalness: 0.18, transparent: true, opacity: 0.22 }
        });
      patch.material.depthWrite = false;
    });

    // Victoria Embankment 常见的黑色铸铁路灯语汇：细柱、装饰环、玻璃灯箱和冠饰。
    [-12.2, -6.2, 6.2, 12.2].forEach(function (x) {
      var lamp = new THREE.Group(); lamp.position.set(x, 0, -13.78); H.outside.add(lamp);
      H.cyl(lamp, 0.09, 0.13, 2.75, 0x20282b, 0, 1.37, 0, 12, { noShadow: true });
      H.cyl(lamp, 0.17, 0.20, 0.12, 0x20282b, 0, 0.08, 0, 12, { noShadow: true });
      [0.58, 1.55, 2.55].forEach(function (y) {
        H.cyl(lamp, 0.13, 0.13, 0.06, 0x30393c, 0, y, 0, 12, { noShadow: true });
      });
      var lantern = H.box(lamp, 0.34, 0.52, 0.34, 0xe4d7b4, 0, 2.95, 0, {
        noShadow: true, mat: { roughness: 0.2, metalness: 0.1, emissive: 0xffc96f, emissiveIntensity: 0.25 }
      });
      H.box(lamp, 0.42, 0.05, 0.42, 0x20282b, 0, 2.69, 0, { noShadow: true });
      H.box(lamp, 0.42, 0.05, 0.42, 0x20282b, 0, 3.23, 0, { noShadow: true });
      H.cone(lamp, 0.24, 0.34, 0x20282b, 0, 3.42, 0, 10, { noShadow: true });
      H.sph(lamp, 0.06, 0xc2a65d, 0, 3.62, 0, 10, { noShadow: true });
      lantern.castShadow = false;
    });

    // 河岸散步者：不同速度与步频，避免所有角色像复制出来的一样同步。
    var walkers = [
      [-10.5, 0.54, 0x33434b, 0x41454d],
      [-4.8, -0.42, 0x73554a, 0x303943],
      [1.1, 0.48, 0x485f4d, 0x403a38],
      [8.4, -0.58, 0x4f5268, 0x2e343a]
    ];
    H.riverWalkers = [];
    walkers.forEach(function (d, i) {
      var p = H.createPerson({
        skin: [0xe4b99d, 0xc58f70, 0xe8c4a7, 0xb87f61][i],
        brow: 0x3b2c25, hair: [0x2a2421, 0x72523a, 0x322821, 0x191817][i],
        top: d[2], pants: d[3], shoes: 0x2c2b2a,
        shoulder: i % 2 ? 0.34 : 0.38, waist: i % 2 ? 0.29 : 0.32,
        legR: 0.12, torsoD: 0.82, longHair: i === 1
      });
      p.scale.setScalar(0.92 + i * 0.018);
      p.position.set(d[0], 0, -13.05 + (i % 2) * 0.42);
      p.userData.speed = d[1]; p.userData.minX = -13.2; p.userData.maxX = 13.2;
      H.outside.add(p); H.riverWalkers.push(p);
    });

    function wheel(parent, x, y, z, radius) {
      var pivot = new THREE.Group(); pivot.position.set(x, y, z); parent.add(pivot);
      var tyre = H.cyl(pivot, radius, radius, 0.18, 0x191c1e, 0, 0, 0, 16, { noShadow: true });
      tyre.rotation.x = Math.PI / 2;
      H.cyl(pivot, radius * 0.46, radius * 0.46, 0.19, 0x8f9698, 0, 0, 0, 12, { noShadow: true }).rotation.x = Math.PI / 2;
      return pivot;
    }
    function blackCab(x, z, speed) {
      var g = new THREE.Group(); g.position.set(x, -0.08, z); H.outside.add(g);
      H.box(g, 3.0, 0.56, 1.38, 0x171b1d, 0, 0.55, 0, { mat: { roughness: 0.34, metalness: 0.42 } });
      H.box(g, 1.72, 0.72, 1.24, 0x171b1d, -0.05, 1.08, 0, { mat: { roughness: 0.34, metalness: 0.42 } });
      [-0.44, 0.44].forEach(function (zz) {
        H.box(g, 0.72, 0.46, 0.025, 0x526a75, 0.28, 1.10, zz > 0 ? 0.635 : -0.635,
          { noShadow: true, mat: { roughness: 0.12, metalness: 0.55 } });
      });
      H.box(g, 0.36, 0.13, 0.38, 0xf0d7a3, -0.15, 1.52, 0, { noShadow: true });
      var wheels = [wheel(g, -0.92, 0.34, -0.70, 0.31), wheel(g, 0.94, 0.34, -0.70, 0.31),
                    wheel(g, -0.92, 0.34, 0.70, 0.31), wheel(g, 0.94, 0.34, 0.70, 0.31)];
      g.userData.speed = speed; g.userData.wheels = wheels; H.londonTraffic.push(g);
    }
    function redBus(x, z, speed) {
      var g = new THREE.Group(); g.position.set(x, -0.08, z); H.outside.add(g);
      H.box(g, 4.4, 2.65, 1.55, 0xb3262f, 0, 1.48, 0, { mat: { roughness: 0.46, metalness: 0.18 } });
      H.box(g, 4.2, 0.12, 1.48, 0x861a22, 0, 2.84, 0, { noShadow: true });
      for (var floor = 0; floor < 2; floor++) for (var i = 0; i < 6; i++) {
        [-1, 1].forEach(function (side) {
          H.box(g, 0.5, 0.42, 0.025, 0x66818c, -1.55 + i * 0.63, 1.0 + floor * 1.08,
            side * 0.785, { noShadow: true, mat: { roughness: 0.15, metalness: 0.45 } });
        });
      }
      H.box(g, 0.8, 0.34, 0.03, 0xf0e5c7, 1.15, 1.68, 0.79, { noShadow: true });
      var wheels = [wheel(g, -1.45, 0.38, -0.80, 0.36), wheel(g, 1.45, 0.38, -0.80, 0.36),
                    wheel(g, -1.45, 0.38, 0.80, 0.36), wheel(g, 1.45, 0.38, 0.80, 0.36)];
      g.userData.speed = speed; g.userData.wheels = wheels; H.londonTraffic.push(g);
    }
    H.londonTraffic = [];
    blackCab(-15, 10.20, 1.35);
    blackCab(11, 11.78, -1.05);
    redBus(19, 11.28, -0.72);
  }
  H.bench = function (x, z, rotY) {
    var g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rotY || 0; H.outside.add(g);
    H.benchSeat = wood(g, 2.05, 0.12, 0.62, 0, 0.52, 0, { noShadow: true });
    wood(g, 2.05, 0.58, 0.11, 0, 0.86, -0.27, { noShadow: true });
    wood(g, 2.05, 0.34, 0.1, 0, 0.69, -0.27, { noShadow: true });
    [-0.86, 0.86].forEach(function (px) {
      H.box(g, 0.12, 0.5, 0.52, 0x3f4945, px, 0.25, 0);
      H.box(g, 0.12, 0.22, 0.08, 0x3f4945, px, 0.96, -0.27, { noShadow: true });
    });
    return g;
  };

  // 哥特尖拱窗：Shape 描出尖顶拱形，自带暖光，带细窗棂
  function pointedArch(g, x, y, z, w, h, color, opacity) {
    var s = new THREE.Shape();
    s.moveTo(-w / 2, -h / 2);
    s.lineTo(w / 2, -h / 2);
    s.lineTo(w / 2, h / 2 - w * 0.6);
    s.quadraticCurveTo(0, h / 2 + w * 0.32, -w / 2, h / 2 - w * 0.6);
    s.closePath();
    var m = H.mesh(new THREE.ShapeGeometry(s),
      new THREE.MeshBasicMaterial({
        color: color, side: THREE.DoubleSide,
        transparent: opacity !== undefined,
        opacity: opacity === undefined ? 1 : opacity
      }), x, y, z, g, false);
    H.box(g, 0.022, h * 0.82, 0.02, 0x2e2a22,
      x, y - h * 0.04, z + (z >= 0 ? 0.012 : -0.012), { noShadow: true });
    return m;
  }

  function buildRiver() {
    var wm = new THREE.MeshStandardMaterial({
      color: 0x536b68, roughness: 0.26, metalness: 0.42,
      normalMap: H.initWaterNormal(), normalScale: new THREE.Vector2(0.75, 0.75)
    });
    var water = H.mesh(new THREE.PlaneGeometry(220, 46), wm, 0, -0.2, -38, H.outside, false);
    water.rotation.x = -Math.PI / 2;
    H.water = water;
    H.waterBars = [];
    for (var i = 0; i < 26; i++) {
      var b = H.box(H.outside, 2.5 + Math.random() * 7, 0.008, 0.045, 0xd3e0dc,
        -50 + Math.random() * 100, -0.185, -16 - Math.random() * 42, { noShadow: true });
      b.material.transparent = true; b.material.opacity = 0.22; b.material.depthWrite = false;
      H.waterBars.push(b);
    }
    // 对岸：石质河墙、连续城市街廓与少量树阵。旧版一排孤立小砖盒很像模型展台。
    paving(H.outside, 220, 0.08, 9, 0, -0.13, -61, { noShadow: true });
    stone(H.outside, 220, 0.75, 0.8, 0, 0.22, -57.3, { noShadow: true });
    for (var t = 0; t < 16; t++) {
      var tx = -48 + t * 6.4;
      // 为议会大厦与伊丽莎白塔留出真实的连续河岸立面，不在其前方摆杂楼。
      if (tx < -18) continue;
      if (t % 4 === 1) {
        tree(tx + 1.5, -59.8, 0.72 + (t % 3) * 0.05, [0x536f50, 0x5f7958, 0x49684d][t % 3]);
        continue;
      }
      // 伦敦河岸常见的窄面宽四层街廓：灰泥/旧砖交替，平檐口、竖向窗列。
      var ht = new THREE.Group(); ht.position.set(tx + 2.5, 0, -63.0); H.outside.add(ht);
      var bw = 5.9, bh = 5.6 + (t % 3) * 0.35;
      if (t % 3 === 0) brick(ht, bw, bh, 3.5, 0, bh / 2, 0, { noShadow: true });
      else stone(ht, bw, bh, 3.5, 0, bh / 2, 0, { noShadow: true });
      marble(ht, bw + 0.18, 0.18, 3.65, 0, bh + 0.08, 0, { noShadow: true });
      marble(ht, bw + 0.12, 0.12, 3.6, 0, 1.55, 0, { noShadow: true });
      [-1.9, -0.65, 0.65, 1.9].forEach(function (wx) {
        [0.95, 2.35, 3.75, 5.05].forEach(function (wy) {
          if (wy > bh - 0.25) return;
          glow(ht, 0.54, 0.78, 0.04, 0xd6c9ac, wx, wy, 1.77, 0.22 + ((t + wy) % 2) * 0.12);
          H.box(ht, 0.035, 0.78, 0.05, 0x4e4b45, wx, wy, 1.80, { noShadow: true });
          H.box(ht, 0.54, 0.035, 0.05, 0x4e4b45, wx, wy, 1.80, { noShadow: true });
        });
      });
    }
    // ---------- 大本钟（伊丽莎白塔）：四面钟盘 + 哥特扶壁 + 尖顶 ----------
    var bb = new THREE.Group(); bb.position.set(-30, 0, -66); H.outside.add(bb);
    // 塔基、塔身、腰线、钟楼檐口
    stone(bb, 4.2, 1.1, 4.2, 0, 0.55, 0, { noShadow: true });
    stone(bb, 3.5, 14.2, 3.5, 0, 8.0, 0, { noShadow: true });
    marble(bb, 3.9, 0.22, 3.9, 0, 3.1, 0, { noShadow: true });
    marble(bb, 3.9, 0.24, 3.9, 0, 10.85, 0, { noShadow: true });
    marble(bb, 4.05, 0.62, 4.05, 0, 15.4, 0, { noShadow: true });
    // 四角扶壁：贯穿塔身的竖向石线脚
    [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(function (c) {
      H.box(bb, 0.3, 14.2, 0.3, 0xe3d6b4, c[0] * 1.62, 8.0, c[1] * 1.62, { noShadow: true });
      H.sph(bb, 0.09, 0xc9a55c, c[0] * 1.62, 15.2, c[1] * 1.62, 8, { noShadow: true });
    });
    // 四面钟盘：金框、表盘、12 刻度、时分针
    function bigBenDial(rotY) {
      var d = new THREE.Group();
      d.position.set(0, 12.3, 0); d.rotation.y = rotY; bb.add(d);
      H.mesh(new THREE.TorusGeometry(1.26, 0.11, 8, 40),
        H.mat(0xc9a55c, { roughness: 0.5, metalness: 0.45 }), 0, 0, 1.79, d, false);
      H.mesh(new THREE.CircleGeometry(1.17, 48),
        new THREE.MeshBasicMaterial({ color: 0xf7f2df }), 0, 0, 1.785, d, false);
      H.mesh(new THREE.TorusGeometry(1.13, 0.028, 6, 48),
        H.mat(0x3d372c, { roughness: 0.9 }), 0, 0, 1.795, d, false);
      for (var h = 0; h < 12; h++) {
        var ha = h / 12 * Math.PI * 2;
        H.box(d, 0.075, 0.2, 0.02, 0x3d372c,
          Math.sin(ha) * 0.96, Math.cos(ha) * 0.96, 1.805, { noShadow: true });
      }
      function hand(len, w, ang) {
        var pv = new THREE.Group(); pv.rotation.z = -ang; d.add(pv);
        H.box(pv, w, len, 0.025, 0x2c2820, 0, len / 2 - 0.05, 1.815, { noShadow: true });
      }
      hand(0.62, 0.075, Math.PI * 0.62);
      hand(0.95, 0.045, Math.PI * 1.72);
      H.sph(d, 0.075, 0x2c2820, 0, 0, 1.82, 10, { noShadow: true });
    }
    [0, Math.PI / 2, Math.PI, -Math.PI / 2].forEach(bigBenDial);
    // 钟楼上层哥特钟窗
    [0, Math.PI / 2, Math.PI, -Math.PI / 2].forEach(function (rotY) {
      var f = new THREE.Group(); f.rotation.y = rotY; bb.add(f);
      [-0.85, 0, 0.85].forEach(function (wx) {
        pointedArch(f, wx, 14.4, 1.79, 0.44, 0.95, 0x3a3327);
      });
    });
    // 尖顶、旗杆与四角小尖塔
    H.cyl(bb, 0, 1.95, 3.4, 0xa39f8c, 0, 17.35, 0, 8, { noShadow: true });
    H.cyl(bb, 0.04, 0.04, 1.5, 0x8d8b80, 0, 20.0, 0, 6, { noShadow: true });
    H.sph(bb, 0.13, 0xc9a55c, 0, 20.8, 0, 10, { noShadow: true });
    [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(function (c) {
      H.cyl(bb, 0.16, 0.24, 1.1, 0xd8c9a5, c[0] * 1.62, 16.2, c[1] * 1.62, 8, { noShadow: true });
      H.cone(bb, 0.19, 1.5, 0xa39f8c, c[0] * 1.62, 17.5, c[1] * 1.62, 8, { noShadow: true });
      H.sph(bb, 0.06, 0xc9a55c, c[0] * 1.62, 18.3, c[1] * 1.62, 8, { noShadow: true });
    });

    // ---------- 伦敦眼：双轮缘 + 32 舱 + 辐条索网 + A 字支架 ----------
    // 伦敦眼退到下游雾景中，不与议会大厦挤成同一排“景点展板”。
    var le = new THREE.Group(); le.position.set(34, 0, -82); le.scale.setScalar(0.82); H.outside.add(le);
    var rimMat = H.mat(0xe9f1f4, { roughness: 0.42, metalness: 0.28 });
    var rimMat2 = H.mat(0xc9dbe3, { roughness: 0.5, metalness: 0.2 });
    var wheel = new THREE.Group(); wheel.position.set(0, 8.6, 0); le.add(wheel);
    [-0.62, 0.62].forEach(function (zoff) {
      H.mesh(new THREE.TorusGeometry(6.5, 0.15, 8, 64), rimMat, 0, 0, zoff, wheel, false);
      H.mesh(new THREE.TorusGeometry(5.75, 0.07, 6, 64), rimMat2, 0, 0, zoff, wheel, false);
    });
    H.mesh(new THREE.TorusGeometry(6.5, 0.1, 8, 64), rimMat2, 0, 0, 0, wheel, false);
    // 主轴与两端轮毂
    H.cyl(wheel, 0.32, 0.32, 1.7, 0xdbe6ea, 0, 0, 0, 16, { noShadow: true }).rotation.x = Math.PI / 2;
    [-0.78, 0.78].forEach(function (hz) {
      H.sph(wheel, 0.42, 0xe9f1f4, 0, 0, hz, 16, { noShadow: true });
    });
    // 32 根辐条 + 交错斜拉索
    for (var s = 0; s < 32; s++) {
      var a = s / 32 * Math.PI * 2;
      var sp = H.cyl(wheel, 0.03, 0.03, 6.5, 0xd6e4ea,
        Math.cos(a) * 3.25, Math.sin(a) * 3.25, 0, 6, { noShadow: true });
      sp.rotation.z = a - Math.PI / 2;
    }
    for (var c = 0; c < 16; c++) {
      var ac = c / 16 * Math.PI * 2, an = ac + Math.PI / 16;
      var brace = H.cyl(wheel, 0.018, 0.018, 2.55, 0xb9ced8,
        (Math.cos(ac) + Math.cos(an)) * 3.05,
        (Math.sin(ac) + Math.sin(an)) * 3.05, 0, 5, { noShadow: true });
      brace.rotation.z = (ac + an) / 2 - Math.PI / 2;
    }
    // 32 个椭球观景舱：单独保存，运行时反向自转保持水平
    H.eyePods = [];
    for (var pod = 0; pod < 32; pod++) {
      var ap = pod / 32 * Math.PI * 2;
      var pv = new THREE.Group();
      pv.position.set(Math.cos(ap) * 6.5, Math.sin(ap) * 6.5, 0);
      wheel.add(pv);
      H.eyePods.push(pv);
      var shell = H.sph(pv, 0.36, 0xeaf4f7, 0, 0, 0, 14, {
        noShadow: true,
        mat: { roughness: 0.12, metalness: 0.35, transparent: true, opacity: 0.88,
               emissive: 0x274a5c, emissiveIntensity: 0.18 }
      });
      shell.scale.set(1.0, 0.78, 0.92);
      H.box(pv, 0.5, 0.1, 0.42, 0xdbe6ea, 0, -0.3, 0, { noShadow: true });
      H.cyl(pv, 0.028, 0.028, 0.3, 0xb9ced8, 0, 0.36, 0, 6, { noShadow: true });
      H.box(pv, 0.68, 0.05, 0.05, 0xdbe6ea, 0, 0.5, 0, { noShadow: true });
    }
    // A 字支架：四条斜腿 + 横梁 + 基座
    [[-1, 0.62], [1, 0.62], [-1, -0.62], [1, -0.62]].forEach(function (lg) {
      var leg = H.cyl(le, 0.15, 0.22, 9.7, 0xdbe6ea, lg[0] * 3.4, 4.85, lg[1], 10, { noShadow: true });
      leg.rotation.z = lg[0] * 0.42;
    });
    H.box(le, 7.2, 0.22, 0.24, 0xdbe6ea, 0, 3.1, 0.62, { noShadow: true });
    H.box(le, 7.2, 0.22, 0.24, 0xdbe6ea, 0, 3.1, -0.62, { noShadow: true });
    H.box(le, 11.5, 0.42, 2.2, 0xb9ced8, 0, 0.2, 0, { noShadow: true });
    H.eyeWheel = wheel;

    // ---------- 塔桥：双塔 + 四角尖塔 + 哥特窗 + 双层廊道 ----------
    // 塔桥实际位于更下游，只作为远处剪影出现。
    var tb = new THREE.Group(); tb.position.set(72, 0, -118); tb.scale.setScalar(0.56); H.outside.add(tb);
    [-6, 6].forEach(function (x) {
      stone(tb, 2.9, 11.4, 3.0, x, 5.7, 0, { noShadow: true });
      marble(tb, 3.2, 0.34, 3.2, x, 1.0, 0, { noShadow: true });
      marble(tb, 3.35, 0.42, 3.35, x, 11.55, 0, { noShadow: true });
      // 塔身三层哥特尖窗（正反两面）
      [3.4, 6.2, 9.0].forEach(function (wy) {
        [-0.68, 0.68].forEach(function (wx) {
          pointedArch(tb, x + wx, wy, 1.53, 0.44, 0.95, 0x4a4234);
          pointedArch(tb, x + wx, wy, -1.53, 0.44, 0.95, 0x4a4234);
        });
      });
      // 四角小尖塔与旗杆
      [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(function (c2) {
        H.cyl(tb, 0.24, 0.28, 1.5, 0xe0d3ba, x + c2[0] * 1.32, 12.4, c2[1] * 1.32, 8, { noShadow: true });
        H.cone(tb, 0.27, 2.0, 0x9aa0a0, x + c2[0] * 1.32, 14.1, c2[1] * 1.32, 8, { noShadow: true });
        H.sph(tb, 0.07, 0xc9a55c, x + c2[0] * 1.32, 15.2, c2[1] * 1.32, 8, { noShadow: true });
      });
      H.cyl(tb, 0.025, 0.025, 1.4, 0xb9b3a6, x, 15.7, 0, 6, { noShadow: true });
    });
    // 上层人行廊（前后两道）+ 玻璃窗格
    [0.55, -0.55].forEach(function (zz) {
      H.box(tb, 12.6, 0.5, 1.15, 0xa8a294, 0, 9.8, zz, { noShadow: true });
      H.box(tb, 12.6, 0.2, 1.15, 0x8d887c, 0, 10.12, zz, { noShadow: true });
      for (var q = -5.8; q <= 5.8; q += 1.1) {
        H.box(tb, 0.06, 0.62, 0.06, 0x6d7c86, q, 10.4, zz, { noShadow: true });
      }
    });
    // 下层桥面与护栏
    H.box(tb, 12.4, 0.42, 3.2, 0x9b9484, 0, 6.4, 0, { noShadow: true });
    H.box(tb, 12.4, 0.12, 3.3, 0x7f7a6d, 0, 6.63, 0, { noShadow: true });
    [-1.6, 1.6].forEach(function (zz) {
      for (var r = -6; r <= 6; r += 1.2) {
        H.cyl(tb, 0.035, 0.035, 0.75, 0x6d7c86, r, 6.95, zz, 6, { noShadow: true });
      }
      H.box(tb, 12.4, 0.06, 0.06, 0x6d7c86, 0, 7.3, zz, { noShadow: true });
    });
    // 天空由渐变穹顶负责，不再放置低模云球
  }

  // ---------- 街区的维多利亚式联排邻居 ----------
  function terraceHouse(cx, brickTint, white, doorColor) {
    var g = new THREE.Group(); g.position.set(cx, 0, 0); H.outside.add(g);
    var facade = white ? 'plaster' : 'brick';
    var faceColor = white ? 0xf1ece4 : brickTint;
    tex(g, 4.5, 6.4, 9.4, facade, 0, 3.2, 0, white ? 3 : 1.25, faceColor, 0.95);
    // 石腰带、勒脚与檐口
    tex(g, 4.6, 0.18, 9.5, 'plaster', 0, 3.32, 0, 1.6, 0xf0ebe1, 0.9, { noShadow: true });
    tex(g, 4.6, 0.22, 9.5, 'marble', 0, 0.14, 0, 1.5, 0xece7db, 0.8, { noShadow: true });
    tex(g, 4.6, 0.16, 9.5, 'plaster', 0, 6.42, 0, 1.6, 0xf0ebe1, 0.9, { noShadow: true });
    // 人字山墙：临街三角楣
    var tri = new THREE.Shape();
    tri.moveTo(-2.25, 6.4); tri.lineTo(2.25, 6.4); tri.lineTo(0, 7.65); tri.closePath();
    H.mesh(new THREE.ShapeGeometry(tri), H.surface(facade, { color: faceColor, roughness: 0.95 }), 0, 0, 4.73, g, false);
    tex(g, 4.7, 0.14, 0.3, 'plaster', 0, 6.42, 4.76, 1.6, 0xf0ebe1, 0.9, { noShadow: true });
    // 双坡屋顶
    var rr1 = roofTile(g, 2.6, 0.24, 9.7, -1.18, 7.18, 0, { noShadow: true });
    rr1.rotation.z = 0.44;
    var rr2 = roofTile(g, 2.6, 0.24, 9.7, 1.18, 7.18, 0, { noShadow: true });
    rr2.rotation.z = -0.44;
    // 烟囱
    brick(g, 0.6, 1.5, 0.6, 1.45, 7.9, -2.2, { noShadow: true });
    tex(g, 0.76, 0.14, 0.76, 'marble', 1.45, 8.68, -2.2, 1.5, 0xeee8dc, 0.8, { noShadow: true });
    // 临街窗：两层各两扇，配白色百叶
    [-1.08, 1.08].forEach(function (wx) {
      [1.95, 4.85].forEach(function (wy) {
        windowAt(g, wx, wy, 4.78, 0, 1.05, 1.45);
        [-1, 1].forEach(function (s) {
          var sh = new THREE.Group(); sh.position.set(wx + s * 0.78, wy, 4.92); g.add(sh);
          wood(sh, 0.38, 1.5, 0.05, 0, 0, 0, { noShadow: true });
          for (var i = 0; i < 7; i++) wood(sh, 0.32, 0.03, 0.025, 0, -0.57 + i * 0.19, 0.04, { noShadow: true });
        });
      });
    });
    // 门与门廊
    wood(g, 1.02, 2.3, 0.12, 0, 1.15, 4.8);
    H.box(g, 0.07, 0.07, 0.05, BRASS, 0.34, 1.2, 4.9, { noShadow: true });
    tex(g, 1.5, 0.12, 0.8, 'marble', 0, 0.06, 5.1, 1.5, 0xe9e3d7, 0.8, { noShadow: true });
    // 小前院与铁艺栏杆
    tex(g, 4.4, 0.05, 1.9, 'paving', 0, -0.2, 5.9, 1.8, 0xcfc8ba, 0.95, { noShadow: true });
    for (var p = -1.8; p <= 1.8; p += 0.3) {
      H.cyl(g, 0.022, 0.022, 0.72, 0x303635, p, 0.35, 6.75, 6, { noShadow: true });
    }
    H.box(g, 3.8, 0.04, 0.04, 0x303635, 0, 0.7, 6.75, { noShadow: true });
    H.obstacle(cx, 0, 4.5, 9.4);
  }

  function buildNeighbours() {
    [-1, 1].forEach(function (side) {
      terraceHouse(side * 9.25, 0xd9a184, true, 0x2f3a44);
      terraceHouse(side * 13.75, 0xe0b79b, false, 0x35424a);
      terraceHouse(side * 18.25, 0xd7c4ad, true, 0x3b3f3c);
    });
    // 临街人行道与马路
    tex(H.outside, 46, 0.08, 2.0, 'paving', 0, -0.24, 8.2, 1.8, 0xd3cabb, 0.95, { noShadow: true });
    tex(H.outside, 46, 0.06, 3.0, 'paving', 0, -0.27, 10.3, 2.0, 0x858a86, 0.95, { noShadow: true });
    // 路缘在主入口处断开，避免从门前看成横跨通道的第二道“护栏”。
    tex(H.outside, 20.5, 0.14, 0.16, 'marble', -12.75, -0.19, 8.85, 1.5, 0xe7e1d5, 0.85, { noShadow: true });
    tex(H.outside, 20.5, 0.14, 0.16, 'marble', 12.75, -0.19, 8.85, 1.5, 0xe7e1d5, 0.85, { noShadow: true });
    // 街道细节：马路虚线 + 英式红色邮筒（写实街景层次，均远离中央通道）
    for (var mx = -21; mx <= 21; mx += 3.4) {
      H.box(H.outside, 1.6, 0.012, 0.085, 0xc9c3b6, mx, -0.232, 10.3, { noShadow: true });
    }
    [-8.2, 8.2].forEach(function (px) {
      H.cyl(H.outside, 0.235, 0.255, 1.32, 0xa8322f, px, 0.66, 7.95, 18, { noShadow: true });
      H.cyl(H.outside, 0.26, 0.26, 0.10, 0x872825, px, 1.37, 7.95, 18, { noShadow: true });
      H.box(H.outside, 0.20, 0.055, 0.02, 0x282120, px, 1.06, 8.20, { noShadow: true });
      H.box(H.outside, 0.13, 0.04, 0.02, 0xd9c9a6, px, 0.86, 8.21, { noShadow: true });
      H.cyl(H.outside, 0.27, 0.27, 0.06, 0x3a3a38, px, 0.03, 7.95, 18, { noShadow: true });
    });
  }

  // ---------- 街上的英国明星（可对话、合影） ----------
  function buildStars() {
    var defs = [
      {
        name: '卷福', x: -10.8, z: 8.0, dir: 1, speed: 0.34,
        look: { skin: 0xefc7ab, brow: 0x2b211d, hair: 0x30251f, top: 0x39414c, pants: 0x2d323b,
                shoes: 0x3a3029, shoulder: 0.37, waist: 0.30, legR: 0.13, headScale: 0.73,
                hairStyle: 'curly',
                faceProfile: { sculpted: true, jaw: 0.70, cheek: 0.12, width: 0.94, length: 1.10,
                  depth: 1.01, noseDepth: 0.235, noseTip: 0.082, socketDepth: 0.050,
                  cheekDepth: 0.050, lipDepth: 0.025, chinDepth: 0.035 } },
        lines: ['`你好啊，我的华生今天休假。`', '`这栋房子的线索……咳，我是说，风景真不错。`', '`要来张合影吗？我保证这次不推理。`'],
        accessory: 'scarf'
      },
      {
        name: '抖森', x: -6.4, z: 9.45, dir: -1, speed: 0.28,
        look: { skin: 0xf0c8ab, brow: 0x6b5334, hair: 0x4e3728, top: 0x355472, pants: 0x2b3c52,
                shoes: 0x463a31, shoulder: 0.355, waist: 0.29, legR: 0.125, headScale: 0.73,
                hairStyle: 'swept',
                faceProfile: { sculpted: true, jaw: 0.73, cheek: 0.09, width: 0.95, length: 1.09,
                  depth: 1.0, noseDepth: 0.205, noseTip: 0.075, socketDepth: 0.047,
                  cheekDepth: 0.043, lipDepth: 0.028, chinDepth: 0.034 } },
        lines: ['`莎士比亚说，夏天永远不会太短。`', '`你的笑容比泰晤士河的夕阳还好看。`', '`拍照？我很乐意当你的背景板。`'],
        accessory: null
      },
      {
        name: '艾玛', x: 6.4, z: 9.45, dir: 1, speed: 0.31,
        look: { skin: 0xf3cdb2, brow: 0x5b3a2c, hair: 0x3f291f, bobHair: true, top: 0xc4a77a,
                pants: 0x3d414c, skirt: 0xc4a77a, shoes: 0x5a4538, shoulder: 0.29, waist: 0.26,
                legR: 0.112, headScale: 0.76, smileTeeth: true,
                hairStyle: 'bob',
                faceProfile: { sculpted: true, jaw: 0.73, cheek: 0.08, width: 0.96, length: 1.02,
                  depth: 0.97, noseDepth: 0.155, noseTip: 0.060, socketDepth: 0.032,
                  cheekDepth: 0.040, lipDepth: 0.032, chinDepth: 0.022 } },
        lines: ['`今天的伦敦有点冷，不过有你在就暖和啦。`', '`我最喜欢这条河边的步道了。`', '`来，我们拍一张留作纪念！`'],
        accessory: 'bag'
      },
      {
        name: '彭于晏', x: 10.8, z: 8.0, dir: -1, speed: 0.3,
        look: { skin: 0xe0ac86, brow: 0x241c17, hair: 0x191614, top: 0x3c424b, pants: 0x2b2f37,
                shoes: 0x3a322b, shoulder: 0.39, waist: 0.31, legR: 0.135, headScale: 0.73,
                hairStyle: 'short',
                faceProfile: { sculpted: true, jaw: 0.86, cheek: 0.10, width: 1.02, length: 1.03,
                  depth: 1.03, noseDepth: 0.18, noseTip: 0.068, socketDepth: 0.040,
                  cheekDepth: 0.047, lipDepth: 0.026, chinDepth: 0.042 } },
        lines: ['`嗨！刚沿着泰晤士河跑完步，这边的风真舒服。`',
                '`要不要一起拍张照？回头我请你喝杯咖啡当谢礼。`',
                '`保持好心情比什么都重要，来，笑一个！`'],
        accessory: null
      }
    ];
    H.stars = [];
    defs.forEach(function (d, i) {
      var p = H.createPerson(d.look);
      p.position.set(d.x, 0, d.z || 9.5);
      H.outside.add(p);
      // 配饰
      var head = p.userData.head;
      if (d.accessory === 'scarf') {
        H.cyl(p, 0.22, 0.23, 0.16, 0x9c4b45, 0, 1.82, 0, 14, { noShadow: true });
        H.box(p, 0.12, 0.42, 0.06, 0x9c4b45, 0.18, 1.58, 0.17, { noShadow: true });
      } else if (d.accessory === 'shades') {
        H.box(head, 0.28, 0.075, 0.03, 0x23282c, 0, 0.02, 0.37, { noShadow: true });
        H.box(head, 0.03, 0.025, 0.14, 0x23282c, -0.15, 0.02, 0.33, { noShadow: true });
        H.box(head, 0.03, 0.025, 0.14, 0x23282c, 0.15, 0.02, 0.33, { noShadow: true });
      } else if (d.accessory === 'bag') {
        H.box(p, 0.34, 0.38, 0.13, 0x8d6c50, 0.46, 1.06, 0.05, { noShadow: true });
        H.cyl(p, 0.015, 0.015, 0.5, 0x8d6c50, 0.46, 1.46, 0.05, 6, { noShadow: true });
      } else if (d.accessory === 'cap') {
        // 棒球帽：帽身 + 圆顶 + 帽檐 + 顶扣
        H.cyl(head, 0.30, 0.325, 0.2, 0x2b313a, 0, 0.27, -0.01, 18, { noShadow: true });
        H.sph(head, 0.30, 0x2b313a, 0, 0.34, -0.01, 16, { noShadow: true }).scale.y = 0.4;
        H.box(head, 0.5, 0.035, 0.3, 0x232830, 0, 0.22, 0.3, { noShadow: true });
        H.sph(head, 0.035, 0x9aa2ac, 0, 0.44, -0.01, 8, { noShadow: true });
      }
      var star = {
        root: p, name: d.name, lines: d.lines, dir: d.dir, speed: d.speed,
        minX: d.x - 1.25, maxX: d.x + 1.25, pause: 0, lineIndex: 0
      };
      var e = H.addInteractable(p.children[0], '和' + d.name + '聊天 / 合影 📸', function () {
        var line = star.lines[star.lineIndex % star.lines.length];
        star.lineIndex++;
        H.setBubble(line.replace(/`/g, ''), 4.2, p.position.clone().add(new THREE.Vector3(0, 2.75, 0)));
        H.takePhoto(d.name);
      }, p.position.clone(), 2.3);
      star.interact = e;
      H.stars.push(star);
    });
  }


  // ---------- 家里的回忆相框 / 卧室实体相册 ----------
  var memoryTextureCache = {};
  function memoryTexture(index) {
    if (memoryTextureCache[index]) return memoryTextureCache[index];
    var path = 'photos/memories/memory-' + String(index + 1).padStart(2, '0') + '.jpg';
    var image = new THREE.TextureLoader().load(path);
    image.encoding = THREE.sRGBEncoding;
    image.minFilter = THREE.LinearMipmapLinearFilter;
    image.magFilter = THREE.LinearFilter;
    memoryTextureCache[index] = image;
    return image;
  }
  function addMemoryFrame(parent, index, x, y, z, rotY, w, h, interactPos, radius) {
    var g = new THREE.Group();
    g.position.set(x, y, z); g.rotation.y = rotY || 0; parent.add(g);
    wood(g, w + 0.18, h + 0.18, 0.075, 0, 0, 0, { noShadow: true });
    marble(g, w + 0.06, h + 0.06, 0.08, 0, 0, 0.012, { noShadow: true });
    var photo = H.mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({
      map: memoryTexture(index), color: 0xffffff, toneMapped: false
    }), 0, 0, 0.058, g, false);
    H.mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.055, depthWrite: false, toneMapped: false
    }), 0, 0, 0.062, g, false);
    if (interactPos) H.addInteractable(photo, '打开这张照片所在的相册', function () {
      if (H.openAlbum) H.openAlbum(index);
    }, interactPos, radius || 2.0);
    return g;
  }
  function addBedroomAlbum(upper, Y) {
    var table = new THREE.Group(); table.position.set(-1.55, 0, -3.48); upper.add(table);
    wood(table, 0.92, 0.12, 0.72, 0, 0.56, 0, { noShadow: true });
    [-1, 1].forEach(function (s) {
      wood(table, 0.10, 0.54, 0.10, s * 0.34, 0.27, -0.23);
      wood(table, 0.10, 0.54, 0.10, s * 0.34, 0.27, 0.23);
    });
    var book = new THREE.Group(); book.position.set(0.02, 0.67, 0.01); book.rotation.y = -0.22; table.add(book);
    H.box(book, 0.70, 0.055, 0.50, 0xf6efe2, 0, 0, 0, { noShadow: true, mat: { roughness: 0.96 } });
    var cover = H.box(book, 0.74, 0.035, 0.54, 0xb9677f, 0, 0.048, 0, {
      noShadow: true, mat: { roughness: 0.78 }
    });
    var coverPhoto = H.mesh(new THREE.PlaneGeometry(0.34, 0.25), new THREE.MeshBasicMaterial({
      map: memoryTexture(8), color: 0xffffff, toneMapped: false
    }), 0, 0.068, -0.01, book, false);
    coverPhoto.rotation.x = -Math.PI / 2;
    H.box(book, 0.05, 0.025, 0.48, BRASS, -0.31, 0.071, 0, { noShadow: true });
    H.addInteractable(cover, '翻开卧室桌上的 18 页回忆相册 💕', function () {
      if (H.openAlbum) H.openAlbum(0);
    }, new THREE.Vector3(-1.55, Y + 0.68, -3.48), 2.25);
    H.obstacle(-1.55, -3.48, 0.95, 0.75, 'furniture');
    addMemoryFrame(upper, 12, -1.55, 0.88, -3.78, 0, 0.48, 0.38,
      new THREE.Vector3(-1.55, Y + 0.75, -3.25), 1.75);
  }
  function buildPhotoFrame() {
    // 客厅、后侧休闲区、书房各放一张，点击任意相框都会跳到相册对应页。
    addMemoryFrame(H.floor, 8, -6.79, 1.92, 3.0, Math.PI / 2, 0.76, 0.98,
      new THREE.Vector3(-6.15, 0, 3.0), 2.2);
    addMemoryFrame(H.floor, 4, -3.65, 2.02, -4.79, 0, 1.02, 0.62,
      new THREE.Vector3(-3.65, 0, -4.05), 2.25);
    addMemoryFrame(H.floor, 9, 3.65, 2.02, -4.79, 0, 0.70, 0.98,
      new THREE.Vector3(3.65, 0, -4.0), 2.2);
  }

  // ---------- 对岸伦敦地标与河面生活 ----------
  function glow(g, w, h, d, color, x, y, z, intensity) {
    // 白天的窗光只是含蓄的室内反射，原先 0.65 的自发光会显得像卡通贴片
    var v = (intensity === undefined ? 0.65 : intensity) * 0.55;
    return H.box(g, w, h, d, color, x, y, z, {
      noShadow: true, mat: { emissive: color, emissiveIntensity: v }
    });
  }
  function buildLondonLandmarks() {
    // ---------- 威斯敏斯特议会大厦：哥特尖窗 + 竖向扶壁 + 维多利亚塔 ----------
    var pa = new THREE.Group(); pa.position.set(-40, 0, -67); H.outside.add(pa);
    stone(pa, 18, 8.2, 7, 0, 4.1, 0, { noShadow: true });
    roofTile(pa, 18.6, 0.5, 7.5, 0, 8.45, 0, { noShadow: true });
    marble(pa, 18.6, 0.3, 7.4, 0, 2.2, 0, { noShadow: true });
    marble(pa, 18.6, 0.3, 7.4, 0, 6.6, 0, { noShadow: true });
    // 竖向扶壁与檐口小尖塔
    for (var b = 0; b <= 12; b++) {
      var bx = -9 + b * 1.5;
      H.box(pa, 0.26, 8.0, 0.4, 0xdccdb0, bx, 4.2, 3.6, { noShadow: true });
      H.cone(pa, 0.16, 1.1, 0xa39f8c, bx, 9.1, 3.6, 6, { noShadow: true });
      H.sph(pa, 0.055, 0xc9a55c, bx, 9.7, 3.6, 8, { noShadow: true });
    }
    // 两层暖光尖拱窗
    for (var i = 0; i < 13; i++) {
      var wx = -8.1 + i * 1.35;
      [3.35, 5.75].forEach(function (wy) {
        pointedArch(pa, wx, wy, 3.53, 0.62, 1.25, 0xffd89a, 0.92);
      });
    }
    // 两端塔楼（左为更高的维多利亚塔）
    [-9.4, 9.4].forEach(function (x, idx) {
      var th = idx === 0 ? 15.0 : 12.0;
      stone(pa, 2.8, th, 2.8, x, th / 2, 0, { noShadow: true });
      marble(pa, 3.1, 0.4, 3.1, x, th, 0, { noShadow: true });
      H.cone(pa, 1.85, 4.2, 0x9aa0a0, x, th + 2.3, 0, 8, { noShadow: true });
      H.sph(pa, 0.11, 0xc9a55c, x, th + 4.5, 0, 10, { noShadow: true });
      [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(function (c2) {
        H.cone(pa, 0.2, 1.6, 0xa39f8c, x + c2[0] * 1.35, th + 0.9, c2[1] * 1.35, 6, { noShadow: true });
      });
      [3.6, 6.4, 9.2].forEach(function (wy) {
        pointedArch(pa, x, wy, 1.43, 0.6, 1.2, 0xffd89a, 0.9);
      });
    });

    // ---------- 圣保罗大教堂：双层柱廊 + 鼓座列柱 + 穹顶 + 西立面双塔 ----------
    // 圣保罗位于城内，压入更远的城市天际线，避免与威斯敏斯特并列。
    var sp = new THREE.Group(); sp.position.set(-66, 0, -106); sp.scale.setScalar(0.62); H.outside.add(sp);
    stone(sp, 9.2, 7, 7, 0, 3.5, 0, { noShadow: true });
    // 下层柱廊 + 柱头
    for (var c1 = 0; c1 < 9; c1++) {
      var cx1 = -3.9 + c1 * 0.98;
      H.cyl(sp, 0.24, 0.28, 5.2, 0xe8e2d5, cx1, 2.6, 3.65, 14, { noShadow: true });
      H.box(sp, 0.62, 0.18, 0.62, 0xf0eadc, cx1, 5.3, 3.65, { noShadow: true });
    }
    marble(sp, 10.0, 0.55, 7.8, 0, 5.55, 0, { noShadow: true });
    // 上层柱廊 + 檐部
    for (var c2 = 0; c2 < 9; c2++) {
      H.cyl(sp, 0.2, 0.23, 1.7, 0xe8e2d5, -3.9 + c2 * 0.98, 6.65, 3.5, 14, { noShadow: true });
    }
    marble(sp, 10.0, 0.4, 7.8, 0, 7.7, 0, { noShadow: true });
    // 山花三角楣
    var ped = new THREE.Shape();
    ped.moveTo(-4.6, 7.9); ped.lineTo(4.6, 7.9); ped.lineTo(0, 9.7); ped.closePath();
    H.mesh(new THREE.ShapeGeometry(ped), H.mat(0xece5d5, { roughness: 0.9 }), 0, 0, 3.62, sp, false);
    // 鼓座与环列柱
    H.cyl(sp, 3.2, 3.45, 4.2, 0xe4ded0, 0, 9.9, 0, 32, { noShadow: true });
    for (var rb = 0; rb < 16; rb++) {
      var ra = rb / 16 * Math.PI * 2;
      H.cyl(sp, 0.06, 0.06, 4.0, 0xd6cfbd,
        Math.cos(ra) * 3.3, 9.9, Math.sin(ra) * 3.3, 6, { noShadow: true });
    }
    // 穹顶 + 灯笼塔 + 金球十字
    var dome = H.sph(sp, 3.45, 0xb9a98f, 0, 12.9, 0, 32, { noShadow: true });
    dome.scale.y = 0.86;
    H.cyl(sp, 0.5, 0.5, 1.6, 0xd9cbb0, 0, 15.6, 0, 16, { noShadow: true });
    H.cyl(sp, 0.9, 0.9, 0.3, 0xe8e0cf, 0, 16.5, 0, 16, { noShadow: true });
    H.sph(sp, 0.4, 0xd9b45c, 0, 17.0, 0, 12, { noShadow: true });
    H.box(sp, 0.1, 0.9, 0.1, 0xd9b45c, 0, 17.6, 0, { noShadow: true });
    H.box(sp, 0.6, 0.1, 0.1, 0xd9b45c, 0, 17.85, 0, { noShadow: true });
    // 西立面双塔
    [-4.4, 4.4].forEach(function (tx2) {
      stone(sp, 2.2, 8.0, 2.2, tx2, 4.0, 3.4, { noShadow: true });
      H.cyl(sp, 1.1, 1.2, 1.6, 0xe8e2d5, tx2, 8.6, 3.4, 16, { noShadow: true });
      H.cone(sp, 1.15, 2.6, 0x9aa0a0, tx2, 10.6, 3.4, 16, { noShadow: true });
      H.sph(sp, 0.1, 0xd9b45c, tx2, 12.0, 3.4, 8, { noShadow: true });
      pointedArch(sp, tx2, 5.2, 4.53, 0.7, 1.5, 0xffd89a, 0.9);
    });

    // ---------- 碎片大厦：玻璃鳍片层层收分 + 尖顶 ----------
    var sh = new THREE.Group(); sh.position.set(92, 0, -132); sh.scale.setScalar(0.66); H.outside.add(sh);
    var glassMat = { roughness: 0.2, metalness: 0.55, transparent: true, opacity: 0.92,
                     emissive: 0x1a3448, emissiveIntensity: 0.18 };
    for (var k = 0; k < 10; k++) {
      var wk = 5.8 - k * 0.52;
      var seg = H.box(sh, wk, 3.9, wk, 0x5b6d79, 0, 1.95 + k * 3.85, 0,
        { noShadow: true, mat: glassMat });
      seg.rotation.y = k * 0.055;
      // 每层斜插的玻璃鳍片
      for (var fin = 0; fin < 4; fin++) {
        var fa = fin / 4 * Math.PI * 2 + k * 0.055;
        var fp = H.box(sh, 0.12, 3.7, wk * 0.62, 0x8fb9cc,
          Math.cos(fa) * wk * 0.5, 1.95 + k * 3.85, Math.sin(fa) * wk * 0.5, {
            noShadow: true,
            mat: { roughness: 0.15, metalness: 0.6, transparent: true, opacity: 0.55 }
          });
        fp.rotation.y = fa;
      }
      glow(sh, wk * 0.72, 0.08, 0.06, 0x9fd8e8, 0, 3.35 + k * 3.85, wk * 0.5 + 0.02, 0.7);
    }
    var topY = 1.95 + 9 * 3.85 + 1.95;
    H.cyl(sh, 0.8, 0.06, 6.0, 0x8fb9cc, 0, topY + 3.0, 0, 8, {
      noShadow: true, mat: { roughness: 0.2, metalness: 0.6, transparent: true, opacity: 0.7 }
    });
    H.cyl(sh, 0.02, 0.02, 2.2, 0xb9d6e4, 0, topY + 7.1, 0, 6, { noShadow: true });

    // 塔桥主悬索：从塔顶向跨中下垂的链曲线（前后各两道）+ 垂直吊杆
    var tb = H.outside.children.filter(function (o) { return o.isGroup && o.position.x === 72 && o.position.z === -118; })[0];
    function cableY(u) { return 11.4 - 4.6 * Math.sin(u * Math.PI / 2) * (1 - u * 0.25); }
    if (tb) {
      [-0.55, 0.55].forEach(function (zz) {
        [-1, 1].forEach(function (side) {
          var prev = null;
          for (var seg = 0; seg <= 14; seg++) {
            var u = seg / 14;
            var px = side * (6.0 - u * 5.6);
            var py = cableY(u);
            var node = new THREE.Vector3(px, py, zz);
            if (prev) {
              var dv = node.clone().sub(prev);
              var chain = H.cyl(tb, 0.045, 0.045, dv.length(), 0x8d887c,
                (px + prev.x) / 2, (py + prev.y) / 2, zz, 6, { noShadow: true });
              chain.rotation.z = Math.atan2(dv.y, dv.x) - Math.PI / 2;
            }
            prev = node;
          }
        });
      });
      // 垂直吊杆把桥面挂到悬索上
      for (var q = -5.4; q <= 5.4; q += 0.9) {
        var u2 = Math.min(1, (6.0 - Math.abs(q)) / 5.6);
        var cy = cableY(u2);
        [-0.55, 0.55].forEach(function (zz2) {
          H.cyl(tb, 0.022, 0.022, Math.max(0.6, cy - 6.7), 0xa9a298,
            q, (cy + 6.7) / 2, zz2, 5, { noShadow: true });
        });
      }
      [-1.38, 1.38].forEach(function (fz) {
        glow(tb, 0.5, 0.7, 0.05, 0xffdca0, -6, 12.9, fz, 0.75);
        glow(tb, 0.5, 0.7, 0.05, 0xffdca0, 6, 12.9, fz, 0.75);
      });
    }

    // 对岸路灯与暖光窗，让河岸有生活气息
    for (var l = -52; l <= 52; l += 8) {
      H.cyl(H.outside, 0.04, 0.05, 2.8, 0x3e4648, l, 1.4, -59.2, 6, { noShadow: true });
      glow(H.outside, 0.3, 0.34, 0.3, 0xffd9a0, l, 2.9, -59.2, 0.9);
    }
    for (var b = -50; b <= 50; b += 6.4) {
      if (b > -18 && b < -8) continue;
      glow(H.outside, 0.5, 0.68, 0.05, 0xffd9a0, b, 1.5, -59.85, 0.45);
      glow(H.outside, 0.5, 0.68, 0.05, 0xffd9a0, b, 3.5, -59.85, 0.35);
    }

    // 对岸散步的行人剪影
    for (var w = 0; w < 16; w++) {
      var px = -46 + w * 6.1 + Math.sin(w * 2.3) * 1.4;
      var pg = new THREE.Group(); pg.position.set(px, 0, -58.4 + (w % 3) * 0.5); H.outside.add(pg);
      var coat = [0x35404a, 0x5a4a42, 0x6d5b4d, 0x3b4a52][w % 4];
      H.cyl(pg, 0.11, 0.15, 0.72, coat, 0, 0.88, 0, 8, { noShadow: true });
      H.sph(pg, 0.12, 0xe0b89a, 0, 1.38, 0, 8, { noShadow: true });
      H.cyl(pg, 0.045, 0.045, 0.62, 0x2f353a, -0.07, 0.31, 0, 6, { noShadow: true });
      H.cyl(pg, 0.045, 0.045, 0.62, 0x2f353a, 0.07, 0.31, 0, 6, { noShadow: true });
    }

    // 河上的泰晤士观光游船：船体 + 白色客舱 + 成排舷窗 + 烟囱 + 尾流
    H.riverCraft = [];
    [[-26, -25, 1.55, 0x2d4a5c, 0.32], [24, -32, 1.25, 0x6d4a45, -0.26],
     [-4, -38, 1.4, 0x3c5a55, 0.22], [14, -22, 1.1, 0x2f4a55, -0.18],
     [-38, -30, 1.0, 0x54483c, 0.15]].forEach(function (d) {
      var boat = new THREE.Group();
      boat.position.set(d[0], -0.18, d[1]);
      boat.scale.setScalar(d[2]);
      H.outside.add(boat);
      H.box(boat, 5.2, 0.55, 1.4, d[3], 0, 0.2, 0, { noShadow: true });
      H.box(boat, 5.4, 0.12, 1.5, 0xe9e3d5, 0, 0.5, 0, { noShadow: true });
      H.box(boat, 4.0, 0.62, 1.15, 0xece8dc, -0.2, 0.85, 0, { noShadow: true });
      H.box(boat, 4.1, 0.08, 1.2, 0xd8d2c4, -0.2, 1.18, 0, { noShadow: true });
      for (var wi = 0; wi < 8; wi++) {
        glow(boat, 0.3, 0.28, 0.03, 0xffd9a0, -2.0 + wi * 0.5, 0.89, 0.59, 0.65);
        glow(boat, 0.3, 0.28, 0.03, 0xffd9a0, -2.0 + wi * 0.5, 0.89, -0.59, 0.65);
      }
      H.box(boat, 1.0, 0.5, 1.0, 0xece8dc, 1.7, 1.05, 0, { noShadow: true });
      H.cyl(boat, 0.16, 0.18, 0.7, 0x3b4348, -0.9, 1.5, 0, 10, { noShadow: true });
      H.cyl(boat, 0.03, 0.03, 1.0, 0x8d8578, 1.7, 1.75, 0, 6, { noShadow: true });
      // 淡淡的水面尾流
      for (var wk = 0; wk < 3; wk++) {
        var wake = H.box(boat, 1.2 + wk * 0.6, 0.008, 0.07, 0xdce8e8,
          -2.8 - wk * 0.8, -0.01, (wk % 2 ? 0.36 : -0.36), { noShadow: true });
        wake.material.transparent = true;
        wake.material.opacity = 0.32 - wk * 0.07;
        wake.material.depthWrite = false;
      }
      boat.userData.speed = d[4];
      H.riverCraft.push(boat);
    });

    // 天鹅
    [[-9, -19], [11, -22.5], [-17, -27]].forEach(function (p) {
      var sw = new THREE.Group(); sw.position.set(p[0], -0.16, p[1]); H.outside.add(sw);
      var body = H.sph(sw, 0.34, 0xf5f4ef, 0, 0.12, 0, 12, { noShadow: true });
      body.scale.set(1.3, 0.62, 0.8);
      H.cyl(sw, 0.06, 0.08, 0.42, 0xf5f4ef, 0.3, 0.4, 0, 8, { noShadow: true }).rotation.z = -0.35;
      H.sph(sw, 0.1, 0xf5f4ef, 0.42, 0.58, 0, 10, { noShadow: true });
      H.cone(sw, 0.05, 0.18, 0xe08c3a, 0.52, 0.56, 0, 6, { noShadow: true }).rotation.z = -Math.PI / 2;
    });
  }

  // ---------- 可进入的二层（模拟人生式剖面楼层） ----------
  function buildUpperFloor() {
    var Y = 3.55;
    var upper = new THREE.Group();
    upper.position.y = Y;
    upper.visible = false;
    upper.name = '可探索二楼';
    H.upperFloor = upper;
    H.scene.add(upper);
    H.buildingLevelContext = 1;

    // 主楼、前阳台和后露台都是真实可行走表面。
    parquet(upper, 13.7, 0.18, 9.7, 0, -0.09, 0, { noShadow: true });
    marble(upper, 4.2, 0.16, 1.8, 0, -0.08, 5.55, { noShadow: true });
    paving(upper, 7.8, 0.16, 2.35, 0, -0.08, -5.95, { noShadow: true });

    // 1.25m 剖面墙：能划分房间，同时不会遮住第三人称镜头。
    var WALL = 0xf3ecdf;
    function cutWall(w, d, x, z) {
      H.box(upper, w, 1.25, d, WALL, x, 0.63, z, { noShadow: true, mat: { roughness: 0.95 } });
      if (w > d) wood(upper, w, 0.08, d + 0.03, x, 1.28, z, { noShadow: true });
      else wood(upper, w + 0.03, 0.08, d, x, 1.28, z, { noShadow: true });
      H.obstacle(x, z, w, d, 'solid');
    }
    // 前后墙为阳台/露台留出法式门洞。
    cutWall(2.95, 0.18, -5.375, -4.82); cutWall(2.95, 0.18, 5.375, -4.82);
    cutWall(4.75, 0.18, -4.475, 4.82); cutWall(4.75, 0.18, 4.475, 4.82);
    cutWall(0.18, 9.7, -6.82, 0); cutWall(0.18, 9.7, 6.82, 0);
    cutWall(0.16, 3.3, 0, -3.05); cutWall(0.16, 2.5, 0, 3.55);
    cutWall(3.0, 0.16, -5.25, 0); cutWall(2.7, 0.16, -1.35, 0);
    cutWall(2.8, 0.16, 1.45, 0); cutWall(2.7, 0.16, 5.35, 0);

    // 四个室内区：卧室、衣帽间、书房、楼梯厅。
    areaRug(upper, 5.5, 3.8, -3.55, -2.35);
    areaRug(upper, 5.5, 3.8, 3.55, -2.35);
    areaRug(upper, 5.5, 3.8, -3.55, 2.35);
    areaRug(upper, 5.5, 3.8, 3.55, 2.35);

    // 卧室：软包双人床。
    var bed = new THREE.Group(); bed.position.set(-4.05, 0, -2.75); upper.add(bed);
    wood(bed, 3.4, 0.34, 2.15, 0, 0.22, 0);
    cloth(bed, 3.18, 0.24, 1.95, 0, 0.46, 0, { noShadow: true });
    cloth(bed, 3.18, 0.08, 1.1, 0, 0.61, 0.35, { noShadow: true });
    [-0.82, 0.82].forEach(function (x) {
      var pillow = H.sph(bed, 0.42, 0xf4eee5, x, 0.72, -0.48, 16, { noShadow: true });
      pillow.scale.set(1.25, 0.34, 0.74);
    });
    wood(bed, 3.5, 1.2, 0.16, 0, 0.8, -1.05);
    H.obstacle(-4.05, -2.75, 3.6, 2.3, 'furniture');
    addBedroomAlbum(upper, Y);

    // 衣帽间：整面英式木衣柜和中央换装凳。
    [-5.9, -5.0, -4.1, -3.2, -2.3, -1.4].forEach(function (x, i) {
      wood(upper, 0.78, 2.35, 0.62, x, 1.18, 3.95);
      H.box(upper, 0.05, 1.8, 0.03, BRASS, x + 0.25, 1.18, 3.62, { noShadow: true });
      H.box(upper, 0.52, 0.06, 0.04, [0xd8a6af, 0x86a5bc, 0xb7a57d, 0x7d8d75][i % 4], x, 0.7 + (i % 2) * 0.45, 3.60, { noShadow: true });
    });
    cloth(upper, 1.45, 0.42, 0.75, -3.6, 0.24, 2.15, { noShadow: true });
    H.obstacle(-3.65, 3.9, 5.4, 0.75, 'furniture');

    // 书房：靠窗书桌、书架和成排彩色书脊。
    wood(upper, 2.8, 0.12, 0.9, 3.4, 0.82, -3.72);
    [-0.95, 0.95].forEach(function (x) { wood(upper, 0.13, 0.78, 0.7, 3.4 + x, 0.4, -3.72); });
    wood(upper, 0.52, 2.35, 2.7, 6.35, 1.18, -2.45);
    [0.48, 1.05, 1.62].forEach(function (y) { wood(upper, 0.55, 0.07, 2.55, 6.32, y, -2.45, { noShadow: true }); });
    for (var bi = 0; bi < 18; bi++) {
      H.box(upper, 0.34, 0.30 + (bi % 3) * 0.06, 0.10, [0x748b9c, 0xa56f68, 0xb9a06d, 0x788d75][bi % 4], 6.02, 0.65 + Math.floor(bi / 6) * 0.57, -3.45 + (bi % 6) * 0.38, { noShadow: true });
    }
    H.obstacle(3.4, -3.72, 3.0, 1.0, 'furniture');
    addMemoryFrame(upper, 3, 4.35, 1.06, -3.54, 0, 0.54, 0.38,
      new THREE.Vector3(4.35, Y + 0.75, -3.05), 1.9);

    // 楼梯厅：可见木梯向下延伸。
    var stair = new THREE.Group(); stair.position.set(4.8, 0, 1.55); upper.add(stair);
    for (var st = 0; st < 7; st++) wood(stair, 1.65, 0.16 + st * 0.10, 0.46, 0, 0.08 + st * 0.05, st * 0.42, { noShadow: true });
    var downPost = wood(upper, 0.24, 1.05, 0.24, 5.7, 0.52, 1.0);
    H.addInteractable(downPost, '沿楼梯回一楼', function () { if (H.switchFloor) H.switchFloor(0); }, new THREE.Vector3(5.7, Y + 0.5, 1.0), 2.2);

    // 前阳台仅保留一圈栏杆；后露台布置藤椅、圆桌和单圈栏杆。
    for (var br = -1.9; br <= 1.9; br += 0.38) H.cyl(upper, 0.025, 0.025, 0.86, METAL, br, 0.43, 6.38, 8, { noShadow: true });
    H.box(upper, 4.05, 0.055, 0.055, METAL, 0, 0.88, 6.38, { noShadow: true });
    [-2.02, 2.02].forEach(function (x) { H.box(upper, 0.055, 0.9, 1.65, METAL, x, 0.45, 5.56, { noShadow: true }); });
    H.cyl(upper, 0.62, 0.62, 0.10, 0xd9c2a1, 0, 0.68, -5.95, 20, { noShadow: true });
    H.cyl(upper, 0.08, 0.12, 0.64, METAL, 0, 0.34, -5.95, 10, { noShadow: true });
    [-1.35, 1.35].forEach(function (x) { cloth(upper, 0.82, 0.42, 0.82, x, 0.25, -5.95, { noShadow: true }); });
    for (var tr = -3.7; tr <= 3.7; tr += 0.46) H.cyl(upper, 0.023, 0.023, 0.82, METAL, tr, 0.41, -7.05, 8, { noShadow: true });
    H.box(upper, 7.65, 0.055, 0.055, METAL, 0, 0.84, -7.05, { noShadow: true });

    // 每个二层空间一个独立生日彩蛋。
    function egg(kind, x, z, color, label, title, message, notes) {
      var g = new THREE.Group(); g.position.set(x, 0.72, z); upper.add(g);
      var gem = H.mesh(new THREE.OctahedronGeometry(0.22, 0), H.mat(color, { emissive: color, emissiveIntensity: 0.42, roughness: 0.34 }), 0, 0, 0, g, false);
      H.cyl(g, 0.16, 0.22, 0.12, 0xb99a5e, 0, -0.24, 0, 12, { noShadow: true });
      H.addInteractable(gem, label, function () {
        if (H.openEgg) H.openEgg(kind, title, message);
        else H.showToast(message);
        if (notes && H.playNotes) H.playNotes(notes, 0.16);
      }, new THREE.Vector3(x, Y + 0.72, z), 2.0);
    }
    egg('morning', -2.2, -3.95, 0xf28eab, '打开卧室的生日晨光盒', '生日晨光盒', '醒来的每一天，都要比昨天更幸福。窗边还藏着属于我们的合影。', [523, 659, 784]);
    egg('dress', -2.0, 2.05, 0xc79bec, '试穿生日礼服', '只属于今天的生日礼服', '衣帽间已经搭配好今晚的礼服与配色，等你穿上它去看泰晤士河的烟花。', [659, 784, 988]);
    egg('book', 2.2, -3.92, 0x7fb6e0, '翻开书房的秘密一页', '写给我们的下一章', '这不是一句提示，而是一封可以翻开的信：未来的每一章，也会一直有彼此。', [392, 523, 659]);
    egg('star', 0, 5.68, 0xffd36e, '用阳台望远镜找生日星', '阳台上的生日星', '今晚最亮的星已经连成一句话：宝贝，生日快乐。', [784, 988, 1175]);
    egg('candle', 0.85, -5.95, 0x86c9a8, '点亮露台生日烛光', '泰晤士河畔的烛光', '三支蜡烛已经点亮。闭上眼许个愿，晚风和我都会替你把它好好珍藏。', [523, 659, 784, 1047]);

    // 一楼真正的楼梯入口与娱乐室彩蛋。
    H.buildingLevelContext = 0;
    var lowerStair = new THREE.Group(); lowerStair.position.set(5.55, 0, -0.55); H.floor.add(lowerStair);
    for (var ls = 0; ls < 7; ls++) wood(lowerStair, 1.55, 0.14 + ls * 0.08, 0.42, 0, 0.07 + ls * 0.04, ls * 0.38, { noShadow: true });
    var stairPost = wood(H.floor, 0.24, 1.05, 0.24, 5.55, 0.52, -0.55);
    H.addInteractable(stairPost, '上二楼', function () { if (H.switchFloor) H.switchFloor(1); }, new THREE.Vector3(5.05, 0.52, -0.35), 3.2);

    var entertainment = new THREE.Group(); entertainment.position.set(4.7, 0.82, -1.25); H.floor.add(entertainment);
    var disco = H.mesh(new THREE.IcosahedronGeometry(0.26, 1), H.mat(0xd9e6f0, { metalness: 0.72, roughness: 0.18, emissive: 0x748aa2, emissiveIntensity: 0.25 }), 0, 0, 0, entertainment, false);
    H.addInteractable(disco, '启动娱乐室生日歌', function () {
      if (H.openEgg) H.openEgg('music', '娱乐室生日歌', '唱片已经转起来，灯光会跟着生日旋律跳动。钢琴、电影和歌都为宝贝准备好了。');
      else H.showToast('娱乐室切到生日模式：钢琴、电影和歌都为宝贝准备好啦 🎤');
      if (H.playNotes) H.playNotes([392, 392, 440, 392, 523, 494], 0.18);
    }, new THREE.Vector3(4.7, 0.82, -1.25), 2.0);
  }

  H.buildWorld = function (scene) {
    buildShell(scene);
    buildNeighbours();
    buildStars();
    skirting();
    buildInteriorFinish();
    buildLiving();
    buildKitchen();
    buildEntertainmentLounge();
    buildStudy();
    buildUpperFloor();
    buildGarden();
    buildRiversideAtmosphere();
    buildRiver();
    buildLondonLandmarks();
    buildPhotoFrame();
    // 目标点是「走到座位/工位前」的可站位置（按小昊 0.4m 半径留足余量），
    // 真正落座由 main.js 的 NPC_SEATS 平滑滑入坐垫，避免身体插进沙发/书桌。
    H.npcTargets = {
      cook: new THREE.Vector3(4.25, 0, 3.35),
      clean: new THREE.Vector3(-2.85, 0, 0.9),
      tv: new THREE.Vector3(-5.1, 0, 2.95),
      read: new THREE.Vector3(3.0, 0, -1.9),
      water: new THREE.Vector3(-6.1, 0, 2.85),
      riverWalk: new THREE.Vector3(0, 0, -13.0),
      bench: new THREE.Vector3(3.2, 0, -11.9),
      dock: new THREE.Vector3(0, 0, -17.5),
      rest: new THREE.Vector3(-2.9, 0, 1.1)
    };
  };
})();
