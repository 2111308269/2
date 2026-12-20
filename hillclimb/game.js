/* ============================================================
 * 登山赛车 · Hill Racer —— 参考登山赛车(Hill Climb Racing)核心玩法
 * 机制：油门/刹车双踏板、悬挂物理、油量消耗、金币收集、翻滚奖励、
 *       撞头游戏结束、没油结束、车库升级、多车辆、多阶段地形
 * 纯 Canvas 实现，无第三方依赖；物理与渲染分离，可在 Node 中做无头测试
 * ============================================================ */
'use strict';

/* ---------- 常量 ---------- */
var PPM = 40;                 // 像素/米
var GRAVITY = 900;            // px/s^2
var DT = 1 / 60;
var MAX_SPEED = 1100;
var MAX_AV = 7.5;
var COIN_R = 17;
var PICK_R = 52;
var FUEL_PICKUP = 55;

/* ---------- 工具 ---------- */
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function lerp(a, b, t) { return a + (b - a) * t; }

/* ---------- 阶段配置（参考原作各关卡） ---------- */
var STAGES = [
  { id: 'countryside', name: '乡间小路', seed: 7, length: 60000, flatEnd: 500, rampLen: 14000,
    amp: [68, 46, 26, 12], freq: [1/900, 1/520, 1/210, 1/95], gravityMult: 1,
    sky: ['#87c7ee', '#d9f0fb'], ground: ['#5ea84f', '#3e7a36'], dirt: '#6b4a2b', far: '#a8d8f0' },
  { id: 'desert', name: '沙漠戈壁', seed: 23, length: 60000, flatEnd: 400, rampLen: 10000,
    amp: [90, 55, 34, 16], freq: [1/820, 1/500, 1/190, 1/85], gravityMult: 1,
    sky: ['#f6c26b', '#fbe9c4'], ground: ['#e0b06a', '#b98a44'], dirt: '#8f6a33', far: '#ecc791' },
  { id: 'arctic', name: '冰雪高原', seed: 51, length: 60000, flatEnd: 450, rampLen: 11000,
    amp: [76, 50, 32, 15], freq: [1/860, 1/510, 1/200, 1/88], gravityMult: 1, ice: true,
    sky: ['#a9c6dd', '#e8f2f8'], ground: ['#eef4f8', '#bcd4e4'], dirt: '#8fa9bd', far: '#cfe0ec' },
  { id: 'moon', name: '月球低重力', seed: 99, length: 60000, flatEnd: 350, rampLen: 12000,
    amp: [60, 85, 50, 24], freq: [1/780, 1/380, 1/180, 1/80], gravityMult: 0.42,
    sky: ['#101322', '#2a3350'], ground: ['#9a9aa8', '#6d6d7c'], dirt: '#4a4a58', far: '#39415e' },
  { id: 'volcano', name: '火山岩浆', seed: 131, length: 60000, flatEnd: 400, rampLen: 9500,
    amp: [88, 58, 38, 20], freq: [1/800, 1/470, 1/185, 1/82], gravityMult: 1,
    sky: ['#3a120c', '#c2451e'], ground: ['#5c4038', '#33241f'], dirt: '#1f1512', far: '#7a2c14' },
  { id: 'highway', name: '高速公路', seed: 202, length: 80000, flatEnd: 900, rampLen: 30000,
    amp: [26, 18, 10, 5], freq: [1/1400, 1/700, 1/330, 1/150], gravityMult: 1,
    sky: ['#7ec3f0', '#dceefb'], ground: ['#8a8f96', '#5f646b'], dirt: '#4a4e54', far: '#b9d8ec' }
];

/* 游戏版本（热更新对照用） */
var GAME_VERSION = '2.2.0';

/* ---------- 设置 ---------- */
var SETTINGS = { sfx: true, vol: 0.6, vibrate: true, particles: true, hq: true, zoom: 1 };
try {
  if (typeof localStorage !== 'undefined') {
    var _st = JSON.parse(localStorage.getItem('hr_settings') || '{}');
    for (var k in _st) SETTINGS[k] = _st[k];
  }
} catch (e) {}
function saveSettings() {
  try { localStorage.setItem('hr_settings', JSON.stringify(SETTINGS)); } catch (e) {}
}

/* ---------- 车辆配置 ---------- */
var VEHICLES = [
  { id: 'jeep', name: '吉普车', price: 0,
    wheelR: 26, wb: 96, bodyW: 120, bodyH: 26, mass: 1.15, wheelMass: 0.13,
    power: 1150, brakeF: 1500, fuelCap: 100, fuelBurn: [1.1, 2.2],
    susp: { rest: 34, k: 16, c: 1.1 }, airT: 7.5, grip: 1.0, head: [-6, -56],
    body: '#d64343', roof: '#a52f30', glass: '#a8d8f0', style: 'jeep' },
  { id: 'bike', name: '越野摩托', price: 4000,
    wheelR: 24, wb: 84, bodyW: 82, bodyH: 16, mass: 0.8, wheelMass: 0.09,
    power: 1280, brakeF: 1400, fuelCap: 70, fuelBurn: [0.9, 1.9],
    susp: { rest: 30, k: 13, c: 0.9 }, airT: 8.5, grip: 0.95, head: [-2, -44],
    body: '#3d7bd6', roof: '#2b5aa8', glass: '#a8d8f0', style: 'bike' },
  { id: 'monster', name: '大脚怪', price: 12000,
    wheelR: 42, wb: 118, bodyW: 118, bodyH: 30, mass: 1.6, wheelMass: 0.2,
    power: 1550, brakeF: 1900, fuelCap: 130, fuelBurn: [1.3, 2.6],
    susp: { rest: 44, k: 22, c: 1.5 }, airT: 6.5, grip: 1.2, head: [-10, -62],
    body: '#7b52c9', roof: '#5a3ba0', glass: '#a8d8f0', style: 'monster' },
  { id: 'sports', name: '闪电跑车', price: 8000,
    wheelR: 20, wb: 104, bodyW: 138, bodyH: 18, mass: 0.9, wheelMass: 0.1,
    power: 1750, brakeF: 2000, fuelCap: 85, fuelBurn: [1.0, 2.8],
    susp: { rest: 26, k: 19, c: 1.2 }, airT: 8.0, grip: 1.1, head: [-16, -40],
    body: '#f2b632', roof: '#d19b1f', glass: '#a8d8f0', style: 'sports' },
  { id: 'tractor', name: '拖拉机', price: 2500,
    wheelR: 34, wb: 92, bodyW: 104, bodyH: 26, mass: 1.5, wheelMass: 0.22,
    power: 1300, brakeF: 1700, fuelCap: 150, fuelBurn: [0.8, 1.5],
    susp: { rest: 38, k: 24, c: 1.6 }, airT: 5.5, grip: 1.35, head: [-14, -54],
    body: '#4caf50', roof: '#388e3c', glass: '#a8d8f0', style: 'tractor' }
];

/* ---------- 升级配置 ---------- */
var UPG = {
  engine: { name: '发动机', costs: [300, 700, 1500, 3000], desc: '提升动力' },
  tires:  { name: '轮胎',   costs: [300, 700, 1500, 3000], desc: '提升抓地力' },
  susp:   { name: '悬挂',   costs: [250, 600, 1300, 2600], desc: '悬挂更稳健' },
  fourwd: { name: '四轮驱动', costs: [800, 2000, 4500], desc: '前轮也输出动力' }
};

/* ---------- 地形 ---------- */
function buildTerrain(stage) {
  var step = 14;
  var n = Math.floor(stage.length / step) + 8;
  var ys = new Float32Array(n);
  var rnd = mulberry32(stage.seed);
  var ph = [rnd() * 6.283, rnd() * 6.283, rnd() * 6.283, rnd() * 6.283];
  var baseY = 620;
  for (var i = 0; i < n; i++) {
    var x = i * step;
    var d = clamp((x - stage.flatEnd) / stage.rampLen, 0, 1);
    var h = 0;
    for (var k = 0; k < 4; k++) {
      var w = [0.35, 0.30, 0.20, 0.15][k] + [0.65, 0.70, 0.80, 0.85][k] * d;
      h += Math.sin(x * stage.freq[k] + ph[k]) * stage.amp[k] * w;
    }
    // 起步区域完全平滑
    if (x < stage.flatEnd) h *= 0;
    ys[i] = baseY + h;
  }
  var T = {
    step: step, ys: ys, baseY: baseY, length: stage.length,
    getGroundY: function (x) {
      if (x <= 0) return ys[0];
      var fi = x / step;
      var i0 = Math.floor(fi);
      if (i0 >= n - 2) return ys[n - 1];
      var t = fi - i0;
      var a = ys[i0], b = ys[i0 + 1];
      // 余弦插值，让坡面平滑
      var tt = (1 - Math.cos(t * Math.PI)) / 2;
      return a + (b - a) * tt;
    },
    slope: function (x) {
      var y1 = this.getGroundY(x - step), y2 = this.getGroundY(x + step);
      return (y2 - y1) / (2 * step);
    },
    normal: function (x) {
      var s = this.slope(x);
      var inv = 1 / Math.sqrt(1 + s * s);
      return { x: s * inv, y: -inv };
    },
    tangent: function (x) {
      var s = this.slope(x);
      var inv = 1 / Math.sqrt(1 + s * s);
      return { x: inv, y: s * inv };
    }
  };
  return T;
}

/* ---------- 布景生成（金币/油桶） ---------- */
function placePickups(T, stage, rnd) {
  var coins = [], fuels = [];
  var x = 500;
  // 油桶：每 5500~8500px 一个
  while (x < stage.length - 1500) {
    fuels.push({ x: x, y: T.getGroundY(x) - 26, taken: false });
    x += 5500 + rnd() * 3000;
  }
  // 金币：成组沿地面轮廓分布，部分抛物线组
  x = 700;
  while (x < stage.length - 800) {
    // 贴地平行组：沿地面轮廓等高分布
    var cnt = 3 + Math.floor(rnd() * 4);
    for (var i = 0; i < cnt; i++) {
      var cx = x + i * 55;
      coins.push({ x: cx, y: T.getGroundY(cx) - 42, taken: false });
    }
    x += cnt * 55 + 260 + rnd() * 420;
  }
  return { coins: coins, fuels: fuels };
}

