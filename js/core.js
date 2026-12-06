/* 公共基础：状态、工具、碰撞 */
(function () {
  'use strict';
  var H = window.HOUSE = window.HOUSE || {};

  H.state = {
    started: false,
    giftOpened: false,
    fireOn: false,
    tvOn: false,
    lampOn: true,
    candleOn: false,
    musicOn: true,
    elapsed: 0,
    lastZone: 'inside',
    level: 0
  };
  H.config = { her: '宝贝', him: '小昊', wish: '' };
  H.keys = {};
  H.obstacles = [];
  H.interactables = [];
  H.effects = { steam: [], dust: [], hearts: [], water: [], leaves: [] };

  H.mat = function (color, extra) {
    var o = { color: color, roughness: 0.86, metalness: 0.0 };
    if (extra) { for (var k in extra) o[k] = extra[k]; }
    return new THREE.MeshStandardMaterial(o);
  };
  H.mesh = function (geo, material, x, y, z, parent, cast) {
    var m = new THREE.Mesh(geo, material);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = cast !== false;
    m.receiveShadow = true;
    if (parent) parent.add(m);
    return m;
  };
  H.box = function (p, w, h, d, color, x, y, z, extra) {
    var material = (extra && extra.material) ? extra.material : H.mat(color, extra && extra.mat);
    return H.mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z, p, !(extra && extra.noShadow));
  };
  H.cyl = function (p, rt, rb, h, color, x, y, z, seg, extra) {
    return H.mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 14), H.mat(color, extra && extra.mat), x, y, z, p, !(extra && extra.noShadow));
  };
  H.sph = function (p, r, color, x, y, z, seg, extra) {
    return H.mesh(new THREE.SphereGeometry(r, seg || 16, (seg || 16) * 0.75), H.mat(color, extra && extra.mat), x, y, z, p, !(extra && extra.noShadow));
  };
  H.cone = function (p, r, h, color, x, y, z, seg, extra) {
    return H.mesh(new THREE.ConeGeometry(r, h, seg || 12), H.mat(color, extra && extra.mat), x, y, z, p, !(extra && extra.noShadow));
  };
  H.plane = function (p, w, h, color, x, y, z, extra) {
    var m = H.mesh(new THREE.PlaneGeometry(w, h), H.mat(color, extra && extra.mat), x, y, z, p, false);
    return m;
  };

  // 碰撞盒：只登记真正挡路的东西。
  // tag='interior' 表示室内隔墙：视觉上在室内会被隐藏，因此室内一律不参与碰撞，
  // 避免「看不见却撞得到」的空气墙。tag='furniture' 用更小的膨胀量，走廊才走得畅快。
  H.obstacle = function (x, z, w, d, tag) {
    H.obstacles.push({
      minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2,
      tag: tag || 'solid', level: H.buildingLevelContext || 0
    });
  };
  // radius 是角色的身体半径：玩家不传（保持轻盈手感），NPC 传 0.40，
  // 这样小昊半宽约 0.58m 的身体不会插进沙发/桌子/墙里（此前只按一个「点」判定）。
  H.canStand = function (x, z, radius, level) {
    // NPC 始终生活在一楼；玩家未传半径时使用当前楼层。
    var activeLevel = level === undefined ? ((radius || 0) >= 0.35 ? 0 : (H.state.level || 0)) : level;
    if (activeLevel === 1) {
      // 二楼主体 + 前阳台 + 后露台的可行走轮廓。
      var main = x > -6.75 && x < 6.75 && z > -4.75 && z < 4.75;
      var balcony = x > -2.05 && x < 2.05 && z >= 4.65 && z < 6.55;
      var terrace = x > -3.9 && x < 3.9 && z <= -4.65 && z > -7.25;
      if (!main && !balcony && !terrace) return false;
    }
    if (x < -15 || x > 15 || z > 12.2 || z < -20.6) return false;
    // 河面不可走，只有码头可深入
    if (z < -14.6 && !(x > -1.55 && x < 1.55)) return false;
    var inside = activeLevel === 1 || (x > -7.2 && x < 7.2 && z > -5.2 && z < 5.2);
    var r = radius || 0;
    for (var i = 0; i < H.obstacles.length; i++) {
      var o = H.obstacles[i];
      if ((o.level || 0) !== activeLevel) continue;
      if (o.tag === 'interior' && inside) continue;
      // 家具用 0.14、墙体用 0.18 的基础余量，再叠加角色半径
      var pad = (o.tag === 'furniture' ? 0.14 : 0.18) + r;
      if (x > o.minX - pad && x < o.maxX + pad && z > o.minZ - pad && z < o.maxZ + pad) return false;
    }
    return true;
  };
  // 若出生点意外落在障碍里，找附近安全点（防止人物卡死）
  H.findSafeSpot = function (x, z, radius, level) {
    var activeLevel = level === undefined ? ((radius || 0) >= 0.35 ? 0 : (H.state.level || 0)) : level;
    var baseY = activeLevel === 1 ? 3.55 : 0;
    if (H.canStand(x, z, radius, activeLevel)) return new THREE.Vector3(x, baseY, z);
    for (var r = 0.35; r <= 6; r += 0.35) {
      for (var a = 0; a < 20; a++) {
        var ang = a / 20 * Math.PI * 2;
        var nx = x + Math.cos(ang) * r, nz = z + Math.sin(ang) * r;
        if (H.canStand(nx, nz, radius, activeLevel)) return new THREE.Vector3(nx, baseY, nz);
      }
    }
    return new THREE.Vector3(-1.8, baseY, 1.1);
  };

  H.addInteractable = function (mesh, label, action, pos, radius) {
    var e = { label: label, action: action, pos: pos ? pos.clone() : mesh.position.clone(), radius: radius || 2.1 };
    mesh.userData.interact = e;
    H.interactables.push(e);
    return e;
  };
  H.distanceXZ = function (a, b) {
    var dx = a.x - b.x, dz = a.z - b.z;
    return Math.sqrt(dx * dx + dz * dz);
  };
  H.clamp = function (v, lo, hi) { return Math.max(lo, Math.min(hi, v)); };
  H.lerp = function (a, b, t) { return a + (b - a) * t; };
})();
