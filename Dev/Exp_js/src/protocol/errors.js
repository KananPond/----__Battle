/**
 * 校验结果与错误码。
 *
 * 结构错误用这里的 codes；对局内的命令拒绝用 enums.REJECT_REASON（R-9.4）。
 */

export const ERR = Object.freeze({
  SCHEMA: 'SCHEMA',
  MISSING: 'MISSING',
  TYPE: 'TYPE',
  RANGE: 'RANGE',
  ENUM: 'ENUM',
  DUPLICATE: 'DUPLICATE',
  UNKNOWN_REF: 'UNKNOWN_REF',
  NOT_ADJACENT: 'NOT_ADJACENT',
  VERSION: 'VERSION',
  OVERSIZE: 'OVERSIZE',
  INCONSISTENT: 'INCONSISTENT',
});

/**
 * 收集错误的小工具。不抛异常——校验结果始终是数据，方便引擎批量回执。
 */
export class Errors {
  constructor() {
    /** @type {{code:string, path:string, message:string}[]} */
    this.list = [];
  }

  /**
   * @param {string} code
   * @param {string} path
   * @param {string} message
   */
  add(code, path, message) {
    this.list.push({ code, path, message });
    return this;
  }

  get ok() {
    return this.list.length === 0;
  }

  get count() {
    return this.list.length;
  }

  /** @returns {{ok:boolean, errors:{code:string,path:string,message:string}[]}} */
  result() {
    return this.ok ? { ok: true, errors: [] } : { ok: false, errors: this.list.slice() };
  }
}

/**
 * 断言帮助函数：把常见检查写成一行，减少 validator 的噪音。
 */
export function check(cond, errs, code, path, message) {
  if (!cond) errs.add(code, path, message);
  return cond;
}

export function isPlainObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function isInt(v) {
  return Number.isInteger(v);
}