/* ---------- 车辆刚体 ---------- */
function makeCar(veh, ups, T) {
  var mass = veh.mass;
  var I = mass * (veh.bodyW * veh.bodyW + veh.bodyH * veh.bodyH) / 12 * 1.35;
  var startX = 200;
  var gy = T.getGroundY(startX);
  var c = {
    veh: veh, ups: ups,
    x: startX, y: gy - veh.susp.rest - veh.wheelR - veh.bodyH / 2 - 2,
    vx: 0, vy: 0, angle: 0, av: 0,
    mass: mass, I: I,
    fuel: veh.fuelCap, fuelCap: veh.fuelCap,
    wheels: [
      { lx: -veh.wb / 2, ly: veh.bodyH / 2, x: 0, y: 0, vx: 0, vy: 0, m: veh.wheelMass, spin: 0, grounded: false },
      { lx: veh.wb / 2, ly: veh.bodyH / 2, x: 0, y: 0, vx: 0, vy: 0, m: veh.wheelMass, spin: 0, grounded: false }
    ],
    airborne: false, airRot: 0, airTime: 0, flips: 0, bestFlips: 0,
    startX: startX, maxX: startX, distM: 0,
    engineMult: 1 + 0.13 * ups.engine,
    gripMult: 1 + 0.16 * ups.tires,
    suspK: veh.susp.k * (1 + 0.10 * ups.susp),
    suspC: veh.susp.c * (1 + 0.06 * ups.susp),
    suspRest: veh.susp.rest,
    fourwd: ups.fourwd > 0
  };
  var aw = localToWorld(c, c.wheels[0].lx, c.wheels[0].ly + veh.susp.rest);
  c.wheels[0].x = aw.x; c.wheels[0].y = aw.y;
  var aw2 = localToWorld(c, c.wheels[1].lx, c.wheels[1].ly + veh.susp.rest);
  c.wheels[1].x = aw2.x; c.wheels[1].y = aw2.y;
  return c;
}

function localToWorld(c, lx, ly) {
  var cos = Math.cos(c.angle), sin = Math.sin(c.angle);
  return { x: c.x + lx * cos - ly * sin, y: c.y + lx * sin + ly * cos };
}
function chassisPointVel(c, px, py) {
  var rx = px - c.x, ry = py - c.y;
  return { x: c.vx - c.av * ry, y: c.vy + c.av * rx };
}

/* ---------- 游戏主体 ---------- */
function Game(opts) {
  opts = opts || {};
  this.stageId = opts.stage || 'countryside';
  this.vehicleId = opts.vehicle || 'jeep';
  this.ups = Object.assign({ engine: 0, tires: 0, susp: 0, fourwd: 0 }, opts.upgrades || {});
  this.input = { gas: 0, brake: 0 };
  this.state = 'running';      // running | crashed | outoffuel | finished
  this.coins = 0;
  this.time = 0;
  this.speedKmh = 0;
  this.topSpeed = 0;
  this.reason = '';
  this.rnd = mulberry32((Math.random() * 1e9) | 0);
  this.stage = STAGES.filter(function (s) { return s.id === this.stageId; }, this)[0] || STAGES[0];
  this.veh = VEHICLES.filter(function (v) { return v.id === this.vehicleId; }, this)[0] || VEHICLES[0];
  this.T = buildTerrain(this.stage);
  var pk = placePickups(this.T, this.stage, this.rnd);
  this.coinList = pk.coins;
  this.fuelList = pk.fuels;
  this.car = makeCar(this.veh, this.ups, this.T);
  this.events = [];
}

Game.prototype.setInput = function (gas, brake) {
  this.input.gas = clamp(gas || 0, 0, 1);
  this.input.brake = clamp(brake || 0, 0, 1);
};

Game.prototype.grav = function () { return GRAVITY * this.stage.gravityMult; };

Game.prototype.step = function (dt) {
  if (this.state !== 'running') return;
  dt = dt || DT;
  this.time += dt;
  var c = this.car, T = this.T, veh = this.veh, st = this.stage;
  var g = this.grav();

  // 踏板缓动（模拟按压渐入）
  c._gas = lerp(c._gas || 0, this.input.gas, clamp(dt * 9, 0, 1));
  c._brk = lerp(c._brk || 0, this.input.brake, clamp(dt * 9, 0, 1));
  var hasFuel = c.fuel > 0;
  var gas = hasFuel ? c._gas : 0;
  var brk = c._brk;

  // ---- 油量 ----
  if (hasFuel) {
    c.fuel -= (veh.fuelBurn[0] + gas * veh.fuelBurn[1]) * dt;
    if (c.fuel <= 0) { c.fuel = 0; this.events.push({ type: 'fuelout' }); }
  }

  // ---- 悬挂弹簧（车架 <-> 车轮） ----
  for (var wi = 0; wi < 2; wi++) {
    var w = c.wheels[wi];
    var anch = localToWorld(c, w.lx, w.ly);
    var dx = w.x - anch.x, dy = w.y - anch.y;
    var len = Math.sqrt(dx * dx + dy * dy) || 0.0001;
    var nx = dx / len, ny = dy / len;
    var pv = chassisPointVel(c, anch.x, anch.y);
    var rv = (w.vx - pv.x) * nx + (w.vy - pv.y) * ny;
    var stretch = clamp(len - c.suspRest, -46, 46);
    var F = c.suspK * stretch + c.suspC * rv;
    F = clamp(F, -900, 900);
    // 车轮受力 -F*n
    w.vx -= nx * F / w.m * dt;
    w.vy -= ny * F / w.m * dt;
    // 车架反作用 +F*n @ anchor
    c.vx += nx * F / c.mass * dt;
    c.vy += ny * F / c.mass * dt;
    var rx = anch.x - c.x, ry = anch.y - c.y;
    c.av += (rx * (ny * F) - ry * (nx * F)) / c.I * dt;
  }

  // ---- 重力 ----
  c.vy += g * dt;
  for (var i2 = 0; i2 < 2; i2++) c.wheels[i2].vy += g * dt;

  // ---- 驱动力 / 制动 / 滚动阻力（作用于车架，接触点在车轮） ----
  for (var wi2 = 0; wi2 < 2; wi2++) {
    var w2 = c.wheels[wi2];
    var isRear = wi2 === 0;
    var driven = isRear || c.fourwd;
    var gy2 = T.getGroundY(w2.x);
    var onGround = w2.y + veh.wheelR >= gy2;
    if (onGround) {
      var tan = T.tangent(w2.x);
      var vt = c.vx * tan.x + c.vy * tan.y;
      var Fx = 0, Fy = 0;
      if (driven && gas > 0) {
        var maxT = 1.15 * c.mass * g * c.gripMult * veh.grip;
        var drive = Math.min(veh.power * c.engineMult * gas * (c.fourwd && !isRear ? 0.7 : 1), maxT);
        Fx += tan.x * drive; Fy += tan.y * drive;
      }
      if (brk > 0) {
        var bmax = Math.min(veh.brakeF * brk * (st.ice ? 0.4 : 1), 0.9 * c.mass * g * c.gripMult);
        // 制动方向：前进时减速；静止或倒车时给倒车动力（左踏板=刹车/倒车）
        var dir = vt > 2 ? -1 : 1;
        Fx += tan.x * bmax * dir; Fy += tan.y * bmax * dir;
      }
      // 滚动阻力
      var rr = 55 * (st.ice ? 0.25 : 1);
      Fx += -tan.x * clamp(vt, -1, 1) * rr;
      Fy += -tan.y * clamp(vt, -1, 1) * rr;
      c.vx += Fx / c.mass * dt;
      c.vy += Fy / c.mass * dt;
      // 驱动力作用点取重心高度附近（模拟悬挂传力，避免满油门直接后翻）
      var rx2 = w2.x - c.x, ry2 = 10;
      c.av += (rx2 * Fy - ry2 * Fx) / c.I * dt;
      // 车轮视觉转速
      w2.spin += ((gas * 26 + vt / veh.wheelR * 0.6) - w2.spin) * clamp(dt * 6, 0, 1);
    } else {
      w2.spin *= (1 - dt * 0.4);
      if (gas > 0) w2.spin += gas * 30 * dt;
    }
  }

  // ---- 空中姿态控制（登山赛车标志机制：油门后翻 / 刹车前翻） ----
  var airborne = !c.wheels[0].grounded && !c.wheels[1].grounded;
  var airK = airborne ? 1 : 0.05;
  c.av += (brk - gas) * veh.airT * airK * dt;
  // 角阻尼：落地时更快衰减摆动，空中轻微衰减
  c.av *= (1 - (airborne ? 0.25 : 3.0) * dt);
  if (airborne) {
    c.airRot += c.av * dt;
    c.airTime += dt;
  } else {
    if (c.airTime > 0.25) {
      var fl = Math.floor(Math.abs(c.airRot) / (Math.PI * 2));
      if (fl > 0) { this.coins += fl * 50; this.events.push({ type: 'flip', n: fl, x: c.x, y: c.y - 70 }); c.bestFlips += fl; }
      this.events.push({ type: 'land', air: c.airTime });
    }
    c.airRot = 0; c.airTime = 0;
  }
  for (var wi3 = 0; wi3 < 2; wi3++) c.wheels[wi3].grounded = false;

  // ---- 积分 ----
  c.vx = clamp(c.vx, -MAX_SPEED, MAX_SPEED);
  c.vy = clamp(c.vy, -MAX_SPEED, MAX_SPEED);
  c.av = clamp(c.av, -MAX_AV, MAX_AV);
  c.x += c.vx * dt; c.y += c.vy * dt;
  c.angle += c.av * dt;
  for (var wi4 = 0; wi4 < 2; wi4++) {
    var w3 = c.wheels[wi4];
    w3.vx = clamp(w3.vx, -MAX_SPEED * 1.2, MAX_SPEED * 1.2);
    w3.vy = clamp(w3.vy, -MAX_SPEED * 1.2, MAX_SPEED * 1.2);
    w3.x += w3.vx * dt; w3.y += w3.vy * dt;
  }

  // ---- 车轮与地面碰撞 ----
  for (var wi5 = 0; wi5 < 2; wi5++) {
    var w4 = c.wheels[wi5];
    var gy3 = T.getGroundY(w4.x);
    var pen = w4.y + veh.wheelR - gy3;
    if (pen > 0) {
      var nrm = T.normal(w4.x);
      var corr = pen * 0.85;
      w4.x += nrm.x * corr; w4.y += nrm.y * corr;
      var vn = w4.vx * nrm.x + w4.vy * nrm.y;
      if (vn < 0) { w4.vx -= nrm.x * vn; w4.vy -= nrm.y * vn; }
      w4.grounded = true;
    }
  }

  // ---- 车架采样点与地面碰撞（含驾驶头撞地判定） ----
  var hw = veh.bodyW / 2, hh = veh.bodyH / 2;
  var pts = [
    [-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh],
    [0, -hh], [hw * 0.55, hh], [-hw * 0.55, hh]
  ];
  var headLocal = veh.head;
  var headW = localToWorld(c, headLocal[0], headLocal[1]);
  var headGy = T.getGroundY(headW.x);
  if (headW.y >= headGy - 2) {
    this.state = 'crashed';
    this.reason = '驾驶员撞到了头！';
    this.events.push({ type: 'crash' });
    return;
  }
  for (var pi = 0; pi < pts.length; pi++) {
    var pw = localToWorld(c, pts[pi][0], pts[pi][1]);
    var pgy = T.getGroundY(pw.x);
    var ppen = pw.y - pgy;
    if (ppen > 0) {
      var nrm2 = T.normal(pw.x);
      // 位置修正（抬车）
      var lift = Math.min(ppen, 26) * 0.5;
      c.x += nrm2.x * lift; c.y += nrm2.y * lift;
      // 冲量
      var rx3 = pw.x - c.x, ry3 = pw.y - c.y;
      var vp = { x: c.vx - c.av * ry3, y: c.vy + c.av * rx3 };
      var vn2 = vp.x * nrm2.x + vp.y * nrm2.y;
      if (vn2 < 0) {
        var rn = rx3 * nrm2.y - ry3 * nrm2.x;
        var denom = 1 / c.mass + rn * rn / c.I;
        var j = -(1.05) * vn2 / denom;
        c.vx += nrm2.x * j / c.mass; c.vy += nrm2.y * j / c.mass;
        c.av += rn * j / c.I;
        // 摩擦
        var t2 = { x: -nrm2.y, y: nrm2.x };
        var vt2 = vp.x * t2.x + vp.y * t2.y;
        var rt = rx3 * t2.y - ry3 * t2.x;
        var denomT = 1 / c.mass + rt * rt / c.I;
        var jt = clamp(-vt2 / denomT, -0.6 * Math.abs(j), 0.6 * Math.abs(j));
        c.vx += t2.x * jt / c.mass; c.vy += t2.y * jt / c.mass;
        c.av += rt * jt / c.I;
      }
    }
  }

  // ---- 左边界保护 / 终点 ----
  if (c.x < 60) { c.x = 60; if (c.vx < 0) c.vx = 0; }
  if (c.x >= st.length - 200) {
    this.state = 'finished';
    this.reason = '到达终点！';
    this.events.push({ type: 'finish' });
    return;
  }

  // ---- 金币 / 油桶拾取 ----
  var i3, obj;
  for (i3 = 0; i3 < this.coinList.length; i3++) {
    obj = this.coinList[i3];
    if (!obj.taken && Math.abs(obj.x - c.x) < PICK_R && Math.abs(obj.y - c.y) < PICK_R) {
      obj.taken = true; this.coins += 10;
      this.events.push({ type: 'coin', x: obj.x, y: obj.y });
    }
  }
  for (i3 = 0; i3 < this.fuelList.length; i3++) {
    obj = this.fuelList[i3];
    if (!obj.taken && Math.abs(obj.x - c.x) < PICK_R && Math.abs(obj.y - c.y) < PICK_R) {
      obj.taken = true;
      c.fuel = Math.min(c.fuelCap, c.fuel + FUEL_PICKUP);
      this.events.push({ type: 'fuel', x: obj.x, y: obj.y });
    }
  }

  // ---- 没油判定（车停下才算结束） ----
  var spd = Math.sqrt(c.vx * c.vx + c.vy * c.vy);
  this.speedKmh = spd / PPM * 3.6;
  if (this.speedKmh > this.topSpeed) this.topSpeed = this.speedKmh;
  if (!hasFuel && spd < 18 && (c.wheels[0].grounded || c.wheels[1].grounded)) {
    this.state = 'outoffuel';
    this.reason = '没油了！';
    this.events.push({ type: 'fuelend' });
    return;
  }

  // ---- 距离统计 + 里程碑奖励（每 250m +25 金币） ----
  if (c.x > c.maxX) c.maxX = c.x;
  this.distM = (c.maxX - c.startX) / PPM;
  if (this._lastMs === undefined) this._lastMs = 0;
  if (this.distM >= this._lastMs + 250) {
    this._lastMs = Math.floor(this.distM / 250) * 250;
    this.coins += 25;
    this.events.push({ type: 'milestone', m: this._lastMs, x: c.x, y: c.y - 60 });
  }

  // NaN 保护
  if (!isFinite(c.x) || !isFinite(c.y) || !isFinite(c.angle)) {
    c.x = 200; c.y = this.T.getGroundY(200) - 60; c.vx = c.vy = c.av = 0; c.angle = 0;
  }
};

