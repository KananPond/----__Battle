/**
 * 子进程 bot 适配器：真正走 R-8.4 的 stdin/stdout 逐行 JSON。
 *
 * 与 demo.js 的区别是**长连接**——一个 bot 进程从开局活到结束，每回合读一帧 State、
 * 回一帧 Orders。这也是将来 Go 引擎接同一个 bot 的方式。
 */

import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

import { encodeLine } from '../protocol/codec.js';

/**
 * @param {object} p
 * @param {string} p.command 可执行文件，如 process.execPath
 * @param {string[]} p.args
 * @param {string} [p.name]
 * @param {number} [p.timeoutMs]
 * @param {string} [p.cwd]
 */
export function createSubprocessBot({ command, args = [], name = 'subprocess', timeoutMs = 8000, cwd }) {
  const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'inherit'], cwd });
  const rl = createInterface({ input: child.stdout, crlfDelay: Infinity });

  /** @type {((line:string)=>void)[]} */
  const waiters = [];
  let closed = false;
  let stderr = '';

  rl.on('line', (line) => {
    const w = waiters.shift();
    if (w) w(line);
  });
  child.on('exit', (code) => {
    closed = true;
    for (const w of waiters.splice(0)) w(null);
    if (code !== 0 && stderr) process.stderr.write(`[${name}] 退出码 ${code}\n${stderr}\n`);
  });
  child.stderr?.on('data', (b) => {
    stderr += b.toString();
    if (stderr.length > 4000) stderr = stderr.slice(-4000);
  });

  return {
    name,
    async plan(view) {
      if (closed) return { orders: [] };
      const line = encodeLine(view);
      try {
        child.stdin.write(`${line}\n`);
      } catch {
        return { orders: [] }; // 进程刚死，EPIPE
      }

      const text = await new Promise((resolve) => {
        // 超时必须把这个 waiter 从队列里摘掉。否则它留在队首，下一行到达时
        // 被它吃掉，真正的回合就永久错位一帧——比赛里这等于判错命令。
        const waiter = (l) => {
          clearTimeout(timer);
          resolve(l);
        };
        const timer = setTimeout(() => {
          const i = waiters.indexOf(waiter);
          if (i >= 0) waiters.splice(i, 1);
          resolve(null);
        }, timeoutMs);
        waiters.push(waiter);
      });

      if (text === null) {
        // 超时：本回合当它没说话。进程还留着，下一回合再试。
        return { orders: [] };
      }
      try {
        return JSON.parse(text);
      } catch {
        return { orders: [] };
      }
    },
    close() {
      try {
        child.stdin.end();
        child.kill();
      } catch {
        /* 已经退了 */
      }
    },
  };
}
