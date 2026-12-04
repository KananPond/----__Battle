/**
 * 六角格坐标工具。
 *
 * 约定（与地图生成管线 tools/atlas_build.py 的 hex_m 一致）：
 *   x = (col + 0.5) * CELL
 *   y = (row + 0.5) * CELL + (col % 2) * CELL / 2
 * 即 **平顶六角、奇数列向北偏半格**；col 向东增大，row 向北增大（R-1.1）。
 *
 * 位置在协议里统一写成 `[col, row]`（R-9.1 的 pos）。
 */

import { GRID } from './version.js';

/** @typedef {[number, number]} Pos */

/**
 * @param {unknown} v
 * @returns {v is Pos}
 */
export function isPos(v) {
  return Array.isArray(v) && v.length === 2 && Number.isInteger(v[0]) && Number.isInteger(v[1]);
}

/**
 * @param {Pos} p
 * @param {{cols:number, rows:number}} [grid]
 */
export function inBounds(p, grid = GRID) {
  return isPos(p) && p[0] >= 0 && p[0] < grid.cols && p[1] >= 0 && p[1] < grid.rows;
}

/**
 * 六邻格。奇数列向北偏半格的布局下，六个方向是：
 *   N (c, r+1) · S (c, r-1) · NE · SE · NW · SW
 * @param {Pos} p
 * @returns {Pos[]}
 */
export function neighbors([c, r]) {
  const odd = ((c % 2) + 2) % 2 === 1;
  return odd
    ? [
        [c, r + 1],
        [c, r - 1],
        [c + 1, r + 1],
        [c + 1, r],
        [c - 1, r + 1],
        [c - 1, r],
      ]
    : [
        [c, r + 1],
        [c, r - 1],
        [c + 1, r],
        [c + 1, r - 1],
        [c - 1, r],
        [c - 1, r - 1],
      ];
}

/**
 * @param {Pos} a
 * @param {Pos} b
 */
export function isAdjacent(a, b) {
  return neighbors(a).some(([c, r]) => c === b[0] && r === b[1]);
}

/** 转轴坐标，用于算距离。 */
function toCube([c, r]) {
  const q = c;
  const rr = r - Math.floor(c / 2);
  return [q, rr, -q - rr];
}

/**
 * 六角格距离（格数）。
 * @param {Pos} a
 * @param {Pos} b
 */
export function distance(a, b) {
  const [q1, r1, s1] = toCube(a);
  const [q2, r2, s2] = toCube(b);
  return Math.max(Math.abs(q1 - q2), Math.abs(r1 - r2), Math.abs(s1 - s2));
}

/**
 * 路径是否逐格连续（R-9.3 的 move.path 不可跳跃）。
 * @param {Pos[]} path
 * @returns {{ok:boolean, index:number}} 不连续时给出第一处断点的下标
 */
export function isContiguousPath(path) {
  for (let i = 1; i < path.length; i += 1) {
    if (!isAdjacent(path[i - 1], path[i])) return { ok: false, index: i };
  }
  return { ok: true, index: -1 };
}

/** @param {Pos} p */
export function key(p) {
  return `${p[0]},${p[1]}`;
}

/** 人类可读，日志与错误信息用。 */
export function fmt(p) {
  return `[${p[0]},${p[1]}]`;
}
