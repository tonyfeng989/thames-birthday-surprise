/* 主控：初始化、操控、NPC 日程、镜头、互动、音效 */
(function () {
  'use strict';
  var H = window.HOUSE;

  var scene, camera, renderer, clock;
  var toastTimer = null;
  var bubbleText = '', bubblePos = null, bubbleUntil = 0;
  var audioCtx = null;
  var npcSchedule = ['cook', 'clean', 'water', 'tv', 'read', 'riverWalk', 'bench', 'rest'];
  var NPC_RADIUS = 0.40;   // 小昊身体半径：寻路与站立判定都要带上，避免身体插进家具
  // 真实座位坐标：先寻路走到座位前的安全点，再平滑落座到坐垫上，
  // 避免「站在沙发前面却摆出坐姿」造成的穿模/悬空感
  var NPC_SEATS = {
    tv:    { x: -5.1, z: 1.52,  rotY: 0,       seatHeight: 0.83 },
    read:  { x: 3.0,  z: -2.35, rotY: Math.PI, seatHeight: 0.52 },
    bench: { x: 3.2,  z: -12.7, rotY: Math.PI, seatHeight: 0.58 }
  };
  var npcPath = [], npcPathIndex = 0;
  var npcIndex = 0;
  var npcPhase = 'moving';       // moving / doing
  var npcPhaseTime = 0;
  var greetCooldown = 4;
  var greetTimer = 0;
  var npcPose = 'idle';
  var camTarget = new THREE.Vector3();
  var camYaw = Math.PI, camYawTarget = Math.PI;
  var camPitch = 0.40, camPitchTarget = 0.40;
  var camDist = 6.6, camDistTarget = 6.6;
  var camZone = '';
  var playerVelocity = new THREE.Vector3();
  var playerFacing = Math.PI;
  var pendingYaw = null;   // 跨区域时若正在走动，延后镜头转向到松手后，避免方向键瞬间反向把人拽回
  function anyMoveKey() {
    return !!(H.keys.w || H.keys.a || H.keys.s || H.keys.d ||
              H.keys.arrowup || H.keys.arrowdown || H.keys.arrowleft || H.keys.arrowright);
  }
  var pointerActive = false, pointerMoved = false, lastPX = 0, lastPY = 0, downPX = 0, downPY = 0;
  function wrapAngle(a) { return ((a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; }

  var dom = {};
  function $(id) { return document.getElementById(id); }

  // ---------- 提示 ----------
  H.showToast = function (text) {
    var el = dom.toast;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2700);
  };
  H.setBubble = function (text, seconds, pos) {
    bubbleText = text;
    bubbleUntil = H.state.elapsed + seconds;
    if (pos) bubblePos = pos.clone();
    else if (H.npc) bubblePos = H.npc.position.clone().add(new THREE.Vector3(0, 2.88, 0));
  };
  // 灯光唯一入口：所有开关只改 state，再由这里同步光源与可见火苗，
  // 避免状态与强度各写各的导致「忽明忽暗」/点一次没反应
  H.applyLighting = function () {
    if (H.lampLight) H.lampLight.intensity = H.state.lampOn ? 0.62 : 0;
    if (H.fireLight) H.fireLight.intensity = H.state.fireOn ? 0.95 : 0;
    if (H.fireplaceFire) H.fireplaceFire.visible = H.state.fireOn;
    if (H.candleFlames) H.candleFlames.visible = H.state.candleOn;
  };
  var CELEB_PHOTOS = {
    '卷福': 'photos/ai-benedict.jpg',
    '抖森': 'photos/ai-tom.jpg',
    '艾玛': 'photos/ai-emma.jpg',
    '彭于晏': 'photos/ai-eddie.jpg'
  };
  var MEMORY_CAPTIONS = [
    '故事从一张照片开始', '走过的路，都有彼此', '把风景收藏，也把笑容收藏',
    '伦敦的风吹过塔桥', '泰晤士河边的合影', '城市很大，同行的人刚刚好',
    '每一次出发都有新的故事', '把晴天与花一起留住', '一起看世界的样子',
    '阳光、花与短发', '把海风带回家', '海面发亮的午后',
    '晚霞落在海边', '在人海里留下我们的合影', '热闹里也有属于我们的安静',
    '把欢呼声也放进相册', '山与风都记得', '愿望会在旅途中慢慢实现'
  ];
  var MEMORY_PHOTOS = MEMORY_CAPTIONS.map(function (caption, i) {
    return {
      src: 'photos/memories/memory-' + String(i + 1).padStart(2, '0') + '.jpg',
      caption: caption
    };
  });
  var albumIndex = 0;

  function initAlbum() {
    if (!dom.albumThumbs || dom.albumThumbs.children.length) return;
    MEMORY_PHOTOS.forEach(function (memory, i) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'album-thumb';
      button.setAttribute('aria-label', '打开第 ' + (i + 1) + ' 张照片');
      var image = document.createElement('img');
      image.src = memory.src;
      image.alt = '';
      image.loading = 'lazy';
      button.appendChild(image);
      button.addEventListener('click', function () {
        albumIndex = i;
        renderAlbum();
      });
      dom.albumThumbs.appendChild(button);
    });
  }
  function renderAlbum() {
    if (!dom.albumPhoto) return;
    var memory = MEMORY_PHOTOS[albumIndex];
    dom.albumPhoto.src = memory.src;
    dom.albumPhoto.alt = '我们的回忆，第 ' + (albumIndex + 1) + ' 张';
    dom.albumCaption.textContent = memory.caption;
    dom.albumCounter.textContent = (albumIndex + 1) + ' / ' + MEMORY_PHOTOS.length;
    Array.prototype.forEach.call(dom.albumThumbs.children, function (thumb, i) {
      thumb.classList.toggle('active', i === albumIndex);
      thumb.setAttribute('aria-current', i === albumIndex ? 'true' : 'false');
    });
    var active = dom.albumThumbs.children[albumIndex];
    if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest', inline: 'center' });
    var preload = new Image();
    preload.src = MEMORY_PHOTOS[(albumIndex + 1) % MEMORY_PHOTOS.length].src;
  }
  function stepAlbum(delta) {
    albumIndex = (albumIndex + delta + MEMORY_PHOTOS.length) % MEMORY_PHOTOS.length;
    renderAlbum();
  }
  function closeAlbum() {
    if (dom.album) dom.album.classList.add('hidden');
  }
  H.takePhoto = function (name) {
    if (!dom.photo) return;
    dom.photoName.textContent = name;
    if (dom.photoImg) {
      var src = CELEB_PHOTOS[name];
      if (src) { dom.photoImg.src = src; dom.photoImg.style.display = 'block'; }
      else { dom.photoImg.removeAttribute('src'); dom.photoImg.style.display = 'none'; }
    }
    dom.photo.classList.remove('hidden');
    dom.photo.classList.add('show');
    clearTimeout(H.photoTimer);
    H.photoTimer = setTimeout(function () {
      dom.photo.classList.remove('show');
      dom.photo.classList.add('hidden');
    }, 2600);
    if (audioCtx) tone(FREQ.C6, audioCtx.currentTime + 0.02, 0.09, 0.09);
  };
  H.openAlbum = function (startIndex) {
    if (!dom.album) return;
    initAlbum();
    albumIndex = Math.max(0, Math.min(MEMORY_PHOTOS.length - 1, Number(startIndex) || 0));
    renderAlbum();
    dom.album.classList.remove('hidden');
  };
  var EGG_VISUALS = {
    morning: '<div class="egg-sun"></div><div class="egg-window"><span></span><span></span><span></span><span></span></div><div class="egg-photo"><img src="photos/couple.jpg" alt="" /></div>',
    dress: '<div class="egg-sparkles">✦　·　✧　·　✦</div><div class="egg-gown"><i></i><b></b></div><div class="egg-swatches"><i></i><i></i><i></i><i></i></div>',
    book: '<div class="egg-open-book"><div><span>写给宝贝</span><b>谢谢你走进我的生活，愿我们的每一章，都有笑声与拥抱。</b></div><div><span>下一章</span><b>一起看更多风景，一起把平凡的日子过成故事。</b></div></div>',
    star: '<div class="egg-night"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><strong>宝贝<br>生日快乐</strong><div class="egg-moon"></div></div>',
    candle: '<div class="egg-cake"><div class="egg-flames"><i></i><i></i><i></i></div><div class="egg-candles"><i></i><i></i><i></i></div><div class="egg-icing"></div><div class="egg-layer"></div><div class="egg-plate"></div></div>',
    music: '<div class="egg-record"><div></div></div><div class="egg-eq"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div><div class="egg-notes">♪　♫　♪</div>'
  };
  H.openEgg = function (kind, title, message) {
    if (!dom.eggOverlay) return;
    dom.eggVisual.innerHTML = EGG_VISUALS[kind] || EGG_VISUALS.candle;
    dom.eggCard.className = 'egg-card egg-' + (EGG_VISUALS[kind] ? kind : 'candle');
    dom.eggTitle.textContent = title;
    dom.eggMessage.textContent = message;
    dom.eggOverlay.classList.remove('hidden');
  };
  function closeEgg() {
    if (dom.eggOverlay) dom.eggOverlay.classList.add('hidden');
  }

  // ---------- 粒子 ----------
  function spawnParticle(pos, color, vy, life, size) {
    var m = H.sph(scene, size || 0.05, color, pos.x, pos.y, pos.z, 8);
    m.material.transparent = true;
    scene.add(m);
    H.effects.dust.push({ mesh: m, life: life, max: life, vy: vy });
  }
  H.spawnDust = function (pos, color, count) {
    for (var i = 0; i < count; i++) {
      spawnParticle(pos, color, 0.4 + Math.random() * 0.5, 1.1 + Math.random() * 0.5, 0.04 + Math.random() * 0.04);
    }
  };
  function spawnSteam() {
    var m = H.sph(scene, 0.1, 0xffffff, 4.2 + (Math.random() - 0.5) * 0.2, 1.42, 4.58 + (Math.random() - 0.5) * 0.2, 8);
    m.material.transparent = true; m.material.opacity = 0.5;
    scene.add(m);
    H.effects.steam.push({ mesh: m, life: 1.6, max: 1.6, vy: 0.55 + Math.random() * 0.2 });
  }
  function makeHeart() {
    var s = new THREE.Shape();
    s.moveTo(0, 0.35);
    s.bezierCurveTo(-0.42, 0.62, -0.72, 0.18, 0, -0.34);
    s.bezierCurveTo(0.72, 0.18, 0.42, 0.62, 0, 0.35);
    var m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({
      color: 0xf278a1, transparent: true, opacity: 0.95, side: THREE.DoubleSide
    }));
    m.position.copy(H.npc.position).add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 2.52, (Math.random() - 0.5) * 0.6));
    m.scale.setScalar(0.55 + Math.random() * 0.45);
    scene.add(m);
    H.effects.hearts.push({ mesh: m, life: 1.7, max: 1.7, vel: new THREE.Vector3((Math.random() - 0.5) * 0.35, 0.7, 0) });
  }
  function spawnConfetti() {
    var colors = ['#f278a1', '#ffd36e', '#86c9a8', '#7fb6e0', '#c79bec', '#ff9b7a'];
    var els = [];
    for (var i = 0; i < 110; i++) {
      var el = document.createElement('div');
      el.className = 'confetti';
      el.style.left = Math.random() * 100 + 'vw';
      el.style.background = colors[i % colors.length];
      el.style.animationDuration = (2.4 + Math.random() * 2.2) + 's';
      el.style.animationDelay = (Math.random() * 0.7) + 's';
      document.body.appendChild(el);
      els.push(el);
    }
    setTimeout(function () {
      els.forEach(function (e) { if (e.parentNode) e.parentNode.removeChild(e); });
    }, 5500);
  }

  // ---------- 音效 ----------
  var FREQ = {
    C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392,
    A4: 440, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25,
    F5: 698.46, G5: 783.99, C6: 1046.5
  };
  function ensureAudio() {
    if (!audioCtx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  }
  function tone(freq, start, dur, vol) {
    if (!audioCtx) return;
    var o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(vol || 0.06, start + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g); g.connect(audioCtx.destination);
    o.start(start); o.stop(start + dur + 0.02);
  }
  H.playMelody = function () {
    if (!H.state.musicOn) return;
    ensureAudio();
    if (!audioCtx) return;
    var seq = [
      ['G4', .5], ['G4', .5], ['A4', 1], ['G4', 1], ['C5', 1], ['B4', 2],
      ['G4', .5], ['G4', .5], ['A4', 1], ['G4', 1], ['D5', 1], ['C5', 2],
      ['G4', .5], ['G4', .5], ['G5', 1], ['E5', 1], ['C5', 1], ['B4', 1], ['A4', 2],
      ['F5', .5], ['F5', .5], ['E5', 1], ['C5', 1], ['D5', 1], ['C5', 2]
    ];
    var t = audioCtx.currentTime + 0.08;
    seq.forEach(function (n) {
      if (FREQ[n[0]]) tone(FREQ[n[0]], t, n[1] * 0.42 * 0.9, 0.055);
      t += n[1] * 0.42;
    });
  };
  H.playNotes = function (freqs, dur) {
    ensureAudio();
    if (!audioCtx) return;
    var t = audioCtx.currentTime + 0.02;
    freqs.forEach(function (f) { tone(f, t, dur, 0.085); t += dur; });
  };

  // ---------- 礼物 ----------
  H.openGift = function () {
    if (H.state.giftOpened) {
      H.showToast('礼物已经打开啦，祝福永远有效 ❤️');
      return;
    }
    H.state.giftOpened = true;
    H.giftLid.rotation.x = -1.5;
    H.giftLid.position.z = -0.55;
    H.giftLid.position.y = 0.12;
    H.giftGlow.visible = true;
    H.giftGlow.scale.setScalar(1.9);
    spawnConfetti();
    H.playMelody();
    H.setBubble('生日快乐！这是我给你准备的惊喜 🎉', 5);
    dom.giftOverlay.classList.remove('hidden');
  };

  // ---------- 玩家 ----------
  // 真正的「坐下」状态：坐在椅面上、播放坐姿；按方向键自动起身，不会站着穿进家具
  var sitSeat = null;
  H.sitDown = function (seat) {
    sitSeat = seat;
    H.player.userData.seatHeight = seat.seatHeight === undefined ? 0.58 : seat.seatHeight;
    H.player.position.set(seat.x, seat.y || 0, seat.z);
    H.player.rotation.y = seat.rotY || 0;
  };
  H.standUp = function () {
    if (!sitSeat) return;
    var ex = sitSeat.exit || { x: sitSeat.x, z: sitSeat.z + 1 };
    H.player.position.copy(H.findSafeSpot(ex.x, ex.z));
    sitSeat = null;
    delete H.player.userData.seatHeight;
  };
  H.clearSit = function () {
    sitSeat = null;
    if (H.player && H.player.userData) delete H.player.userData.seatHeight;
  };

  H.switchFloor = function (level) {
    if (!H.player) return;
    H.clearSit();
    H.state.level = level ? 1 : 0;
    playerVelocity.set(0, 0, 0);
    if (H.state.level === 1) {
      H.player.position.copy(H.findSafeSpot(4.65, 1.05, undefined, 1));
      H.showToast('来到二楼：卧室、衣帽间、书房、阳台和露台都藏着生日彩蛋 ✨');
    } else {
      H.player.position.copy(H.findSafeSpot(4.75, -0.55, undefined, 0));
      H.showToast('沿楼梯回到一楼');
    }
    camZone = '';
    if (dom.levelBtn) dom.levelBtn.textContent = H.state.level ? '⬇️ 一楼' : '⬆️ 二楼';
    snapCamera();
  };

  function updatePlayer(dt, t) {
    var mx = 0, mz = 0;
    // 移动方向相对镜头：W 永远朝画面深处走
    if (H.keys.w || H.keys.arrowup)    { mx += -Math.sin(camYaw); mz += -Math.cos(camYaw); }
    if (H.keys.s || H.keys.arrowdown)  { mx +=  Math.sin(camYaw); mz +=  Math.cos(camYaw); }
    if (H.keys.d || H.keys.arrowright) { mx +=  Math.cos(camYaw); mz += -Math.sin(camYaw); }
    if (H.keys.a || H.keys.arrowleft)  { mx += -Math.cos(camYaw); mz +=  Math.sin(camYaw); }
    if (H.keys.q) { camYawTarget -= dt * 1.6; pendingYaw = null; }
    if (H.keys.r) { camYawTarget += dt * 1.6; pendingYaw = null; }
    var hasInput = mx !== 0 || mz !== 0;
    if (sitSeat) {
      if (hasInput) {
        H.standUp();
      } else {
        H.player.position.set(sitSeat.x, sitSeat.y || 0, sitSeat.z);
        H.player.rotation.y = sitSeat.rotY || 0;
        H.pose(H.player, 'sit', t, dt);
        return;
      }
    }
    var targetVX = 0, targetVZ = 0;
    if (hasInput) {
      var len = Math.sqrt(mx * mx + mz * mz);
      mx /= len; mz /= len;
      targetVX = mx * 3.65;
      targetVZ = mz * 3.65;
    }
    // 起步、刹步和变向都保留一点惯性，避免按键即满速的木偶感。
    var accel = hasInput ? 1 - Math.exp(-dt * 9.5) : 1 - Math.exp(-dt * 12.5);
    playerVelocity.x += (targetVX - playerVelocity.x) * accel;
    playerVelocity.z += (targetVZ - playerVelocity.z) * accel;
    var speed = Math.sqrt(playerVelocity.x * playerVelocity.x + playerVelocity.z * playerVelocity.z);
    if (!hasInput && speed < 0.035) { playerVelocity.set(0, 0, 0); speed = 0; }
    var moving = speed > 0.06;
    if (moving) {
      var nx = H.player.position.x + playerVelocity.x * dt;
      var nz = H.player.position.z + playerVelocity.z * dt;
      // 分轴滑动：撞到家具时仍可沿边走，不再「卡死」
      if (H.canStand(nx, H.player.position.z)) H.player.position.x = nx;
      else playerVelocity.x *= 0.18;
      if (H.canStand(H.player.position.x, nz)) H.player.position.z = nz;
      else playerVelocity.z *= 0.18;
      var wantedFacing = Math.atan2(playerVelocity.x, playerVelocity.z);
      playerFacing += wrapAngle(wantedFacing - playerFacing) * Math.min(1, dt * 10);
      H.player.rotation.y = playerFacing;
    }
    H.player.userData.motionSpeed = speed;
    H.pose(H.player, moving ? 'walk' : 'idle', t, dt);
  }

  // ---------- NPC 日程 ----------
  function scheduleLabel(key) {
    return {
      cook: '去做饭 🍳', clean: '打扫客厅 🧹', water: '照看花草 🌿',
      tv: '看电视 📺', read: '去书房看书 📖', riverWalk: '去河边散步 🌊',
      bench: '坐河边看风景 🪑', rest: '回客厅歇会儿 ☕'
    }[key] || '四处走走';
  }
  // 网格 BFS 寻路：让 NPC 会绕过墙和家具，而不是卡在原地
  function findPath(start, goal, radius) {
    var step = 0.5, minX = -15, maxX = 15, minZ = -20.5, maxZ = 12;
    var w = Math.round((maxX - minX) / step) + 1;
    var h = Math.round((maxZ - minZ) / step) + 1;
    function idx(ix, iz) { return iz * w + ix; }
    function grid(v) { return { ix: H.clamp(Math.round((v.x - minX) / step), 0, w - 1), iz: H.clamp(Math.round((v.z - minZ) / step), 0, h - 1) }; }
    function world(ix, iz) { return new THREE.Vector3(minX + ix * step, 0, minZ + iz * step); }
    var s = grid(start), g = grid(goal);
    var seen = new Uint8Array(w * h);
    var prev = new Int32Array(w * h);
    for (var q = 0; q < prev.length; q++) prev[q] = -1;
    var queue = [idx(s.ix, s.iz)];
    seen[queue[0]] = 1;
    var found = -1, head = 0;
    var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    while (head < queue.length) {
      var cur = queue[head++];
      var cx = cur % w, cz = Math.floor(cur / w);
      if (Math.abs(cx - g.ix) <= 1 && Math.abs(cz - g.iz) <= 1) { found = cur; break; }
      for (var d = 0; d < dirs.length; d++) {
        var nx = cx + dirs[d][0], nz = cz + dirs[d][1];
        if (nx < 0 || nx >= w || nz < 0 || nz >= h) continue;
        var ni = idx(nx, nz);
        if (seen[ni]) continue;
        var wp = world(nx, nz);
        if (!H.canStand(wp.x, wp.z, radius)) continue;
        seen[ni] = 1; prev[ni] = cur; queue.push(ni);
      }
    }
    if (found < 0) return [goal.clone()];
    var path = [], c = found;
    while (c >= 0) { path.push(world(c % w, Math.floor(c / w))); c = prev[c]; }
    path.reverse();
    return path;
  }
  function nextActivity() {
    // 双保险：若上一个活动是坐姿（身体中心落在沙发/椅子的碰撞盒里），
    // 起身时先把人放到最近的可站点，保证寻路不会从家具内部开始、也不会被卡住。
    var cur = H.npc.position;
    if (!H.canStand(cur.x, cur.z, NPC_RADIUS)) {
      var safe = H.findSafeSpot(cur.x, cur.z, NPC_RADIUS);
      cur.x = safe.x; cur.z = safe.z;
    }
    npcIndex = (npcIndex + 1) % npcSchedule.length;
    var next = npcSchedule[npcIndex];
    npcPhase = 'moving';
    npcPhaseTime = 0;
    H.npc.position.y = 0;
    var goal = H.npcTargets[next] || H.npcTargets.rest;
    // 目标点按小昊的半径做安全兜底，避免他停在贴着家具的位置把身体插进去
    goal = H.findSafeSpot(goal.x, goal.z, NPC_RADIUS);
    npcPath = findPath(H.npc.position, goal, NPC_RADIUS);
    npcPathIndex = 0;
    if (npcPath.length <= 1) npcPathIndex = 0;
    if (next !== 'rest' && Math.random() < 0.35) H.showToast(H.config.him + scheduleLabel(next));
  }
  function updateNPC(dt, t) {
    var key = npcSchedule[npcIndex];
    var target = H.npcTargets[key] || H.npcTargets.rest;
    target = H.findSafeSpot(target.x, target.z, NPC_RADIUS);
    var dist = H.distanceXZ(H.npc.position, target);
    // 刚从沙发/椅子上起身时，人还在家具碰撞盒内。此时若严格按半径判定，
    // 四周每一格都「不可站」会把他永久卡死；允许他先平滑走出来再恢复避让。
    var escaping = !H.canStand(H.npc.position.x, H.npc.position.z, NPC_RADIUS);

    if (greetTimer > 0) {
      greetTimer -= dt;
      H.npc.rotation.y = Math.atan2(H.player.position.x - H.npc.position.x, H.player.position.z - H.npc.position.z);
      H.npc.userData.motionSpeed = 0;
      H.pose(H.npc, 'wave', t, dt);
      if (Math.random() < dt * 2) makeHeart();
      if (greetTimer <= 0) npcPhaseTime = 0;
      return;
    }

    if (npcPhase === 'moving') {
      var waypoint = npcPath[npcPathIndex] || target;
      var wdist = H.distanceXZ(H.npc.position, waypoint);
      if (wdist < 0.38 && npcPathIndex < npcPath.length - 1) {
        npcPathIndex++;
        waypoint = npcPath[npcPathIndex];
        wdist = H.distanceXZ(H.npc.position, waypoint);
      }
      if (wdist > 0.32) {
        var dx = waypoint.x - H.npc.position.x, dz = waypoint.z - H.npc.position.z;
        var len = Math.sqrt(dx * dx + dz * dz) || 1;
        dx /= len; dz /= len;
        var step = Math.min(1.85 * dt, wdist);
        var nx = H.npc.position.x + dx * step, nz = H.npc.position.z + dz * step;
        if (H.canStand(nx, nz, NPC_RADIUS) || escaping) { H.npc.position.x = nx; H.npc.position.z = nz; }
        else if (H.canStand(nx, H.npc.position.z, NPC_RADIUS)) H.npc.position.x = nx;
        else if (H.canStand(H.npc.position.x, nz, NPC_RADIUS)) H.npc.position.z = nz;
        H.npc.rotation.y = Math.atan2(dx, dz);
        H.npc.userData.motionSpeed = 1.85;
        H.pose(H.npc, 'walk', t, dt);
      } else if (dist > 0.42) {
        // 路径点走完但还没到目标，直线靠近
        var dx2 = target.x - H.npc.position.x, dz2 = target.z - H.npc.position.z;
        var len2 = Math.sqrt(dx2 * dx2 + dz2 * dz2) || 1;
        dx2 /= len2; dz2 /= len2;
        var nx2 = H.npc.position.x + dx2 * 1.85 * dt, nz2 = H.npc.position.z + dz2 * 1.85 * dt;
        if (H.canStand(nx2, nz2, NPC_RADIUS) || escaping) { H.npc.position.x = nx2; H.npc.position.z = nz2; }
        H.npc.rotation.y = Math.atan2(dx2, dz2);
        H.npc.userData.motionSpeed = 1.85;
        H.pose(H.npc, 'walk', t, dt);
      } else {
        npcPhase = 'doing';
        npcPhaseTime = 0;
      }
    } else {
      npcPhaseTime += dt;
      var mode = 'idle';
      if (key === 'cook') {
        mode = 'cook';
        H.npc.rotation.y = 0.1;
        if (Math.random() < dt * 6) spawnSteam();
      } else if (key === 'clean') {
        mode = 'clean';
        H.npc.rotation.y = 1.3 + Math.sin(t * 1.5) * 0.4;
        if (Math.random() < dt * 2.5) {
          spawnParticle(new THREE.Vector3(H.npc.position.x + 0.5, 0.15, H.npc.position.z), 0xc9bdab, 0.35, 1.2, 0.045);
        }
      } else if (key === 'water') {
        mode = 'idle';
        H.npc.rotation.y = 2.1;
        H.npc.userData.armR.rotation.x = -1.15 + Math.sin(t * 2) * 0.12;
        if (Math.random() < dt * 4) {
          spawnParticle(new THREE.Vector3(-6.15, 1.0, 2.9), 0x8fd4ef, -0.6, 0.8, 0.035);
        }
      } else if (key === 'tv') {
        mode = 'sit';
        H.npc.rotation.y = 0;           // 背靠沙发靠背、面朝客厅
      } else if (key === 'read') {
        mode = 'read';
        H.npc.rotation.y = Math.PI;      // 面朝书桌
      } else if (key === 'bench') {
        mode = 'sit';
        H.npc.rotation.y = Math.PI;      // 面朝河
      } else if (key === 'riverWalk') {
        mode = 'idle';
        H.npc.rotation.y = Math.PI * 0.5 + Math.sin(t * 0.6) * 0.35;
      } else if (key === 'rest') {
        mode = 'idle';                   // 站着歇会儿，不再坐在客厅地板上
        H.npc.rotation.y = -0.4;
      }
      // 落座：从座位前的安全点平滑滑入真实坐垫（此段不再做碰撞判定）
      var seat = NPC_SEATS[key];
      if (seat) {
        H.npc.userData.seatHeight = seat.seatHeight;
        var sk = Math.min(1, dt * 3.2);
        H.npc.position.x += (seat.x - H.npc.position.x) * sk;
        H.npc.position.z += (seat.z - H.npc.position.z) * sk;
        H.npc.rotation.y = seat.rotY;
      } else delete H.npc.userData.seatHeight;
      // 坐姿由 H.pose 把髋放到坐垫高度、鞋底贴地完成；root 始终贴地
      H.npc.position.y = 0;
      H.npc.userData.motionSpeed = 0;
      H.pose(H.npc, mode, t, dt);
      if (key === 'water') H.npc.userData.armR.rotation.x = -1.15 + Math.sin(t * 2) * 0.12;
      if (key === 'tv') H.npc.userData.head.rotation.x = -0.06;

      var duration = { cook: 12, clean: 11, water: 8, tv: 14, read: 12, riverWalk: 16, bench: 15, rest: 9 }[key] || 10;
      if (npcPhaseTime > duration) nextActivity();
    }

    // 靠近女主时打招呼
    greetCooldown -= dt;
    var dp = H.distanceXZ(H.npc.position, H.player.position);
    var sameFloor = Math.abs(H.npc.position.y - H.player.position.y) < 1.6;
    if (H.state.started && sameFloor && dp < 2.3 && greetCooldown <= 0 && greetTimer <= 0) {
      greeting();
    }
  }
  function greeting() {
    greetTimer = 4.4;
    greetCooldown = 26;
    var lines = [
      H.config.her + '，生日快乐呀！',
      H.config.him + '今天把家务全包了，你只管开心 ❤️',
      '我煮了你最爱的海鲜意面 🍝',
      '等一下…还有个小惊喜给你 🎁',
      '有你在的地方，才是真正的家。',
      H.config.him + '会一直陪着你 👑',
      '要不要一起去河边走走？🌊'
    ];
    H.setBubble(lines[Math.floor(Math.random() * lines.length)], 4.2);
    for (var i = 0; i < 5; i++) makeHeart();
  }

  // ---------- 第三人称跟随镜头（方向只由玩家显式控制，避免反馈抖动） ----------
  function updateCamera(dt) {
    var p = H.player.position;
    var upstairs = H.state.level === 1;
    var inside = upstairs || (p.z > -5.2 && p.z < 5.2 && p.x > -7.2 && p.x < 7.2);
    var zone = upstairs ? 'upstairs' : (inside ? 'inside' : (p.z > 5.2 ? 'front' : 'river'));
    H.state.lastZone = zone;
    H.roof.visible = !inside;
    H.frontWall.visible = !upstairs;
    if (H.floor) H.floor.visible = !upstairs;
    if (H.upperFloor) H.upperFloor.visible = upstairs;
    if (H.npc) H.npc.visible = !upstairs;
    // 正门外视角不显示室内隔墙边缘，避免门洞里出现横竖灰杆。
    if (H.innerWalls) H.innerWalls.visible = !inside && zone !== 'front';
    if (H.backEntrance) H.backEntrance.visible = zone !== 'front';

    // 只有跨区域时重置默认机位；用户拖拽/缩放后设置会一直保留。
    // 关键：方向键是相对镜头的，若跨区域瞬间把 yaw 从 π 翻到 0，
    // 「继续按着的同一个键」会立刻变成反方向把玩家拽回屋里。
    // 因此正在走动时先把目标角度记下来，等松手后再平滑转过去。
    if (zone !== camZone) {
      camZone = zone;
      // 人物加高后镜头拉远、俯角压平，接近 GTA 的越肩平视机位
      camDistTarget = upstairs ? 5.3 : (inside ? 4.9 : (zone === 'front' ? 6.2 : 5.8));
      camPitchTarget = upstairs ? 0.39 : (inside ? 0.30 : (zone === 'river' ? 0.18 : 0.22));
      var wantedYaw = (zone === 'river' || zone === 'front') ? 0 : Math.PI;
      if (anyMoveKey()) pendingYaw = wantedYaw;
      else { camYawTarget = wantedYaw; pendingYaw = null; }
    }
    // 松手后再应用被延后的镜头转向；期间玩家若又手动转镜头则放弃延后值
    if (pendingYaw !== null && !anyMoveKey() && !pointerActive) {
      camYawTarget = pendingYaw;
      pendingYaw = null;
    }
    var k = Math.min(1, dt * 5);
    camYaw += wrapAngle(camYawTarget - camYaw) * k;
    camPitch += (camPitchTarget - camPitch) * k;
    camDist += (camDistTarget - camDist) * k;

    var lookY = upstairs ? 1.55 : (zone === 'river' ? 1.72 : (zone === 'front' ? 1.68 : 1.48));
    var speed = H.player && H.player.userData ? H.player.userData.motionSpeed || 0 : 0;
    var gait = H.player && H.player.userData ? H.player.userData.gaitPhase || 0 : 0;
    // 轻微肩后偏移和落脚震动，接近第三人称动作游戏但不造成眩晕。
    var sideX = Math.cos(camYaw) * 0.28;
    var sideZ = -Math.sin(camYaw) * 0.28;
    var bob = Math.sin(gait * 2) * Math.min(0.035, speed * 0.009);
    var target = new THREE.Vector3(p.x + sideX, p.y + lookY + bob, p.z + sideZ);
    var horiz = Math.cos(camPitch) * camDist;
    var desired = new THREE.Vector3(
      target.x + Math.sin(camYaw) * horiz,
      target.y + Math.sin(camPitch) * camDist,
      target.z + Math.cos(camYaw) * horiz
    );
    camera.position.lerp(desired, 1 - Math.pow(0.00001, dt));
    camTarget.lerp(target, 1 - Math.pow(0.00001, dt));
    camera.lookAt(camTarget);
  }

  function snapCamera() {
    var p = H.player.position;
    var horiz = Math.cos(camPitch) * camDist;
    var lookY = p.z < -5.2 ? 1.72 : (p.z > 5.2 ? 1.68 : 1.48);
    camTarget.set(p.x, p.y + lookY, p.z);
    camera.position.set(
      p.x + Math.sin(camYaw) * horiz,
      p.y + lookY + Math.sin(camPitch) * camDist,
      p.z + Math.cos(camYaw) * horiz
    );
    camera.lookAt(camTarget);
  }

  // ---------- 效果与 UI ----------
  function step(list, dt, grow) {
    for (var i = list.length - 1; i >= 0; i--) {
      var p = list[i];
      p.life -= dt;
      p.mesh.position.y += p.vy * dt;
      if (p.mesh.material.opacity !== undefined) p.mesh.material.opacity = Math.max(0, p.life / p.max) * 0.85;
      if (grow) p.mesh.scale.setScalar(1 + (1 - p.life / p.max) * 1.4);
      if (p.life <= 0) {
        scene.remove(p.mesh);
        p.mesh.geometry.dispose(); p.mesh.material.dispose();
        list.splice(i, 1);
      }
    }
  }
  function updateDoors(dt) {
    function closeToDoor(z, halfWidth) {
      var p = H.player && H.player.position;
      var n = H.npc && H.npc.position;
      return !!((p && Math.abs(p.z - z) < 2.65 && Math.abs(p.x) < halfWidth) ||
                (n && Math.abs(n.z - z) < 2.65 && Math.abs(n.x) < halfWidth));
    }
    function drive(list, open) {
      (list || []).forEach(function (d) {
        var target = open ? d.openAngle : 0;
        d.hinge.rotation.y += (target - d.hinge.rotation.y) * (1 - Math.exp(-dt * 5.8));
      });
    }
    drive(H.frontDoors, closeToDoor(5.16, 3.2));
    // 从正门和室内看向河边时，后方双扇门保持敞开，保留贯通的景深。
    // 旧版远离后门就自动关闭，加上不透明玻璃后会像门厅尽头凭空多出一堵灰墙。
    var sightlineOpen = H.state.lastZone === 'front' || H.state.lastZone === 'inside';
    drive(H.backDoors, sightlineOpen || closeToDoor(-5.12, 3.5));
  }
  function updateEffects(dt) {
    updateDoors(dt);
    if (H.water && H.water.material.normalMap) {
      H.water.material.normalMap.offset.x += dt * 0.012;
      H.water.material.normalMap.offset.y += dt * 0.004;
    }
    H.waterBars.forEach(function (b) {
      b.position.x += dt * 0.85;
      if (b.position.x > 48) b.position.x = -48;
    });
    if (H.boat) {
      H.boat.position.y = -0.16 + Math.sin(H.state.elapsed * 1.3) * 0.045;
      H.boat.rotation.z = Math.sin(H.state.elapsed * 1.1) * 0.035;
    }
    // 火焰用低频、小幅度的自然跳动；旧的 5–10Hz 快闪会被看成「灯在闪烁」
    if (H.state.fireOn && H.fireplaceFire) {
      H.fireplaceFire.children.forEach(function (c, i) {
        c.scale.y = 0.93 + Math.sin(H.state.elapsed * (2.6 + i * 0.7)) * 0.065;
      });
      H.fireLight.intensity = 0.95 + Math.sin(H.state.elapsed * 1.9) * 0.045 + Math.sin(H.state.elapsed * 0.8) * 0.028;
    }
    if (H.eyeWheel) {
      H.eyeWheel.rotation.z += dt * 0.045;
      // 观景舱随轮盘公转，但自身反向旋转保持水平（真实伦敦眼的自稳机构）
      if (H.eyePods) H.eyePods.forEach(function (pv) { pv.rotation.z = -H.eyeWheel.rotation.z; });
    }
    if (H.riverCraft) H.riverCraft.forEach(function (b) {
      b.position.x += b.userData.speed * dt;
      if (b.position.x > 52) b.position.x = -52;
      if (b.position.x < -52) b.position.x = 52;
      b.position.y = -0.18 + Math.sin(H.state.elapsed * 1.1 + b.position.x * 0.1) * 0.025;
    });
    if (H.londonTraffic) H.londonTraffic.forEach(function (v) {
      v.position.x += v.userData.speed * dt;
      if (v.position.x > 25) v.position.x = -25;
      if (v.position.x < -25) v.position.x = 25;
      (v.userData.wheels || []).forEach(function (w) {
        w.rotation.z -= v.userData.speed * dt * 1.8;
      });
    });
    if (H.riverWalkers) H.riverWalkers.forEach(function (w, i) {
      w.position.x += w.userData.speed * dt;
      if (w.position.x > w.userData.maxX) { w.position.x = w.userData.maxX; w.userData.speed *= -1; }
      if (w.position.x < w.userData.minX) { w.position.x = w.userData.minX; w.userData.speed *= -1; }
      w.rotation.y = w.userData.speed > 0 ? Math.PI / 2 : -Math.PI / 2;
      w.userData.motionSpeed = Math.abs(w.userData.speed);
      H.pose(w, 'walk', H.state.elapsed + i * 0.83, dt);
    });
    if (H.state.candleOn && H.candleFlames) {
      H.candleFlames.children.forEach(function (c, i) {
        c.scale.setScalar(0.96 + Math.sin(H.state.elapsed * 4.2 + i * 1.6) * 0.05);
      });
    }
    step(H.effects.steam, dt, true);
    step(H.effects.dust, dt, false);
    for (var i = H.effects.hearts.length - 1; i >= 0; i--) {
      var h = H.effects.hearts[i];
      h.life -= dt;
      h.mesh.position.addScaledVector(h.vel, dt);
      h.mesh.quaternion.copy(camera.quaternion);
      h.mesh.material.opacity = Math.max(0, h.life / h.max);
      if (h.life <= 0) {
        scene.remove(h.mesh); h.mesh.geometry.dispose(); h.mesh.material.dispose();
        H.effects.hearts.splice(i, 1);
      }
    }
  }
  function updateStars(dt, t) {
    if (!H.stars) return;
    H.stars.forEach(function (s, i) {
      if (s.pause > 0) {
        s.pause -= dt;
        s.root.userData.motionSpeed = 0;
        H.pose(s.root, 'idle', t + i, dt);
      } else {
        var nx = s.root.position.x + s.dir * s.speed * dt;
        if (nx > s.maxX) { nx = s.maxX; s.dir = -1; s.pause = 2.2 + i * 0.5; }
        if (nx < s.minX) { nx = s.minX; s.dir = 1; s.pause = 2.2 + i * 0.5; }
        s.root.position.x = nx;
        s.root.rotation.y = s.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        s.root.userData.motionSpeed = s.speed;
        H.pose(s.root, 'walk', t + i * 0.7, dt);
      }
      if (s.interact) s.interact.pos.copy(s.root.position);
    });
  }

  function updateBubble() {
    if (!H.state.started || H.state.elapsed > bubbleUntil || !bubblePos) {
      dom.bubble.classList.add('hidden');
      return;
    }
    var p = bubblePos.clone().project(camera);
    if (p.z > 1) { dom.bubble.classList.add('hidden'); return; }
    dom.bubble.textContent = bubbleText;
    dom.bubble.style.left = (p.x * 0.5 + 0.5) * window.innerWidth + 'px';
    dom.bubble.style.top = (-p.y * 0.5 + 0.5) * window.innerHeight + 'px';
    dom.bubble.classList.remove('hidden');
  }
  function nearestInteract() {
    var best = null, bestD = 999;
    H.interactables.forEach(function (e) {
      if (Math.abs(e.pos.y - H.player.position.y) > 2.0) return;
      var d = H.distanceXZ(e.pos, H.player.position);
      if (d < e.radius && d < bestD) { bestD = d; best = e; }
    });
    return best;
  }
  function tryInteract() {
    if (!H.state.started) return;
    var e = nearestInteract();
    if (e) e.action();
  }
  function updatePrompt() {
    if (!H.state.started || !dom.giftOverlay.classList.contains('hidden')) {
      dom.prompt.classList.add('hidden');
      return;
    }
    var e = nearestInteract();
    if (e) {
      dom.prompt.textContent = '按 E 或点击 · ' + e.label;
      dom.prompt.classList.remove('hidden');
    } else dom.prompt.classList.add('hidden');
  }

  function animate() {
    requestAnimationFrame(animate);
    var dt = Math.min(clock.getDelta(), 0.05);
    H.state.elapsed = clock.getElapsedTime();
    if (H.state.started) updatePlayer(dt, H.state.elapsed);
    updateNPC(dt, H.state.elapsed);
    updateStars(dt, H.state.elapsed);
    updateEffects(dt);
    if (H.updateSkyShow) H.updateSkyShow(dt);
    updateCamera(dt);
    updateBubble();
    updatePrompt();
    renderer.render(scene, camera);
  }

  // ---------- 事件 ----------
  function bindEvents() {
    window.addEventListener('resize', function () {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });
    window.addEventListener('keydown', function (e) {
      var k = e.key.toLowerCase();
      if (dom.album && !dom.album.classList.contains('hidden')) {
        if (k === 'arrowleft') { stepAlbum(-1); e.preventDefault(); }
        else if (k === 'arrowright') { stepAlbum(1); e.preventDefault(); }
        else if (k === 'escape') closeAlbum();
        return;
      }
      if (['w', 'a', 's', 'd', 'q', 'r', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].indexOf(k) >= 0) {
        H.keys[k] = true;
        if (k.indexOf('arrow') === 0) e.preventDefault();
      }
      if (k === 'e') tryInteract();
      if (k === 'escape') closeEgg();
    });
    window.addEventListener('keyup', function (e) { H.keys[e.key.toLowerCase()] = false; });

    if ('ontouchstart' in window || window.innerWidth < 720) {
      dom.mobile.classList.remove('hidden');
      Array.prototype.forEach.call(document.querySelectorAll('.dpad button'), function (b) {
        var k = b.getAttribute('data-key');
        b.addEventListener('pointerdown', function (e) { e.preventDefault(); H.keys[k] = true; });
        ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) {
          b.addEventListener(ev, function () { H.keys[k] = false; });
        });
      });
      dom.mobileInteract.addEventListener('click', tryInteract);
    }

    function pickAt(cx, cy) {
      var rect = renderer.domElement.getBoundingClientRect();
      var ndc = new THREE.Vector2(
        ((cx - rect.left) / rect.width) * 2 - 1,
        -((cy - rect.top) / rect.height) * 2 + 1
      );
      var ray = new THREE.Raycaster();
      ray.setFromCamera(ndc, camera);
      var hits = ray.intersectObjects(scene.children, true);
      for (var i = 0; i < hits.length; i++) {
        var o = hits[i].object;
        while (o && !o.userData.interact) o = o.parent;
        if (o && o.userData.interact) { o.userData.interact.action(); return; }
      }
    }
    renderer.domElement.addEventListener('pointerdown', function (e) {
      if (!H.state.started) return;
      pointerActive = true; pointerMoved = false;
      downPX = lastPX = e.clientX; downPY = lastPY = e.clientY;
      if (renderer.domElement.setPointerCapture) renderer.domElement.setPointerCapture(e.pointerId);
    });
    window.addEventListener('pointermove', function (e) {
      if (!pointerActive) return;
      var dx = e.clientX - lastPX, dy = e.clientY - lastPY;
      lastPX = e.clientX; lastPY = e.clientY;
      if (Math.abs(e.clientX - downPX) + Math.abs(e.clientY - downPY) > 6) pointerMoved = true;
      if (!pointerMoved) return;
      camYawTarget -= dx * 0.005;
      pendingYaw = null;
      camPitchTarget = H.clamp(camPitchTarget + dy * 0.0032, 0.12, 0.9);
    });
    window.addEventListener('pointerup', function (e) {
      if (!pointerActive) return;
      pointerActive = false;
      if (!pointerMoved && H.state.started) pickAt(downPX, downPY);
    });
    renderer.domElement.addEventListener('wheel', function (e) {
      if (!H.state.started) return;
      e.preventDefault();
      camDistTarget = H.clamp(camDistTarget + e.deltaY * 0.006, 3.0, 13);
    }, { passive: false });

    dom.startBtn.addEventListener('click', function () {
      H.config.her = dom.herName.value.trim() || '宝贝';
      H.config.him = dom.hisName.value.trim() || '小昊';
      H.config.wish = dom.wishText.value.trim() || '愿你的每一天，都像今天这样被爱包围。生日快乐！';
      dom.hudName.textContent = H.config.her;
      dom.giftName.textContent = H.config.her;
      dom.giftFrom.textContent = H.config.him;
      dom.giftWish.textContent = H.config.wish;
      dom.start.classList.add('hidden');
      dom.hud.classList.remove('hidden');
      dom.tip.classList.remove('hidden');
      H.state.started = true;
      ensureAudio();
      H.playMelody();
      H.setBubble(H.config.her + '，你回来啦！', 4.2);
      H.showToast(H.config.her + '，欢迎回家～');
    });

    dom.giftClose.addEventListener('click', function () { dom.giftOverlay.classList.add('hidden'); });
    if (dom.albumClose) dom.albumClose.addEventListener('click', closeAlbum);
    if (dom.albumX) dom.albumX.addEventListener('click', closeAlbum);
    if (dom.albumPrev) dom.albumPrev.addEventListener('click', function () { stepAlbum(-1); });
    if (dom.albumNext) dom.albumNext.addEventListener('click', function () { stepAlbum(1); });
    if (dom.album) dom.album.addEventListener('click', function (e) {
      if (e.target === dom.album) closeAlbum();
    });
    if (dom.eggClose) dom.eggClose.addEventListener('click', closeEgg);
    if (dom.eggX) dom.eggX.addEventListener('click', closeEgg);
    if (dom.eggOverlay) dom.eggOverlay.addEventListener('click', function (e) {
      if (e.target === dom.eggOverlay) closeEgg();
    });
    dom.musicBtn.addEventListener('click', function () {
      H.state.musicOn = !H.state.musicOn;
      dom.musicBtn.textContent = H.state.musicOn ? '🔊 音乐' : '🔇 静音';
      dom.musicBtn.classList.toggle('off', !H.state.musicOn);
      if (H.state.musicOn) H.playMelody();
    });
    dom.homeBtn.addEventListener('click', function () {
      if (H.clearSit) H.clearSit();
      H.state.level = 0;
      H.player.position.copy(H.findSafeSpot(-1.8, 1.1, undefined, 0));
      if (dom.levelBtn) dom.levelBtn.textContent = '⬆️ 二楼';
      H.showToast('回到客厅啦');
    });
    dom.riverBtn.addEventListener('click', function () {
      if (H.clearSit) H.clearSit();
      H.state.level = 0;
      H.player.position.copy(H.findSafeSpot(0, -13, undefined, 0));
      if (dom.levelBtn) dom.levelBtn.textContent = '⬆️ 二楼';
      H.showToast('到泰晤士河边啦 🌊');
    });
    if (dom.levelBtn) dom.levelBtn.addEventListener('click', function () {
      H.switchFloor(H.state.level ? 0 : 1);
    });
    if (dom.showBtn) dom.showBtn.addEventListener('click', function () {
      if (H.state.skyShow) {
        if (H.stopSkyShow) H.stopSkyShow();
        dom.showBtn.textContent = '🎆 生日秀';
        dom.showBtn.classList.remove('active');
        H.showToast('生日夜空秀已结束，随时可以再看一次');
        return;
      }
      if (H.clearSit) H.clearSit();
      H.state.level = 0;
      H.player.position.copy(H.findSafeSpot(0, -13, undefined, 0));
      if (dom.levelBtn) dom.levelBtn.textContent = '⬆️ 二楼';
      if (H.startSkyShow) H.startSkyShow();
      dom.showBtn.textContent = '⏹ 结束表演';
      dom.showBtn.classList.add('active');
      H.showToast('抬头看——这是为' + H.config.her + '准备的泰晤士河生日秀 🎆');
    });
  }

  // ---------- 初始化 ----------
  function init() {
    var protocolNotice = $('protocol-notice');
    if (protocolNotice && window.location.protocol === 'file:') protocolNotice.classList.remove('hidden');
    dom = {
      canvas: $('scene'), start: $('start-screen'), startBtn: $('startBtn'),
      herName: $('herName'), hisName: $('hisName'), wishText: $('wishText'),
      hud: $('hud'), hudName: $('hud-name'), tip: $('controls-tip'),
      prompt: $('prompt'), toast: $('toast'), bubble: $('bubble'),
      giftOverlay: $('gift-overlay'), giftName: $('gift-name'),
      giftFrom: $('gift-from'), giftWish: $('gift-wish'), giftClose: $('gift-close'),
      musicBtn: $('musicBtn'), homeBtn: $('homeBtn'), riverBtn: $('riverBtn'), showBtn: $('showBtn'), levelBtn: $('levelBtn'),
      mobile: $('mobile-controls'), mobileInteract: $('mobileInteract'),
      photo: $('photo-overlay'), photoName: $('photo-name'), photoImg: $('photo-img'),
      album: $('album-overlay'), albumClose: $('album-close'), albumX: $('album-x'),
      albumPrev: $('album-prev'), albumNext: $('album-next'), albumPhoto: $('album-photo'),
      albumCaption: $('album-caption'), albumCounter: $('album-counter'), albumThumbs: $('album-thumbs'),
      eggOverlay: $('egg-overlay'), eggCard: $('egg-card'), eggVisual: $('egg-visual'),
      eggTitle: $('egg-title'), eggMessage: $('egg-message'), eggClose: $('egg-close'), eggX: $('egg-x')
    };

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xb9c4c9);
    // 指数雾做空气透视：近处清晰、对岸地标随距离自然退饱和，接近 GTA 的远景层次
    scene.fog = new THREE.FogExp2(0xaeb9bd, 0.0032);
    // 伦敦阴柔的天空穹顶
    var sky = new THREE.Mesh(
      new THREE.SphereGeometry(280, 32, 20),
      new THREE.MeshBasicMaterial({ map: H.skyTexture(), side: THREE.BackSide, fog: false, depthWrite: false })
    );
    scene.add(sky);
    H.sky = sky;
    H.scene = scene;
    camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 350);
    camera.position.set(-1.8, 12, 14);
    camera.lookAt(-1.8, 1, 1);

    renderer = new THREE.WebGLRenderer({ canvas: dom.canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.90;
    clock = new THREE.Clock();

    // 冷天光 + 暖地面反照，比原来的平均灰更接近真实户外摄影
    H.hemi = new THREE.HemisphereLight(0xbccbd3, 0x655e53, 0.44);
    scene.add(H.hemi);
    var sun = new THREE.DirectionalLight(0xffe4bd, 0.84);
    sun.position.set(18, 26, 14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -30; sun.shadow.camera.right = 30;
    sun.shadow.camera.top = 30; sun.shadow.camera.bottom = -30;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.025;
    sun.shadow.camera.updateProjectionMatrix();
    scene.add(sun);
    H.sun = sun;

    // 一楼休闲区落地灯光源与实体灯罩对齐，照明范围只覆盖这一角。
    H.lampLight = new THREE.PointLight(0xffcf8a, 0.62, 5.5);
    H.lampLight.position.set(-2.15, 1.42, -4.05);
    scene.add(H.lampLight);
    var kitchenLight = new THREE.PointLight(0xfff0cc, 0.4, 10);
    kitchenLight.position.set(3.5, 2.7, 2.5);
    scene.add(kitchenLight);
    // 室内静态暖光补光：只照亮屋子，不投射阴影、不参与任何动画（避免闪烁）
    [[-3.2, 2.9, 0.2, 0.5], [3.0, 2.9, -1.0, 0.42]].forEach(function (v) {
      var fill = new THREE.PointLight(0xffd9ab, v[3], 11);
      fill.position.set(v[0], v[1], v[2]);
      scene.add(fill);
    });
    H.fireLight = new THREE.PointLight(0xff8a3d, 0, 6);
    H.fireLight.position.set(-2.65, 0.7, 1.25);
    scene.add(H.fireLight);

    H.buildWorld(scene);
    if (H.initSkyShow) H.initSkyShow(scene);
    H.applyLighting();   // 场景物件就位后，按 state 同步一次所有灯

    // 人物：出生在客厅空地，经过安全点校验，防止卡在家具里
    H.player = H.createGirl();
    var spawn = H.findSafeSpot(-1.8, 1.1);
    H.player.position.copy(spawn);
    scene.add(H.player);

    H.npc = H.createBoy();
    H.npc.position.copy(H.findSafeSpot(4.2, 3.35, NPC_RADIUS));
    scene.add(H.npc);

    bindEvents();
    animate();

    var qs = window.location.search;
    if (/[?&]autostart=1/.test(qs)) dom.startBtn.click();
    if (/[?&]outside=1/.test(qs)) { H.player.position.copy(H.findSafeSpot(0, -13)); camYaw = camYawTarget = 0; camPitch = camPitchTarget = 0.27; camDist = camDistTarget = 7.4; }
    if (/[?&]front=1/.test(qs)) { H.player.position.copy(H.findSafeSpot(0, 7.2)); camYaw = camYawTarget = 0; camPitch = camPitchTarget = 0.33; camDist = camDistTarget = 7.6; }
    var starM = qs.match(/[?&]star=(\d+)/);
    if (starM && H.stars && H.stars[parseInt(starM[1], 10) - 1]) {
      H.stars[parseInt(starM[1], 10) - 1].interact.action();
      if (/[?&]hold=1/.test(qs)) clearTimeout(H.photoTimer);
    }
    if (/[?&]gift=1/.test(qs)) H.openGift();
    if (/[?&]album=1/.test(qs)) H.openAlbum();
    var eggM = qs.match(/[?&]egg=(morning|dress|book|star|candle|music)/);
    if (eggM) H.openEgg(eggM[1], '生日彩蛋预览', '每个房间都有一份真正可以看到的生日惊喜。');
    if (/[?&]show=1/.test(qs) && dom.showBtn) dom.showBtn.click();
    if (/[?&]upstairs=1/.test(qs)) H.switchFloor(1);
    snapCamera();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else init();
})();
