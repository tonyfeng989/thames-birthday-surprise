/* 真实 PBR 材质模块：本地 CC0 纹理，共享材质 + 几何体 UV 缩放 */
(function () {
  'use strict';
  var H = window.HOUSE = window.HOUSE || {};

  var FILES = {
    brick:   'Bricks097',
    roof:    'RoofingTiles014B',
    parquet: 'WoodFloor064',
    oak:     'WoodFloor051',
    plaster: 'Plaster004',
    carpet:  'Carpet016',
    grass:   'Grass005',
    paving:  'PavingStones128',
    wood:    'Wood049',
    fabric:  'Fabric019',
    marble:  'Marble025'
  };

  H.texSets = {};
  var loader = new THREE.TextureLoader();
  // file:// 下 Chromium 会阻止本地纹理图片进入 WebGL，未完成纹理会被渲染成纯黑。
  // 本地文件模式改用可靠的彩色 PBR 材质；HTTP/HTTPS（含 GitHub Pages）继续加载完整贴图。
  var useTextureFiles = window.location.protocol === 'http:' || window.location.protocol === 'https:';

  Object.keys(FILES).forEach(function (key) {
    var set = {};
    if (useTextureFiles) {
      ['color', 'normalgl', 'roughness'].forEach(function (channel) {
        var t = loader.load('textures/' + FILES[key] + '_' + channel + '.jpg');
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.encoding = channel === 'color' ? THREE.sRGBEncoding : THREE.LinearEncoding;
        set[channel] = t;
      });
    }
    H.texSets[key] = set;
  });

  var materialCache = {};

  H.surface = function (key, opts) {
    opts = opts || {};
    var color = opts.color === undefined ? 0xffffff : opts.color;
    var rough = opts.roughness === undefined ? 0.9 : opts.roughness;
    var metal = opts.metalness || 0;
    var normal = opts.normal === undefined ? 0.65 : opts.normal;
    var cacheKey = [key, color, rough, metal, normal, opts.emissive || '', opts.opacity || 1].join('|');
    if (materialCache[cacheKey]) return materialCache[cacheKey];

    var o = { color: color, roughness: rough, metalness: metal };
    var set = H.texSets[key];
    if (set) {
      o.map = set.color;
      o.normalMap = set.normalgl;
      o.roughnessMap = set.roughness;
      o.normalScale = new THREE.Vector2(normal, normal);
    }
    if (opts.emissive !== undefined) {
      o.emissive = opts.emissive;
      o.emissiveIntensity = opts.emissiveIntensity || 0.2;
    }
    if (opts.transparent) { o.transparent = true; o.opacity = opts.opacity === undefined ? 1 : opts.opacity; }
    if (opts.side) o.side = opts.side;
    var m = new THREE.MeshStandardMaterial(o);
    materialCache[cacheKey] = m;
    return m;
  };

  // 按真实尺寸重排盒体 UV：共享材质也能保持统一纹理密度
  function scaleBoxUV(geo, w, h, d, tile) {
    var uv = geo.attributes.uv;
    var faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (var f = 0; f < 6; f++) {
      var su = Math.max(0.15, faces[f][0] / tile);
      var sv = Math.max(0.15, faces[f][1] / tile);
      for (var i = 0; i < 4; i++) {
        var idx = f * 4 + i;
        uv.setXY(idx, uv.getX(idx) * su, uv.getY(idx) * sv);
      }
    }
    uv.needsUpdate = true;
    return geo;
  }

  H.boxMat = function (p, w, h, d, key, x, y, z, extra) {
    extra = extra || {};
    var tile = extra.tile || 1;
    var geo = scaleBoxUV(new THREE.BoxGeometry(w, h, d), w, h, d, tile);
    var mat = H.surface(key, {
      color: extra.color, roughness: extra.roughness, normal: extra.normal,
      metalness: extra.metalness, transparent: extra.transparent, opacity: extra.opacity
    });
    return H.mesh(geo, mat, x, y, z, p, !extra.noShadow);
  };

  H.planeMat = function (p, w, h, key, x, y, z, extra) {
    extra = extra || {};
    var tile = extra.tile || 2;
    var geo = new THREE.PlaneGeometry(w, h);
    var uv = geo.attributes.uv;
    var su = Math.max(0.15, w / tile), sv = Math.max(0.15, h / tile);
    for (var i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    uv.needsUpdate = true;
    var mat = H.surface(key, {
      color: extra.color, roughness: extra.roughness, normal: extra.normal,
      side: extra.side
    });
    return H.mesh(geo, mat, x, y, z, p, false);
  };

  // 程序化水面法线（泰晤士河的细碎波纹）
  function waterNormal() {
    var n = 256, cv = document.createElement('canvas');
    cv.width = cv.height = n;
    var ctx = cv.getContext('2d'), img = ctx.createImageData(n, n);
    function height(x, y) {
      return Math.sin(x * 0.11 + Math.sin(y * 0.07) * 2) * 0.55 +
             Math.sin(y * 0.09 + Math.cos(x * 0.05) * 2) * 0.45 +
             Math.sin((x + y) * 0.21) * 0.18;
    }
    for (var y = 0; y < n; y++) {
      for (var x = 0; x < n; x++) {
        var dx = height(x + 1, y) - height(x - 1, y);
        var dy = height(x, y + 1) - height(x, y - 1);
        var len = Math.sqrt(dx * dx + dy * dy + 1), i = (y * n + x) * 4;
        img.data[i] = Math.round((-dx / len * 0.5 + 0.5) * 255);
        img.data[i + 1] = Math.round((-dy / len * 0.5 + 0.5) * 255);
        img.data[i + 2] = Math.round((1 / len * 0.5 + 0.5) * 255);
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    var t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(16, 4);
    return t;
  }
  H.initWaterNormal = function () {
    if (!H.waterNormalMap) H.waterNormalMap = waterNormal();
    return H.waterNormalMap;
  };

  // 天空：真实阴天的冷天顶 → 地平线暖灰，叠加不规则层云（不再是规则白色横条纹）
  function skyTexture() {
    var cv = document.createElement('canvas');
    cv.width = 512; cv.height = 512;
    var ctx = cv.getContext('2d');
    var g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0.00, '#6f8ba6');
    g.addColorStop(0.26, '#9db4c4');
    g.addColorStop(0.55, '#c6cdd0');
    g.addColorStop(0.74, '#dfd8c8');
    g.addColorStop(0.88, '#c9c6bb');
    g.addColorStop(1.00, '#aeb4ae');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 512);
    // 柔和层云：多个半透明径向斑块
    for (var i = 0; i < 72; i++) {
      var x = Math.random() * 512, y = 36 + Math.random() * 300;
      var r = 28 + Math.random() * 116;
      var a = 0.016 + Math.random() * 0.05;
      var cg = ctx.createRadialGradient(x, y, 2, x, y, r);
      cg.addColorStop(0, 'rgba(255,255,255,' + a + ')');
      cg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = cg;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    // 低空一层薄阴云
    var h = ctx.createLinearGradient(0, 250, 0, 410);
    h.addColorStop(0, 'rgba(88,100,112,0)');
    h.addColorStop(0.6, 'rgba(88,100,112,0.11)');
    h.addColorStop(1, 'rgba(88,100,112,0)');
    ctx.fillStyle = h; ctx.fillRect(0, 250, 512, 160);
    var t = new THREE.CanvasTexture(cv);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }
  H.skyTexture = skyTexture;
})();
