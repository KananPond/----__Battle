#!/usr/bin/env node
/**
 * 模板 bot：逐行读 State，逐行写 Orders。
 *
 * 这是 M1 的「跑通一帧」端到端样例，不是什么聪明的 bot——它只做三件事：
 *   1. 把已经待命的单位补一条 overwatch（表明协议能来回）
 *   2. 给相邻的友军补给（如果有补给源）
 *   3. 其余单位原地不动（不下命令 = 保持惯性，R-9.2）
 *
 * 真正参赛的 bot 应该在同样这个循环里塞进自己的判断。
 */

import { createInterface } from 'node:readline';

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on('line', (line) => {
  const text = line.trim();
  if (!text) return;

  let state;
  try {
    state = JSON.parse(text);
  } catch {
    process.stderr.write('收到无法解析的 JSON，忽略\n');
    return;
  }

  const orders = plan(state);
  process.stdout.write(`${JSON.stringify({ orders })}\n`);
});

/**
 * @param {any} state
 */
function plan(state) {
  const units = Array.isArray(state.units) ? state.units : [];
  const byPos = new Map();
  for (const u of units) if (Array.isArray(u.pos)) byPos.set(`${u.pos[0]},${u.pos[1]}`, u);

  const orders = [];
  let n = 0;

  const suppliers = units.filter((u) => u.supply);
  const supplied = new Set();

  // 1. 能补就补：补给源给相邻的、弹药不满的友军补弹
  for (const src of suppliers) {
    const targets = units
      .filter((u) => u !== src && isAdjacent(src.pos, u.pos) && needsAmmo(u) && !supplied.has(u.id))
      .slice(0, src.supply?.ap !== undefined && src.kind?.includes('hq') ? 1 : 3)
      .map((u) => u.id);
    if (targets.length === 0) continue;
    targets.forEach((t) => supplied.add(t));
    orders.push({ id: `sup-${++n}`, unit: src.id, type: 'supply', targets });
  }

  // 2. 其余能打的单位挂待机射击，射界朝敌方大概方向
  const threat = guessThreatBearing(state);
  for (const u of units) {
    if (supplied.has(u.id) || u.supply) continue;
    if (u.cohesion === 'rout' || u.form === 'straggler') continue;
    if (u.concealed) continue;
    orders.push({ id: `ow-${++n}`, unit: u.id, type: 'overwatch', sector: [norm(threat - 45), norm(threat + 45)] });
  }

  return orders;
}

function needsAmmo(u) {
  if (!u.ammo) return false;
  return Object.values(u.ammo).some((v) => v <= 2);
}

function guessThreatBearing(state) {
  const enemies = Array.isArray(state.visible_enemies) ? state.visible_enemies : [];
  if (enemies.length === 0) return state.side === 'blue' ? 0 : 180;
  const ms = Array.isArray(state.units) ? state.units : [];
  if (ms.length === 0) return 0;
  const cx = ms.reduce((a, u) => a + u.pos[0], 0) / ms.length;
  const cy = ms.reduce((a, u) => a + u.pos[1], 0) / ms.length;
  const ex = enemies.reduce((a, e) => a + e.pos[0], 0) / enemies.length;
  const ey = enemies.reduce((a, e) => a + e.pos[1], 0) / enemies.length;
  return norm((Math.atan2(ex - cx, ey - cy) * 180) / Math.PI);
}

function norm(deg) {
  return ((Math.round(deg) % 360) + 360) % 360;
}

/** 与 rules 的六角邻接一致：奇数列向北偏半格。 */
function isAdjacent(a, b) {
  if (!a || !b) return false;
  const [c, r] = a;
  const odd = ((c % 2) + 2) % 2 === 1;
  const n = odd
    ? [[c, r + 1], [c, r - 1], [c + 1, r + 1], [c + 1, r], [c - 1, r + 1], [c - 1, r]]
    : [[c, r + 1], [c, r - 1], [c + 1, r], [c + 1, r - 1], [c - 1, r], [c - 1, r - 1]];
  return n.some(([x, y]) => x === b[0] && y === b[1]);
}
