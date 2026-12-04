#!/usr/bin/env node
/**
 * M1 端到端演示：起一个 bot 子进程，喂一帧 State，收回一帧 Orders 并校验。
 *
 *   node scripts/demo.js
 *
 * 这条链路就是 R-8.4 的 stdin/stdout 逐行 JSON。换成 Go 引擎时，
 * 只是把左边从「本脚本」换成「arena」，右边这个 bot 不用动。
 */

import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { encodeLine, LineSplitter } from '../src/protocol/codec.js';
import { validateState } from '../src/protocol/state.js';
import { validateOrders } from '../src/protocol/orders.js';
import { loadCatalog } from '../src/data/catalog.js';
import { sampleState } from '../src/fixtures.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const BOT = join(HERE, '..', 'examples', 'template-bot.js');
const TIMEOUT_MS = 5000;

const catalog = loadCatalog();
console.log(`装备目录：${catalog.stats().platforms} 平台 / ${catalog.stats().squads} 班组 / ${catalog.stats().weapons} 武器`);

const state = sampleState();
const stRes = validateState(state);
if (!stRes.ok) {
  console.error('State 不合法，无法继续：', stRes.errors);
  process.exit(1);
}
console.log(`发出 State：turn=${state.turn} units=${state.units.length} enemies=${state.visible_enemies.length}`);

const child = spawn(process.execPath, [BOT], { stdio: ['pipe', 'pipe', 'inherit'] });
const splitter = new LineSplitter();
const rl = createInterface({ input: child.stdout, crlfDelay: Infinity });

const timer = setTimeout(() => {
  console.error(`超时：${TIMEOUT_MS}ms 内没有收到 Orders（R-8.3）`);
  child.kill('SIGKILL');
  process.exit(1);
}, TIMEOUT_MS);

let done = false;

rl.on('line', (line) => {
  for (const text of splitter.push(`${line}\n`)) {
    if (done) continue;
    done = true;
    clearTimeout(timer);

    const parsed = JSON.parse(text);
    const orRes = validateOrders(parsed, { state });

    if (!orRes.ok) {
      console.error(`Orders 不合法（${orRes.errors.length} 处）：`);
      for (const e of orRes.errors) console.error(`  ${e.code} ${e.path}: ${e.message}`);
      child.kill();
      process.exit(1);
    }

    console.log(`收回 Orders：${parsed.orders.length} 条，全部通过校验`);
    for (const o of parsed.orders.slice(0, 5)) {
      const extra =
        o.type === 'supply'
          ? ` → ${o.targets.join(', ')}`
          : o.type === 'overwatch'
            ? ` 射界 ${o.sector[0]}°~${o.sector[1]}°`
            : '';
      console.log(`  ${o.type.padEnd(12)} ${o.unit}${extra}`);
    }
    if (parsed.orders.length > 5) console.log(`  …… 其余 ${parsed.orders.length - 5} 条`);

    const bytes = encodeLine(parsed).length;
    console.log(`往返字节：State ${encodeLine(state).length} / Orders ${bytes}`);
    console.log('M1 链路打通。');
    child.kill();
  }
});

child.on('exit', (code) => {
  if (!done && code !== 0) {
    console.error(`bot 异常退出：${code}`);
    process.exit(1);
  }
});

child.stdin.write(`${encodeLine(state)}\n`);
