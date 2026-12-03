/**
 * 线格式编解码：stdin/stdout 逐行 JSON（R-8.4）。
 *
 * 约定：
 * - 一行为一条完整 JSON，UTF-8、无 BOM；
 * - 单行不超过 MAX_LINE_BYTES；
 * - 解码容忍行尾的 \n / \r\n，但不容忍行内换行。
 */

import { MAX_LINE_BYTES, PROTOCOL_VERSION } from './version.js';
import { ERR } from './errors.js';

const encoder = new TextEncoder();

/** @param {string} s */
export function byteLength(s) {
  return encoder.encode(s).length;
}

/**
 * 序列化一条消息。不附加换行——写 stdout 时由调用方补 `\n`。
 * @param {unknown} value
 * @returns {string}
 */
export function encodeLine(value) {
  const text = JSON.stringify(value);
  if (text === undefined) throw new TypeError('该值无法序列化为 JSON');
  const n = byteLength(text);
  if (n > MAX_LINE_BYTES) {
    throw new RangeError(`单行 ${n} 字节，超过上限 ${MAX_LINE_BYTES}（R-8.4）`);
  }
  return text;
}

/**
 * 解析一行。返回结构化结果而不是抛异常，方便 judge 记违规。
 * @param {string} line
 * @returns {{ok:true, value:any} | {ok:false, code:string, message:string}}
 */
export function decodeLine(line) {
  if (typeof line !== 'string') {
    return { ok: false, code: ERR.TYPE, message: '输入不是字符串' };
  }
  let s = line;
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  s = s.replace(/\r?\n$/, '');
  if (s.trim() === '') {
    return { ok: false, code: ERR.SCHEMA, message: '空行不是合法消息' };
  }
  if (byteLength(s) > MAX_LINE_BYTES) {
    return { ok: false, code: ERR.OVERSIZE, message: `单行超过 ${MAX_LINE_BYTES} 字节` };
  }
  if (s.includes('\n') || s.includes('\r')) {
    return { ok: false, code: ERR.SCHEMA, message: '一行的中间出现了换行，说明 JSON 被折断' };
  }
  try {
    return { ok: true, value: JSON.parse(s) };
  } catch (e) {
    return { ok: false, code: ERR.SCHEMA, message: `JSON 解析失败：${e.message}` };
  }
}

/**
 * 从一段文本里切出所有消息（按行）。空行忽略。
 * @param {string} text
 * @returns {{ok:true, value:any}[]}
 */
export function decodeLines(text) {
  return text
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '')
    .map((l) => decodeLine(l));
}

/**
 * 给消息补版本号。引擎侧发 State 时用得上。
 * @template T
 * @param {T} msg
 * @returns {T & {version:number}}
 */
export function withVersion(msg) {
  return { version: PROTOCOL_VERSION, ...msg };
}

/**
 * 增量行切分器：喂 chunk，吐完整行。judge 读 bot 的 stdout 时用。
 */
export class LineSplitter {
  constructor() {
    this.buf = '';
    this.dropped = 0;
  }

  /**
   * @param {string} chunk
   * @returns {string[]} 完整行（不含换行符）
   */
  push(chunk) {
    this.buf += chunk;
    const out = [];
    let idx = this.buf.indexOf('\n');
    while (idx !== -1) {
      let line = this.buf.slice(0, idx);
      if (line.endsWith('\r')) line = line.slice(0, -1);
      if (line.trim() !== '') out.push(line);
      this.buf = this.buf.slice(idx + 1);
      idx = this.buf.indexOf('\n');
    }
    if (byteLength(this.buf) > MAX_LINE_BYTES) {
      this.dropped += 1;
      this.buf = '';
      throw new RangeError('未结束的行超过长度上限，已丢弃（R-8.4）');
    }
    return out;
  }

  /** 流结束时残留的不完整行（通常说明 bot 没写换行）。 */
  flush() {
    const rest = this.buf;
    this.buf = '';
    return rest.trim() === '' ? '' : rest;
  }
}