Game.prototype.takeEvents = function () {
  var e = this.events; this.events = []; return e;
};

/* ---------- 导出（Node 无头测试用） ---------- */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { Game: Game, buildTerrain: buildTerrain, STAGES: STAGES, VEHICLES: VEHICLES, UPG: UPG, PPM: PPM };
}
/* ============================================================
 * 浏览器部分 v3：渲染 / 输入 / 菜单 / 音效 / 粒子 / 暂停 / 设置 / 成就 / 统计 / 热更新
 * ============================================================ */
function bootBrowser() {
  var LS = window.localStorage;
  var save = {
    bank: parseInt(LS.getItem('hr_bank') || '0', 10) || 0,
    best: parseInt(LS.getItem('hr_best') || '0', 10) || 0,
    vehicle: LS.getItem('hr_vehicle') || 'jeep',
    stage: LS.getItem('hr_stage') || 'countryside',
    owned: JSON.parse(LS.getItem('hr_owned') || '["jeep"]'),
    ups: JSON.parse(LS.getItem('hr_ups') || '{}'),
    paint: JSON.parse(LS.getItem('hr_paint') || '{}')
  };
  function persist() {
    LS.setItem('hr_bank', '' + save.bank);
    LS.setItem('hr_best', '' + save.best);
    LS.setItem('hr_vehicle', save.vehicle);
    LS.setItem('hr_stage', save.stage);
    LS.setItem('hr_owned', JSON.stringify(save.owned));
    LS.setItem('hr_ups', JSON.stringify(save.ups));
    LS.setItem('hr_paint', JSON.stringify(save.paint));
  }

  /* 车漆 */
  var PAINTS = {
    jeep:    ['#d64343', '#2d6cdf', '#3bb273', '#f2b632'],
    bike:    ['#3d7bd6', '#d64343', '#2f3542', '#3bb273'],
    monster: ['#7b52c9', '#d64343', '#e58e26', '#2d6cdf'],
    sports:  ['#f2b632', '#d64343', '#2f3542', '#e8f2f8'],
    tractor: ['#4caf50', '#d64343', '#2d6cdf', '#f2b632']
  };
  function paintOf(vid) {
    var arr = PAINTS[vid] || PAINTS.jeep;
    var i = save.paint[vid] || 0;
    return arr[i % arr.length];
  }

  var DEFAULT_HOT_URL = 'https://raw.githubusercontent.com/2111308269/2/main/hillclimb';

  /* 统计 / 成就 / 签到 */
  var stats = JSON.parse(LS.getItem('hr_stats') || '{}');
  var STAT_DEF = { runs: 0, bestDist: 0, distTotal: 0, coinsTotal: 0, flipsTotal: 0, topSpeed: 0, fuelTotal: 0 };
  for (var sk in STAT_DEF) if (stats[sk] === undefined) stats[sk] = STAT_DEF[sk];
  try { stats.stagesVisited = JSON.parse(LS.getItem('hr_stages') || '[]').length; } catch (e) { stats.stagesVisited = 0; }
  var achList = JSON.parse(LS.getItem('hr_ach') || '[]');
  var ACHS = [
    { id: 'd500',   name: '登山新手', desc: '单局跑出 500 m',        test: function () { return stats.bestDist >= 500; } },
    { id: 'd1000',  name: '山路老手', desc: '单局跑出 1000 m',       test: function () { return stats.bestDist >= 1000; } },
    { id: 'd2000',  name: '登峰造极', desc: '单局跑出 2000 m',       test: function () { return stats.bestDist >= 2000; } },
    { id: 'flip3',  name: '空中飞人', desc: '累计翻滚 3 次',         test: function () { return stats.flipsTotal >= 3; } },
    { id: 'c1000',  name: '小富翁',   desc: '累计获得 1000 金币',    test: function () { return stats.coinsTotal >= 1000; } },
    { id: 'fast90', name: '极速传说', desc: '时速突破 90 km/h',      test: function () { return stats.topSpeed >= 90; } },
    { id: 'allveh', name: '车队大亨', desc: '拥有全部车辆',          test: function () { return save.owned.length >= VEHICLES.length; } },
    { id: 'allstg', name: '环球旅行', desc: '跑遍全部阶段',          test: function () { return stats.stagesVisited >= STAGES.length; } }
  ];
  function grantAch() {
    var newly = [];
    for (var i = 0; i < ACHS.length; i++) {
      var a = ACHS[i];
      if (achList.indexOf(a.id) < 0 && a.test()) { achList.push(a.id); newly.push(a.name); }
    }
    if (newly.length) {
      LS.setItem('hr_ach', JSON.stringify(achList));
      toast('🏅 成就解锁：' + newly.join('、'));
    }
  }
  function dailyCheck() {
    var today = new Date().toDateString();
    if (LS.getItem('hr_daily') !== today) {
      LS.setItem('hr_daily', today);
      save.bank += 100; persist();
      setTimeout(function () { toast('📅 每日签到 +100 🪙'); }, 600);
    }
  }

  /* ---------- DOM / 画布（DPR 高清 + 横竖屏自适应） ---------- */
  var cv = document.getElementById('cv');
  var ctx = cv.getContext('2d');
  var hudEl = document.getElementById('hud');
  var menuEl = document.getElementById('menu');
  var overEl = document.getElementById('over');
  var pauseEl = document.getElementById('pause');
  var toastEl = document.getElementById('toast');
  var W = 0, H = 0, DPR = 1;
  function resize() {
    DPR = SETTINGS.hq ? Math.min(2, window.devicePixelRatio || 1) : 1;
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();
  var isPortrait = function () { return H > W; };

  function toast(msg, ms) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { toastEl.classList.remove('show'); }, ms || 2200);
  }

  /* ---------- 音效系统 ---------- */
  var AudioSys = {
    ac: null, engOsc: null, engGain: null,
    ensure: function () {
      if (this.ac || !SETTINGS.sfx) return this.ac;
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        this.ac = new AC();
        this.engOsc = this.ac.createOscillator();
        this.engOsc.type = 'sawtooth';
        var fl = this.ac.createBiquadFilter();
        fl.type = 'lowpass';
        fl.frequency.value = 420;
        this.engGain = this.ac.createGain();
        this.engGain.gain.value = 0;
        this.engOsc.connect(fl); fl.connect(this.engGain); this.engGain.connect(this.ac.destination);
        this.engOsc.start();
      } catch (e) { this.ac = null; }
      return this.ac;
    },
    engine: function (kmh, throttle, airborne) {
      if (!this.ac || !SETTINGS.sfx) return;
      var f = 46 + kmh * 2.0 + (throttle || 0) * 26 + (airborne ? 60 : 0);
      this.engOsc.frequency.setTargetAtTime(Math.min(340, f), this.ac.currentTime, 0.08);
      this.engGain.gain.setTargetAtTime((0.02 + (throttle || 0) * 0.05) * SETTINGS.vol, this.ac.currentTime, 0.1);
    },
    engineOff: function () {
      if (this.ac && this.engGain) this.engGain.gain.setTargetAtTime(0, this.ac.currentTime, 0.15);
    },
    blip: function (freq, dur, type, vol, slide) {
      if (!this.ac || !SETTINGS.sfx) return;
      try {
        var o = this.ac.createOscillator(), g = this.ac.createGain();
        o.type = type || 'square';
        o.frequency.value = freq;
        if (slide) o.frequency.exponentialRampToValueAtTime(slide, this.ac.currentTime + dur);
        g.gain.value = (vol || 0.08) * SETTINGS.vol;
        g.gain.exponentialRampToValueAtTime(0.001, this.ac.currentTime + dur);
        o.connect(g); g.connect(this.ac.destination);
        o.start(); o.stop(this.ac.currentTime + dur + 0.02);
      } catch (e) {}
    },
    crash: function () {
      if (!this.ac || !SETTINGS.sfx) return;
      try {
        var n = this.ac.sampleRate * 0.35, buf = this.ac.createBuffer(1, n, this.ac.sampleRate);
        var d = buf.getChannelData(0);
        for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
        var src = this.ac.createBufferSource(), g = this.ac.createGain();
        src.buffer = buf; g.gain.value = 0.22 * SETTINGS.vol;
        src.connect(g); g.connect(this.ac.destination); src.start();
      } catch (e) {}
    },
    resume: function () { if (this.ac && this.ac.state === 'suspended') this.ac.resume(); }
  };
  function vibrate(ms) {
    if (SETTINGS.vibrate && navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) {} }
  }

  /* ---------- 粒子与漂浮文字 ---------- */
  var parts = [], floats = [];
  function spawnPart(x, y, vx, vy, life, color, size) {
    if (!SETTINGS.particles || parts.length > 220) return;
    parts.push({ x: x, y: y, vx: vx, vy: vy, life: life, max: life, color: color, size: size });
  }
  function burst(x, y, color, n, spd) {
    if (!SETTINGS.particles) return;
    for (var i = 0; i < n; i++) {
      var a = Math.random() * 6.283, v = (0.3 + Math.random()) * (spd || 160);
      spawnPart(x, y, Math.cos(a) * v, Math.sin(a) * v - 60, 0.5 + Math.random() * 0.4, color, 3 + Math.random() * 4);
    }
  }
  function addFloat(x, y, txt, color) {
    floats.push({ x: x, y: y, txt: txt, color: color || '#fff', life: 1.4, max: 1.4 });
  }

  /* ---------- 游戏状态 ---------- */
  var game = null;
  var scene = 'menu';
  var upgradeVid = null;
  var settingsFrom = 'menu';
  var input = { gas: 0, brake: 0 };
  var cam = { x: 0, y: 0 };
  var clouds = [];
  (function () {
    var r = mulberry32(1234);
    for (var i = 0; i < 40; i++) clouds.push({ x: r() * 90000, y: 80 + r() * 180, s: 0.6 + r() * 1.4 });
  })();

  function vehById(id) { for (var i = 0; i < VEHICLES.length; i++) if (VEHICLES[i].id === id) return VEHICLES[i]; return VEHICLES[0]; }
  function stageById(id) { for (var i = 0; i < STAGES.length; i++) if (STAGES[i].id === id) return STAGES[i]; return STAGES[0]; }

  /* ---------- HUD ---------- */
  hudEl.innerHTML =
    '<div id="topbar">' +
      '<div id="statDist" class="stat"><span class="ico">📏</span><b>0 m</b></div>' +
      '<div id="statSpeed" class="stat"><span class="ico">⚡</span><b>0 km/h</b></div>' +
      '<div id="statCoin" class="stat"><span class="ico">🪙</span><b>0</b></div>' +
      '<div id="statBest" class="stat"><span class="ico">🏆</span><b>0 m</b></div>' +
      '<button id="btnPause">⏸</button>' +
    '</div>' +
    '<div id="fuelWrap"><div id="fuelBar"></div><span id="fuelIco">⛽</span></div>' +
    '<div id="pedals">' +
      '<div id="pedBrake" class="ped"><span>🛑</span><i>刹车</i></div>' +
      '<div id="pedGas" class="ped"><span>⛽</span><i>油门</i></div>' +
    '</div>' +
    '<div id="rotateHint">📱 横屏体验更佳</div>';

  function updateHud() {
    if (!game) return;
    document.querySelector('#statDist b').textContent = Math.floor(game.distM) + ' m';
    document.querySelector('#statSpeed b').textContent = Math.round(game.speedKmh) + ' km/h';
    document.querySelector('#statCoin b').textContent = game.coins;
    document.querySelector('#statBest b').textContent = save.best + ' m';
    var f = game.car.fuel / game.car.fuelCap;
    var bar = document.getElementById('fuelBar');
    bar.style.width = Math.max(0, f * 100) + '%';
    bar.style.background = f > 0.35 ? '#3dd97a' : (f > 0.15 ? '#f7b731' : '#e55039');
  }

  /* ---------- 渲染 ---------- */
  var VW = 0, VH = 0;
  function drawSky(st, t) {
    var gr = ctx.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, st.sky[0]); gr.addColorStop(1, st.sky[1]);
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, W, H);
    var sunR = Math.min(46, Math.min(W, H) * 0.05);
    ctx.fillStyle = st.id === 'moon' ? '#e8e8ff' : '#ffd76e';
    ctx.beginPath(); ctx.arc(W * 0.82, H * 0.16, sunR, 0, 6.283); ctx.fill();
    if (st.id === 'volcano') {
      ctx.fillStyle = 'rgba(200,80,30,0.10)';
      for (var v = 0; v < 6; v++) {
        var vx = ((t * 12 + v * 210) % (W + 200)) - 100;
        ctx.beginPath(); ctx.arc(vx, H * 0.3 + Math.sin(t + v) * 30, 22, 0, 6.283); ctx.fill();
      }
    }
  }
  function drawClouds(st, camX, camY) {
    ctx.fillStyle = st.id === 'moon' ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.75)';
    for (var i = 0; i < clouds.length; i++) {
      var cl = clouds[i];
      var sx = cl.x - camX * 0.25;
      sx = ((sx % 90000) + 90000) % 90000;
      if (sx > -160 && sx < VW + 160) {
        var sy = cl.y * (VH / 720) - camY * 0.1;
        ctx.beginPath();
        ctx.ellipse(sx, sy, 52 * cl.s, 20 * cl.s, 0, 0, 6.283);
        ctx.ellipse(sx + 34 * cl.s, sy - 8 * cl.s, 36 * cl.s, 16 * cl.s, 0, 0, 6.283);
        ctx.ellipse(sx - 30 * cl.s, sy - 4 * cl.s, 30 * cl.s, 14 * cl.s, 0, 0, 6.283);
        ctx.fill();
      }
    }
  }
  function shade(hex, amt) {
    var n = parseInt(hex.slice(1), 16);
    var r = clamp((n >> 16) + amt, 0, 255), g = clamp(((n >> 8) & 255) + amt, 0, 255), b = clamp((n & 255) + amt, 0, 255);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }
  function drawFarHills(camX, camY, par, baseH, amp, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, VH);
    for (var x = 0; x <= VW; x += 16) {
      var wx = (x + camX * par);
      var y = baseH - camY * par * 0.4 + Math.sin(wx / 260) * amp + Math.sin(wx / 97) * amp * 0.4;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(VW, VH);
    ctx.closePath();
    ctx.fill();
  }
  function drawTerrain(T, st, camX, camY) {
    var g2 = ctx.createLinearGradient(0, 0, 0, VH);
    g2.addColorStop(0, st.ground[0]); g2.addColorStop(1, st.ground[1]);
    ctx.fillStyle = g2;
    ctx.beginPath();
    ctx.moveTo(0, VH);
    var stepPx = 8;
    for (var x = 0; x <= VW; x += stepPx) ctx.lineTo(x, T.getGroundY(x + camX) - camY);
    ctx.lineTo(VW, VH);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (var x2 = 0; x2 <= VW; x2 += stepPx) {
      var y2 = T.getGroundY(x2 + camX) - camY;
      if (x2 === 0) ctx.moveTo(x2, y2); else ctx.lineTo(x2, y2);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (var x3 = 0; x3 <= VW; x3 += 42) {
      var gy = T.getGroundY(x3 + camX) - camY;
      ctx.moveTo(x3, gy); ctx.lineTo(x3 + 6, gy - 7);
    }
    ctx.stroke();
  }
  function drawFlags(T, camX, camY) {
    // 每 250m 一面里程旗 + 终点旗
    var mStart = Math.max(1, Math.floor((camX - 200) / (250 * PPM)));
    var mEnd = mStart + Math.ceil(VW / (250 * PPM)) + 2;
    for (var m = mStart; m <= mEnd; m++) {
      var fx = 200 + m * 250 * PPM;
      if (fx - camX < -60 || fx - camX > VW + 60) continue;
      var gy = T.getGroundY(fx) - camY;
      ctx.strokeStyle = '#5a4634';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(fx - camX, gy); ctx.lineTo(fx - camX, gy - 52); ctx.stroke();
      for (var r2 = 0; r2 < 2; r2++)
        for (var cc = 0; cc < 4; cc++) {
          ctx.fillStyle = (r2 + cc) % 2 ? '#fff' : '#222';
          ctx.fillRect(fx - camX + cc * 9, gy - 52 + r2 * 9, 9, 9);
        }
      ctx.fillStyle = 'rgba(255,255,255,.8)';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(m * 250 + 'm', fx - camX, gy - 56);
    }
    var fxEnd = T.length - 200;
    if (fxEnd - camX > -80 && fxEnd - camX < VW + 80) {
      var gy2 = T.getGroundY(fxEnd) - camY;
      ctx.strokeStyle = '#5a4634';
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(fxEnd - camX, gy2); ctx.lineTo(fxEnd - camX, gy2 - 78); ctx.stroke();
      for (var r3 = 0; r3 < 3; r3++)
        for (var c3 = 0; c3 < 5; c3++) {
          ctx.fillStyle = (r3 + c3) % 2 ? '#fff' : '#111';
          ctx.fillRect(fxEnd - camX + c3 * 11, gy2 - 78 + r3 * 11, 11, 11);
        }
      ctx.fillStyle = '#3dd97a';
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('终点', fxEnd - camX, gy2 - 86);
    }
  }
  function drawCoins(list, camX, camY, t) {
    for (var i = 0; i < list.length; i++) {
      var o = list[i];
      if (o.taken) continue;
      var sx = o.x - camX, sy = o.y - camY;
      if (sx < -40 || sx > VW + 40) continue;
      var wob = Math.sin(t * 4 + i) * 3;
      ctx.fillStyle = '#f7c948';
      ctx.strokeStyle = '#b8860b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(sx, sy + wob, COIN_R, 0, 6.283);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#a67c00';
      ctx.font = 'bold 18px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('$', sx, sy + wob + 1);
    }
  }
  function drawFuels(list, camX, camY) {
    for (var i = 0; i < list.length; i++) {
      var o = list[i];
      if (o.taken) continue;
      var sx = o.x - camX, sy = o.y - camY;
      if (sx < -40 || sx > VW + 40) continue;
      ctx.fillStyle = '#d64541';
      ctx.fillRect(sx - 14, sy - 18, 28, 34);
      ctx.fillStyle = '#8f2b28';
      ctx.fillRect(sx - 5, sy - 24, 10, 7);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('⛽', sx, sy + 1);
    }
  }
  function drawParticles(camX, camY) {
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      ctx.globalAlpha = Math.max(0, p.life / p.max) * 0.9;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x - camX, p.y - camY, p.size, 0, 6.283);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  function drawFloats(camX, camY) {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 20px sans-serif';
    for (var i = 0; i < floats.length; i++) {
      var f = floats[i];
      ctx.globalAlpha = Math.max(0, Math.min(1, f.life / f.max));
      ctx.fillStyle = f.color;
      ctx.fillText(f.txt, f.x - camX, f.y - camY);
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- 车辆绘制 v3（按车型重绘，比例像真车） ---------- */
  function drawWheel(w, R, camX, camY) {
    var sx = w.x - camX, sy = w.y - camY;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(w.spin);
    ctx.fillStyle = '#1a1c21';
    ctx.beginPath(); ctx.arc(0, 0, R, 0, 6.283); ctx.fill();
    ctx.strokeStyle = '#2e3138';
    ctx.lineWidth = Math.max(2.5, R * 0.1);
    for (var i = 0; i < 10; i++) {
      var a = i / 10 * 6.283;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (R * 0.74), Math.sin(a) * (R * 0.74));
      ctx.lineTo(Math.cos(a) * R, Math.sin(a) * R);
      ctx.stroke();
    }
    ctx.fillStyle = '#b9bdc6';
    ctx.beginPath(); ctx.arc(0, 0, R * 0.4, 0, 6.283); ctx.fill();
    ctx.strokeStyle = '#82878f';
    ctx.lineWidth = 2.5;
    for (var s2 = 0; s2 < 5; s2++) {
      var a2 = s2 / 5 * 6.283;
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a2) * R * 0.38, Math.sin(a2) * R * 0.38);
      ctx.stroke();
    }
    ctx.fillStyle = '#767b84';
    ctx.beginPath(); ctx.arc(0, 0, R * 0.13, 0, 6.283); ctx.fill();
    ctx.restore();
  }
  function drawDriver(headX, headY, helmetColor) {
    // 肩膀与脖子（位于座舱内）
    ctx.fillStyle = '#39445c';
    ctx.beginPath();
    ctx.ellipse(headX - 2, headY + 15, 12, 8, 0, 0, 6.283);
    ctx.fill();
    ctx.fillStyle = '#e8a15d';
    ctx.fillRect(headX - 4, headY + 2, 8, 12);
    // 头部
    ctx.beginPath();
    ctx.arc(headX, headY, 10, 0, 6.283);
    ctx.fill();
    // 头盔
    ctx.fillStyle = helmetColor;
    ctx.beginPath();
    ctx.arc(headX, headY, 11.5, Math.PI * 0.92, Math.PI * 2.0);
    ctx.fill();
    ctx.fillRect(headX - 11.5, headY - 3.5, 23, 3.5);
    // 护目镜
    ctx.fillStyle = '#2f3542';
    ctx.fillRect(headX + 1, headY - 3, 9.5, 4.5);
  }

  /* 轮拱：细弧线盖在轮胎上方，不再用实心半圆 */
  function drawFender(w, R, color, angle) {
    ctx.save();
    ctx.translate(w.x - cam.x, w.y - cam.y);
    ctx.rotate(angle);
    ctx.strokeStyle = color;
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, R + 5, Math.PI * 1.04, Math.PI * 1.96);
    ctx.stroke();
    ctx.restore();
  }

  function drawBumpers(hw, hh, darkC) {
    ctx.fillStyle = darkC;
    roundRect(hw - 6, hh - 4, 12, 9, 3); ctx.fill();
    roundRect(-hw - 6, hh - 4, 12, 9, 3); ctx.fill();
  }

  function drawCar(game, t) {
    var c = game.car, veh = game.veh;
    var camX = cam.x, camY = cam.y;
    var hw = veh.bodyW / 2, hh = veh.bodyH / 2;
    var cx = c.x - camX, cy = c.y - camY;
    var style = veh.style || 'jeep';
    var bodyC = paintOf(veh.id);
    var darkC = shade(bodyC, -45);
    var lightC = shade(bodyC, 35);
    var headX = veh.head[0], headY = veh.head[1];

    // 悬挂杆（最底层）
    ctx.strokeStyle = '#3c4048';
    ctx.lineWidth = 6;
    for (var i = 0; i < 2; i++) {
      var anch = localToWorld(c, c.wheels[i].lx, c.wheels[i].ly);
      ctx.beginPath();
      ctx.moveTo(anch.x - camX, anch.y - camY);
      ctx.lineTo(c.wheels[i].x - camX, c.wheels[i].y - camY);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(c.angle);

    if (style === 'bike') {
      /* ---------- 越野摩托 ---------- */
      // 后摇臂 + 前叉
      ctx.strokeStyle = '#3c4048'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(-hw * 0.25, hh + 2); ctx.lineTo(-hw, hh + veh.susp.rest); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(hw * 0.45, -hh - 10); ctx.lineTo(hw, hh + veh.susp.rest); ctx.stroke();
      // 发动机
      ctx.fillStyle = '#4a4f59';
      roundRect(-hw * 0.25, -hh - 2, hw * 0.62, hh + 16, 5); ctx.fill();
      ctx.fillStyle = '#2f333a';
      roundRect(-hw * 0.05, -hh + 2, hw * 0.3, hh + 8, 3); ctx.fill();
      // 油箱
      ctx.fillStyle = bodyC;
      roundRect(-hw * 0.28, -hh - 18, hw * 0.7, 14, 7); ctx.fill();
      ctx.fillStyle = lightC;
      roundRect(-hw * 0.2, -hh - 16, hw * 0.35, 4, 2); ctx.fill();
      // 座垫
      ctx.fillStyle = '#2b2e35';
      roundRect(-hw * 0.82, -hh - 16, hw * 0.55, 9, 4); ctx.fill();
      // 车把 + 前灯
      ctx.strokeStyle = '#3c4048'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(hw * 0.45, -hh - 10); ctx.lineTo(hw * 0.62, -hh - 30); ctx.stroke();
      ctx.fillStyle = '#2f3542';
      roundRect(hw * 0.55, -hh - 35, 12, 7, 3); ctx.fill();
      ctx.fillStyle = '#ffe17d';
      ctx.beginPath(); ctx.arc(hw * 0.68, -hh - 18, 6, 0, 6.283); ctx.fill();
      // 排气管
      ctx.strokeStyle = '#7d838c'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(-hw * 0.1, hh + 8); ctx.lineTo(-hw * 0.95, hh + 4); ctx.stroke();
      // 骑手：腿 + 身体 + 手臂
      ctx.strokeStyle = '#39445c'; ctx.lineWidth = 9;
      ctx.beginPath(); ctx.moveTo(-hw * 0.15, -hh - 10); ctx.lineTo(headX + 2, headY + 14); ctx.stroke();
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(-hw * 0.1, -hh - 8); ctx.lineTo(hw * 0.1, hh + 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(headX + 6, headY + 14); ctx.lineTo(hw * 0.55, -hh - 26); ctx.stroke();
      drawDriver(headX, headY, bodyC);
    } else if (style === 'sports') {
      /* ---------- 闪电跑车 ---------- */
      // 尾翼
      ctx.fillStyle = darkC;
      ctx.fillRect(-hw - 6, -hh - 18, 5, 14);
      ctx.fillRect(-hw + 4, -hh - 18, 5, 12);
      roundRect(-hw - 10, -hh - 22, 20, 5, 2); ctx.fill();
      // 楔形车身
      ctx.fillStyle = bodyC;
      ctx.beginPath();
      ctx.moveTo(-hw, hh);
      ctx.lineTo(-hw, -hh + 1);
      ctx.lineTo(-hw * 0.55, -hh - 4);
      ctx.lineTo(hw * 0.12, -hh - 4);
      ctx.lineTo(hw * 0.62, -hh + 4);
      ctx.lineTo(hw, -hh + 8);
      ctx.lineTo(hw, hh);
      ctx.closePath(); ctx.fill();
      // 座舱
      ctx.beginPath();
      ctx.moveTo(-hw * 0.32, -hh - 4);
      ctx.lineTo(-hw * 0.14, -hh - 22);
      ctx.lineTo(hw * 0.14, -hh - 22);
      ctx.lineTo(hw * 0.38, -hh - 4);
      ctx.closePath(); ctx.fill();
      // 车窗
      ctx.fillStyle = '#a8d8f0';
      ctx.beginPath();
      ctx.moveTo(-hw * 0.24, -hh - 7);
      ctx.lineTo(-hw * 0.1, -hh - 19);
      ctx.lineTo(hw * 0.02, -hh - 19);
      ctx.lineTo(hw * 0.02, -hh - 7);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(hw * 0.08, -hh - 7);
      ctx.lineTo(hw * 0.08, -hh - 19);
      ctx.lineTo(hw * 0.16, -hh - 19);
      ctx.lineTo(hw * 0.3, -hh - 7);
      ctx.closePath(); ctx.fill();
      // 侧进气口 + 门线
      ctx.fillStyle = darkC;
      roundRect(-hw * 0.12, -hh + 2, hw * 0.28, 8, 3); ctx.fill();
      ctx.strokeStyle = darkC; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-hw * 0.02, -hh - 4); ctx.lineTo(-hw * 0.02, hh - 2); ctx.stroke();
      // 灯
      ctx.fillStyle = '#ffe17d';
      roundRect(hw - 8, -hh + 9, 9, 6, 2); ctx.fill();
      ctx.fillStyle = '#e55039';
      roundRect(-hw, -hh + 6, 6, 6, 2); ctx.fill();
      drawBumpers(hw, hh, darkC);
      drawDriver(headX, headY, bodyC);
    } else if (style === 'tractor') {
      /* ---------- 拖拉机 ---------- */
      // 车架
      ctx.fillStyle = bodyC;
      roundRect(-hw, -hh - 2, veh.bodyW, hh + 10, 4); ctx.fill();
      // 引擎罩
      ctx.fillStyle = darkC;
      roundRect(hw * 0.05, -hh - 14, hw * 0.95, 20, 4); ctx.fill();
      ctx.fillStyle = bodyC;
      roundRect(hw * 0.08, -hh - 12, hw * 0.88, 15, 3); ctx.fill();
      // 前格栅
      ctx.fillStyle = '#2f333a';
      for (var gi = 0; gi < 4; gi++) ctx.fillRect(hw * 0.55 + gi * 6, -hh - 10, 3, 11);
      // 驾驶棚
      ctx.fillStyle = bodyC;
      roundRect(-hw * 0.8, -hh - 34, hw * 0.6, 38, 4); ctx.fill();
      ctx.fillStyle = '#a8d8f0';
      roundRect(-hw * 0.72, -hh - 28, hw * 0.44, 20, 3); ctx.fill();
      ctx.strokeStyle = darkC; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-hw * 0.5, -hh - 28); ctx.lineTo(-hw * 0.5, -hh - 8); ctx.stroke();
      // 烟囱
      ctx.fillStyle = '#3c4048';
      ctx.fillRect(hw * 0.22, -hh - 34, 7, 24);
      ctx.fillStyle = '#8a8f99';
      ctx.fillRect(hw * 0.19, -hh - 37, 13, 5);
      // 车灯 + 保险杠
      ctx.fillStyle = '#ffe17d';
      ctx.beginPath(); ctx.arc(hw - 4, -hh - 2, 5, 0, 6.283); ctx.fill();
      drawBumpers(hw, hh, '#3c4048');
      drawDriver(headX, headY, bodyC);
    } else if (style === 'monster') {
      /* ---------- 大脚怪皮卡 ---------- */
      // 底盘
      ctx.fillStyle = bodyC;
      roundRect(-hw, -hh, veh.bodyW, hh + 10, 5); ctx.fill();
      // 货斗
      ctx.fillStyle = darkC;
      roundRect(hw * 0.08, -hh - 14, hw * 0.92, 20, 4); ctx.fill();
      ctx.fillStyle = bodyC;
      roundRect(hw * 0.12, -hh - 12, hw * 0.82, 6, 2); ctx.fill();
      // 驾驶室
      ctx.fillStyle = bodyC;
      roundRect(-hw * 0.78, -hh - 38, hw * 0.74, 42, 6); ctx.fill();
      // 车窗
      ctx.fillStyle = '#a8d8f0';
      roundRect(-hw * 0.7, -hh - 32, hw * 0.3, 22, 4); ctx.fill();
      roundRect(-hw * 0.34, -hh - 32, hw * 0.22, 22, 4); ctx.fill();
      ctx.strokeStyle = darkC; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-hw * 0.38, -hh - 32); ctx.lineTo(-hw * 0.38, -hh - 10); ctx.stroke();
      // 车顶灯条
      ctx.fillStyle = '#2f3542';
      roundRect(-hw * 0.72, -hh - 46, hw * 0.6, 8, 3); ctx.fill();
      ctx.fillStyle = '#fff7cc';
      for (var li = 0; li < 4; li++) ctx.fillRect(-hw * 0.68 + li * 14, -hh - 45, 9, 5);
      // 灯 + 保险杠
      ctx.fillStyle = '#ffe17d';
      roundRect(hw - 8, -hh + 1, 9, 7, 2); ctx.fill();
      drawBumpers(hw, hh, '#3c4048');
      drawDriver(headX, headY, bodyC);
    } else {
      /* ---------- 吉普车 ---------- */
      // 后备胎
      ctx.fillStyle = '#1d1f24';
      ctx.beginPath(); ctx.arc(-hw - 7, -hh + 6, 12, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#b9bdc6';
      ctx.beginPath(); ctx.arc(-hw - 7, -hh + 6, 4.5, 0, 6.283); ctx.fill();
      // 车体
      ctx.fillStyle = bodyC;
      roundRect(-hw, -hh - 2, veh.bodyW, hh + 12, 6); ctx.fill();
      // 引擎盖（前部略低）
      ctx.fillStyle = lightC;
      roundRect(hw * 0.18, -hh - 4, hw * 0.8, 7, 3); ctx.fill();
      // 座舱：后部斜背 + 前挡风倾斜
      ctx.fillStyle = bodyC;
      ctx.beginPath();
      ctx.moveTo(-hw * 0.56, -hh);
      ctx.lineTo(-hw * 0.46, -hh - 30);
      ctx.lineTo(hw * 0.16, -hh - 30);
      ctx.lineTo(hw * 0.32, -hh);
      ctx.closePath(); ctx.fill();
      // 车窗（后窗 + 前窗）
      ctx.fillStyle = '#a8d8f0';
      ctx.beginPath();
      ctx.moveTo(-hw * 0.44, -hh - 5);
      ctx.lineTo(-hw * 0.38, -hh - 26);
      ctx.lineTo(-hw * 0.06, -hh - 26);
      ctx.lineTo(-hw * 0.06, -hh - 5);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(hw * 0.02, -hh - 5);
      ctx.lineTo(hw * 0.02, -hh - 26);
      ctx.lineTo(hw * 0.1, -hh - 26);
      ctx.lineTo(hw * 0.24, -hh - 5);
      ctx.closePath(); ctx.fill();
      // 窗框 / 门线 / 把手
      ctx.strokeStyle = darkC; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-hw * 0.04, -hh - 28); ctx.lineTo(-hw * 0.04, -hh); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-hw * 0.04, -hh); ctx.lineTo(-hw * 0.04, hh + 6); ctx.stroke();
      ctx.fillStyle = darkC;
      roundRect(-hw * 0.3, -hh + 4, 10, 4, 2); ctx.fill();
      // 前格栅 + 车灯
      ctx.fillStyle = '#2f333a';
      roundRect(hw - 4, -hh + 2, 5, 10, 2); ctx.fill();
      ctx.fillStyle = '#ffe17d';
      ctx.beginPath(); ctx.arc(hw - 6, -hh - 3, 5, 0, 6.283); ctx.fill();
      // 尾灯
      ctx.fillStyle = '#e55039';
      roundRect(-hw, -hh + 2, 5, 6, 2); ctx.fill();
      // 侧踏板
      ctx.fillStyle = '#5b6068';
      roundRect(-hw * 0.45, hh + 8, hw * 0.9, 4, 2); ctx.fill();
      drawBumpers(hw, hh, '#3c4048');
      drawDriver(headX, headY, bodyC);
    }
    ctx.restore();

    // 车轮（最后画，保证不被车体遮挡）
    drawWheel(c.wheels[0], veh.wheelR, camX, camY);
    drawWheel(c.wheels[1], veh.wheelR, camX, camY);
    // 轮拱细弧线（摩托除外）
    if (style !== 'bike') {
      drawFender(c.wheels[0], veh.wheelR, darkC, c.angle);
      drawFender(c.wheels[1], veh.wheelR, darkC, c.angle);
    }
  }
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function render(t) {
    var st = game ? stageById(game.stageId) : stageById(save.stage);
    var z = SETTINGS.zoom || 1;
    VW = W / z; VH = H / z;
    drawSky(st, t);
    if (game) {
      var c = game.car;
      cam.x = c.x - VW * (isPortrait() ? 0.5 : 0.38);
      cam.y = c.y - VH * (isPortrait() ? 0.62 : 0.55);
      cam.x = Math.max(0, cam.x);
    } else {
      cam.x = 0; cam.y = 0;
    }
    ctx.save();
    if (z !== 1) {
      ctx.translate(W / 2, H / 2);
      ctx.scale(z, z);
      ctx.translate(-W / 2, -H / 2);
    }
    drawClouds(st, cam.x, cam.y);
    drawFarHills(cam.x, cam.y, 0.35, VH * 0.62, 160 * (VH / 720), st.far);
    drawFarHills(cam.x + 3000, cam.y, 0.55, VH * 0.72, 110 * (VH / 720), st.id === 'moon' ? '#4a5470' : shade(st.far, -18));
    if (!game) { ctx.restore(); return; }
    var T = game.T;
    drawTerrain(T, st, cam.x, cam.y);
    drawFlags(T, cam.x, cam.y);
    drawCoins(game.coinList, cam.x, cam.y, t);
    drawFuels(game.fuelList, cam.x, cam.y);
    drawParticles(cam.x, cam.y);
    drawCar(game, t);
    drawFloats(cam.x, cam.y);
    if (c.airTime > 0.4) {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'center';
      var fl = Math.floor(Math.abs(c.airRot) / 6.283) + (Math.abs(c.airRot) % 6.283 > 3 ? 1 : 0);
      if (fl > 0) ctx.fillText('后空翻 x' + fl, VW / 2, 96);
    }
    ctx.restore();
  }

  /* ---------- 菜单 ---------- */
  function showMenu() {
    scene = 'menu';
    game = null;
    AudioSys.engineOff();
    menuEl.style.display = 'flex';
    overEl.style.display = 'none';
    pauseEl.style.display = 'none';
    dailyCheck();
    var vehList = VEHICLES.map(function (v) {
      var owned = save.owned.indexOf(v.id) >= 0;
      var ups = save.ups[v.id] || { engine: 0, tires: 0, susp: 0, fourwd: 0 };
      var dots = '';
      if (owned) {
        var arr = PAINTS[v.id] || [];
        for (var i = 0; i < arr.length; i++) {
          dots += '<span class="dot' + ((save.paint[v.id] || 0) === i ? ' sel' : '') + '" data-paint="' + v.id + ':' + i + '" style="background:' + arr[i] + '"></span>';
        }
      }
      return '<div class="vehCard' + (save.vehicle === v.id ? ' sel' : '') + '" data-veh="' + v.id + '">' +
        '<b>' + v.name + '</b>' +
        (owned
          ? '<span class="own">已拥有</span><span class="upinfo">动力' + ups.engine + ' 轮胎' + ups.tires + ' 悬挂' + ups.susp + ' 四驱' + ups.fourwd + '</span>' +
            '<div class="dots">' + dots + '</div>' +
            (save.vehicle === v.id ? '' : '<button class="mini selbtn" data-selveh="' + v.id + '">选用</button>')
          : '<button class="mini buybtn" data-buyveh="' + v.id + '">购买 ' + v.price + '🪙</button>') +
        (owned ? '<button class="mini upbtn" data-upveh="' + v.id + '">升级</button>' : '') +
        '</div>';
    }).join('');
    var stList = STAGES.map(function (s) {
      return '<div class="stCard' + (save.stage === s.id ? ' sel' : '') + '" data-st="' + s.id + '">' + s.name + '</div>';
    }).join('');
    menuEl.innerHTML =
      '<h1>登山赛车</h1>' +
      '<div class="bank">金币库：<b>' + save.bank + '</b> 🪙　最远：<b>' + save.best + '</b> m　🏅' + achList.length + '/' + ACHS.length + '</div>' +
      '<div class="vehRow">' + vehList + '</div>' +
      '<div class="sect">选择阶段</div><div class="stRow">' + stList + '</div>' +
      '<button id="btnStart">开始比赛 ▶</button>' +
      '<div class="menuBtns">' +
        '<button id="btnSettings" class="ghost">⚙ 设置</button>' +
        '<button id="btnAch" class="ghost">🏅 成就</button>' +
        '<button id="btnStats" class="ghost">📊 统计</button>' +
      '</div>' +
      '<div class="tip">右侧油门 / 左侧刹车；空中油门后翻、刹车前翻；每 250m 里程碑 +25🪙；小心撞头！(v' + GAME_VERSION + ')</div>';
  }

  function openUpgrade(vid) {
    upgradeVid = vid;
    menuEl.style.display = 'flex';
    var v = vehById(vid);
    var ups = save.ups[vid] || { engine: 0, tires: 0, susp: 0, fourwd: 0 };
    var rows = Object.keys(UPG).map(function (k) {
      var cfg = UPG[k];
      var lvl = ups[k] || 0;
      var maxed = lvl >= cfg.costs.length;
      var cost = maxed ? null : cfg.costs[lvl];
      var bars = '';
      for (var i = 0; i < cfg.costs.length; i++) bars += '<i class="' + (i < lvl ? 'f' : '') + '"></i>';
      return '<div class="upRow"><span class="upName">' + cfg.name + '</span><span class="bars">' + bars + '</span>' +
        (maxed ? '<span class="max">MAX</span>' : '<button class="mini upDo" data-upk="' + k + '">' + cost + ' 🪙</button>') +
        '</div>';
    }).join('');
    menuEl.innerHTML =
      '<h2>' + v.name + ' · 车库升级</h2>' +
      '<div class="bank">金币库：<b>' + save.bank + '</b> 🪙</div>' +
      rows +
      '<button id="btnBackMenu">返回 🏠</button>';
  }

  function openSettings(from) {
    settingsFrom = from || 'menu';
    scene = 'settings';
    menuEl.style.display = 'flex';
    pauseEl.style.display = 'none';
    var bridge = window.AndroidBridge;
    var hot = {};
    try { hot = bridge ? JSON.parse(bridge.getInfo()) : {}; } catch (e) {}
    var hotUrlShown = hot.hotUrl || DEFAULT_HOT_URL;
    var volName = { 0.35: '低', 0.6: '中', 1.0: '高' }[SETTINGS.vol] || '中';
    var zoomName = { 1.15: '近', 1: '标准', 0.8: '远' }[SETTINGS.zoom] || '标准';
    menuEl.innerHTML =
      '<h2>⚙ 设置</h2>' +
      '<div class="setRow"><span>🔊 音效</span><button id="tglSfx" class="mini' + (SETTINGS.sfx ? ' on2' : '') + '">' + (SETTINGS.sfx ? '开' : '关') + '</button></div>' +
      '<div class="setRow"><span>🎚 音量</span><button id="tglVol" class="mini">' + volName + '</button></div>' +
      '<div class="setRow"><span>📳 震动</span><button id="tglVib" class="mini' + (SETTINGS.vibrate ? ' on2' : '') + '">' + (SETTINGS.vibrate ? '开' : '关') + '</button></div>' +
      '<div class="setRow"><span>✨ 粒子特效（省电）</span><button id="tglPart" class="mini' + (SETTINGS.particles ? ' on2' : '') + '">' + (SETTINGS.particles ? '开' : '关') + '</button></div>' +
      '<div class="setRow"><span>🖼 高清渲染（费电）</span><button id="tglHq" class="mini' + (SETTINGS.hq ? ' on2' : '') + '">' + (SETTINGS.hq ? '开' : '关') + '</button></div>' +
      '<div class="setRow"><span>🎥 镜头视野</span><button id="tglZoom" class="mini">' + zoomName + '</button></div>' +
      '<div class="sect">热更新</div>' +
      '<div class="hotBox">' +
        '<div class="hotInfo">游戏版本 v' + GAME_VERSION +
          (bridge ? ' · 更新源：' + hotUrlShown + ' · 资源版本 v' + (hot.hotVer || 0) : '（需在 App 内运行）') +
        '</div>' +
        '<input id="hotUrl" type="url" placeholder="' + DEFAULT_HOT_URL + '" value="' + hotUrlShown.replace(/"/g, '&quot;') + '">' +
        '<div class="obtns">' +
          '<button id="btnSaveUrl" class="mini">保存地址</button>' +
          '<button id="btnCheckUpd" class="mini">检查更新</button>' +
        '</div>' +
        '<div class="tip">服务器根目录放 manifest.json 与资源文件：{"version":3,"files":["index.html","game.js"]}</div>' +
      '</div>' +
      '<button id="btnResetSave" class="ghost danger">🗑 重置存档</button>' +
      '<button id="btnBackMenu">返回 🏠</button>';
  }

  function openAch() {
    scene = 'ach';
    menuEl.style.display = 'flex';
    var rows = ACHS.map(function (a) {
      var got = achList.indexOf(a.id) >= 0;
      return '<div class="upRow"><span class="upName">' + (got ? '🏅' : '🔒') + ' ' + a.name + '</span>' +
        '<span class="achDesc">' + a.desc + '</span>' +
        (got ? '<span class="max">已达成</span>' : '') + '</div>';
    }).join('');
    menuEl.innerHTML =
      '<h2>🏅 成就 ' + achList.length + '/' + ACHS.length + '</h2>' + rows +
      '<button id="btnBackMenu">返回 🏠</button>';
  }

  function openStats() {
    scene = 'stats';
    menuEl.style.display = 'flex';
    var rows =
      '<div class="upRow"><span class="upName">总局数</span><b>' + stats.runs + '</b></div>' +
      '<div class="upRow"><span class="upName">累计里程</span><b>' + Math.floor(stats.distTotal) + ' m</b></div>' +
      '<div class="upRow"><span class="upName">单局最远</span><b>' + Math.floor(stats.bestDist) + ' m</b></div>' +
      '<div class="upRow"><span class="upName">累计金币</span><b>' + stats.coinsTotal + ' 🪙</b></div>' +
      '<div class="upRow"><span class="upName">累计翻滚</span><b>' + stats.flipsTotal + ' 次</b></div>' +
      '<div class="upRow"><span class="upName">最高时速</span><b>' + Math.round(stats.topSpeed) + ' km/h</b></div>' +
      '<div class="upRow"><span class="upName">加油次数</span><b>' + stats.fuelTotal + '</b></div>';
    menuEl.innerHTML =
      '<h2>📊 统计</h2>' + rows +
      '<button id="btnBackMenu">返回 🏠</button>';
  }

  function showOver(title) {
    scene = 'over';
    overEl.style.display = 'flex';
    var earned = game.coins;
    var dist = Math.floor(game.distM);
    var isBest = dist > save.best;
    if (isBest) save.best = dist;
    save.bank += earned;
    persist();
    // 统计 & 成就
    var visited = JSON.parse(LS.getItem('hr_stages') || '[]');
    if (visited.indexOf(game.stageId) < 0) visited.push(game.stageId);
    LS.setItem('hr_stages', JSON.stringify(visited));
    stats.stagesVisited = visited.length;
    stats.runs++;
    stats.bestDist = Math.max(stats.bestDist, dist);
    stats.distTotal += dist;
    stats.coinsTotal += earned;
    stats.flipsTotal += game.car.bestFlips;
    stats.topSpeed = Math.max(stats.topSpeed, game.topSpeed || game.speedKmh);
    stats.fuelTotal += game._fuelPicks || 0;
    LS.setItem('hr_stats', JSON.stringify(stats));
    var stars = dist >= 1500 ? 3 : (dist >= 600 ? 2 : 1);
    overEl.innerHTML =
      '<div class="panel">' +
      '<h2>' + title + '</h2>' +
      '<div class="stars">' + '★'.repeat(stars) + '<span class="dim">' + '★'.repeat(3 - stars) + '</span></div>' +
      '<div class="orow">距离 <b>' + dist + ' m</b>' + (isBest ? ' 🎉新纪录' : '') + '</div>' +
      '<div class="orow">金币 <b>+' + earned + ' 🪙</b>' + (game.car.bestFlips ? '（含翻滚 x' + game.car.bestFlips + '）' : '') + '</div>' +
      '<div class="orow2">最高时速 ' + Math.round(game.topSpeed || game.speedKmh) + ' km/h · 空中特技 ' + game.car.bestFlips + ' 次</div>' +
      '<div class="obtns"><button id="btnRetry">再来一局 ↻</button><button id="btnMenu">回车库 🏠</button></div>' +
      '</div>';
    grantAch();
  }

  function showPause() {
    scene = 'pause';
    input.gas = 0; input.brake = 0;
    var pg = document.getElementById('pedGas'), pb = document.getElementById('pedBrake');
    if (pg) pg.classList.remove('on');
    if (pb) pb.classList.remove('on');
    pauseEl.style.display = 'flex';
    AudioSys.engineOff();
  }
  function hidePause() {
    pauseEl.style.display = 'none';
    scene = 'play';
  }

  /* ---------- 输入 ---------- */
  function bindPedal(el, key) {
    var set = function (v) { return function (e) { e.preventDefault(); AudioSys.ensure(); AudioSys.resume(); input[key] = v; el.classList.toggle('on', v); }; };
    el.addEventListener('touchstart', set(1), { passive: false });
    el.addEventListener('touchend', set(0), { passive: false });
    el.addEventListener('touchcancel', set(0), { passive: false });
    el.addEventListener('mousedown', set(1));
    el.addEventListener('mouseup', set(0));
    el.addEventListener('mouseleave', set(0));
  }
  bindPedal(document.getElementById('pedGas'), 'gas');
  bindPedal(document.getElementById('pedBrake'), 'brake');
  window.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowRight' || e.key === 'd') input.gas = 1;
    if (e.key === 'ArrowLeft' || e.key === 'a') input.brake = 1;
    if (e.key === 'r' && scene === 'play') startRun();
    if (e.key === 'Escape' && scene === 'play') showPause();
  });
  window.addEventListener('keyup', function (e) {
    if (e.key === 'ArrowRight' || e.key === 'd') input.gas = 0;
    if (e.key === 'ArrowLeft' || e.key === 'a') input.brake = 0;
  });

  /* ---------- 点击委托 ---------- */
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    var closest = t.closest ? t.closest.bind(t) : function () { return null; };
    var st = closest('[data-st]');
    if (st) { save.stage = st.getAttribute('data-st'); persist(); showMenu(); return; }
    var sel = closest('[data-selveh]');
    if (sel) { save.vehicle = sel.getAttribute('data-selveh'); persist(); showMenu(); return; }
    var paint = closest('[data-paint]');
    if (paint) {
      var pp = paint.getAttribute('data-paint').split(':');
      save.paint[pp[0]] = parseInt(pp[1], 10) || 0;
      persist(); showMenu(); return;
    }
    var buy = closest('[data-buyveh]');
    if (buy) {
      var vid = buy.getAttribute('data-buyveh');
      var v = vehById(vid);
      if (save.bank >= v.price) { save.bank -= v.price; save.owned.push(vid); save.vehicle = vid; persist(); toast('已购买 ' + v.name); AudioSys.blip(880, 0.15, 'triangle'); }
      else toast('金币不足，还差 ' + (v.price - save.bank) + ' 🪙');
      showMenu(); return;
    }
    var up = closest('[data-upveh]');
    if (up) { openUpgrade(up.getAttribute('data-upveh')); return; }
    var upk = closest('[data-upk]');
    if (upk) {
      var k = upk.getAttribute('data-upk');
      var targetVid = upgradeVid || save.vehicle;
      var ups = save.ups[targetVid] || (save.ups[targetVid] = { engine: 0, tires: 0, susp: 0, fourwd: 0 });
      var lvl = ups[k] || 0;
      var cost = UPG[k].costs[lvl];
      if (cost !== undefined && save.bank >= cost) { save.bank -= cost; ups[k] = lvl + 1; persist(); AudioSys.blip(880, 0.12, 'triangle'); }
      else if (cost !== undefined) toast('金币不足');
      openUpgrade(targetVid); return;
    }
    if (t.id === 'btnStart') { startRun(); return; }
    if (t.id === 'btnRetry') { overEl.style.display = 'none'; startRun(); return; }
    if (t.id === 'btnMenu') { overEl.style.display = 'none'; showMenu(); return; }
    if (t.id === 'btnPause') { showPause(); return; }
    if (t.id === 'btnSettings') { openSettings('menu'); return; }
    if (t.id === 'btnAch') { openAch(); return; }
    if (t.id === 'btnStats') { openStats(); return; }
    if (t.id === 'btnBackMenu') {
      if (scene === 'settings' && settingsFrom === 'pause') {
        menuEl.style.display = 'none';
        pauseEl.style.display = 'flex';
        scene = 'pause';
      } else showMenu();
      return;
    }
    if (t.id === 'btnResume') { hidePause(); return; }
    if (t.id === 'btnPRestart') { pauseEl.style.display = 'none'; startRun(); return; }
    if (t.id === 'btnPMenu') { pauseEl.style.display = 'none'; showMenu(); return; }
    if (t.id === 'btnPSettings') { pauseEl.style.display = 'none'; openSettings('pause'); return; }
    if (t.id === 'tglSfx') {
      SETTINGS.sfx = !SETTINGS.sfx; saveSettings();
      if (SETTINGS.sfx) { AudioSys.ensure(); AudioSys.blip(660, 0.1, 'triangle'); }
      else AudioSys.engineOff();
      openSettings(); return;
    }
    if (t.id === 'tglVol') {
      SETTINGS.vol = SETTINGS.vol === 0.35 ? 0.6 : (SETTINGS.vol === 0.6 ? 1.0 : 0.35);
      saveSettings(); AudioSys.ensure(); AudioSys.blip(660, 0.1, 'triangle');
      openSettings(); return;
    }
    if (t.id === 'tglVib') { SETTINGS.vibrate = !SETTINGS.vibrate; saveSettings(); vibrate(30); openSettings(); return; }
    if (t.id === 'tglPart') { SETTINGS.particles = !SETTINGS.particles; saveSettings(); openSettings(); return; }
    if (t.id === 'tglHq') { SETTINGS.hq = !SETTINGS.hq; saveSettings(); resize(); openSettings(); return; }
    if (t.id === 'tglZoom') {
      SETTINGS.zoom = SETTINGS.zoom === 1.15 ? 1 : (SETTINGS.zoom === 1 ? 0.8 : 1.15);
      saveSettings(); openSettings(); return;
    }
    if (t.id === 'btnResetSave') {
      if (t._arm) {
        var keep = SETTINGS;
        for (var dk in { hr_bank: 1, hr_best: 1, hr_vehicle: 1, hr_stage: 1, hr_owned: 1, hr_ups: 1, hr_paint: 1, hr_stats: 1, hr_ach: 1, hr_daily: 1, hr_stages: 1 }) LS.removeItem(dk);
        save.bank = 0; save.best = 0; save.vehicle = 'jeep'; save.stage = 'countryside';
        save.owned = ['jeep']; save.ups = {}; save.paint = {};
        stats = JSON.parse(JSON.stringify(STAT_DEF)); achList = [];
        toast('存档已重置');
        showMenu();
      } else {
        t._arm = true; t.textContent = '⚠ 再点一次确认重置';
        setTimeout(function () { if (t._arm) { t._arm = false; t.textContent = '🗑 重置存档'; } }, 3000);
      }
      return;
    }
    if (t.id === 'btnSaveUrl') {
      var url = document.getElementById('hotUrl').value.trim() || DEFAULT_HOT_URL;
      if (window.AndroidBridge) { try { window.AndroidBridge.setHotUrl(url); toast('已保存更新地址'); } catch (e) { toast('保存失败：' + e); } }
      else toast('需在 App 内运行才能热更新');
      return;
    }
    if (t.id === 'btnCheckUpd') {
      var url2 = document.getElementById('hotUrl').value.trim() || DEFAULT_HOT_URL;
      if (window.AndroidBridge) {
        try {
          window.AndroidBridge.setHotUrl(url2);
          toast('正在检查更新…');
          window.AndroidBridge.checkUpdate();
        } catch (e) { toast('检查失败：' + e); }
      } else toast('需在 App 内运行才能热更新');
      return;
    }
  });

  /* ---------- 开局 ---------- */
  function startRun() {
    menuEl.style.display = 'none';
    overEl.style.display = 'none';
    pauseEl.style.display = 'none';
    var ups = save.ups[save.vehicle] || { engine: 0, tires: 0, susp: 0, fourwd: 0 };
    game = new Game({ stage: save.stage, vehicle: save.vehicle, upgrades: ups });
    game._fuelPicks = 0;
    input.gas = 0; input.brake = 0;
    var pg0 = document.getElementById('pedGas'), pb0 = document.getElementById('pedBrake');
    if (pg0) pg0.classList.remove('on');
    if (pb0) pb0.classList.remove('on');
    parts = []; floats = [];
    cam.x = 0; cam.y = 0;
    scene = 'play';
    AudioSys.ensure(); AudioSys.resume();
  }

  /* ---------- 主循环 ---------- */
  var last = 0;
  var dustTick = 0;
  function loop(ts) {
    var t = ts / 1000;
    var dt = last ? Math.min(0.05, ts - last) / 1000 : 0.016;
    last = ts;
    if (scene === 'play' && game) {
      var steps = Math.max(1, Math.round(dt / 0.016));
      for (var i = 0; i < steps; i++) {
        game.setInput(input.gas, input.brake);
        game.step(0.016);
      }
      var evs = game.takeEvents();
      for (var e = 0; e < evs.length; e++) {
        var ev = evs[e];
        if (ev.type === 'crash') {
          AudioSys.crash(); vibrate(220);
          burst(game.car.x, game.car.y, '#ff7043', 26, 240);
          burst(game.car.x, game.car.y, '#455a64', 14, 180);
          showOver(game.reason); scene = 'over';
        } else if (ev.type === 'fuelend') { showOver(game.reason); scene = 'over'; }
        else if (ev.type === 'finish') { showOver(game.reason); scene = 'over'; }
        else if (ev.type === 'coin') {
          AudioSys.blip(1180, 0.08, 'square', 0.06, 1560); vibrate(12);
          burst(ev.x, ev.y, '#f7c948', 8, 120);
        } else if (ev.type === 'fuel') {
          AudioSys.blip(520, 0.18, 'triangle', 0.09, 780); vibrate(25);
          addFloat(ev.x, ev.y - 20, '+⛽ 55', '#81d4fa');
          game._fuelPicks++;
        } else if (ev.type === 'flip') {
          AudioSys.blip(700, 0.2, 'triangle', 0.1, 1200);
          addFloat(ev.x, ev.y, '翻滚 x' + ev.n + '  +' + (ev.n * 50), '#ffd76e');
        } else if (ev.type === 'milestone') {
          AudioSys.blip(980, 0.15, 'triangle', 0.08, 1240); vibrate(18);
          addFloat(ev.x, ev.y, ev.m + 'm  +25', '#a5d6a7');
        }
      }
      AudioSys.engine(game.speedKmh, input.gas, game.car.airTime > 0.1);
      dustTick++;
      if (dustTick % 2 === 0 && SETTINGS.particles) {
        var stg = stageById(game.stageId);
        for (var wi = 0; wi < 2; wi++) {
          var w = game.car.wheels[wi];
          if (w.grounded && Math.abs(game.car.vx) > 90) {
            spawnPart(w.x - 10, w.y + game.veh.wheelR - 4,
              -game.car.vx * 0.12 + (Math.random() - 0.5) * 40,
              -30 - Math.random() * 50,
              0.5 + Math.random() * 0.3, stg.dirt, 3 + Math.random() * 3);
          }
        }
        if (input.gas > 0 && dustTick % 6 === 0) {
          var c = game.car;
          var ex = localToWorld(c, -c.veh.bodyW / 2 - 4, 0);
          spawnPart(ex.x, ex.y, -40, -20 - Math.random() * 20, 0.6, 'rgba(120,120,120,0.6)', 4);
        }
      }
      updateHud();
    } else if (scene !== 'play') {
      AudioSys.engineOff();
    }
    for (var p2 = parts.length - 1; p2 >= 0; p2--) {
      var pp = parts[p2];
      pp.x += pp.vx * dt; pp.y += pp.vy * dt;
      pp.vy += 500 * dt;
      pp.life -= dt;
      if (pp.life <= 0) parts.splice(p2, 1);
    }
    for (var f2 = floats.length - 1; f2 >= 0; f2--) {
      floats[f2].y -= 34 * dt;
      floats[f2].life -= dt;
      if (floats[f2].life <= 0) floats.splice(f2, 1);
    }
    render(t);
    requestAnimationFrame(loop);
  }
  showMenu();
  requestAnimationFrame(loop);
}

if (typeof window !== 'undefined' && typeof window.document !== 'undefined') {
  bootBrowser();
}
