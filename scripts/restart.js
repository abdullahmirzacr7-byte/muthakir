'use strict';

/**
 * إعادة تشغيل الخادم بعد التحديث:
 * ينتظر تحرير المنفذ، ثم يشغّل server.js كعملية مستقلة، ويكتب سجلّه في data/server.log.
 * يُستدعى من src/update.js — لا تحتاج تشغيله يدويًا.
 */

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.PORT) || 3000;

const portBusy = () =>
  new Promise((resolve) => {
    const s = net.connect({ port: PORT, host: '127.0.0.1' });
    const done = (v) => { s.destroy(); resolve(v); };
    s.setTimeout(500, () => done(false));
    s.once('connect', () => done(true));
    s.once('error', () => done(false));
  });

(async () => {
  // ننتظر حتى يُغلق الخادم القديم المنفذ (حتى 20 ثانية)
  for (let i = 0; i < 40; i++) {
    if (!(await portBusy())) break;
    await new Promise((r) => setTimeout(r, 500));
  }

  fs.mkdirSync(path.join(ROOT, 'data'), { recursive: true });
  const logFd = fs.openSync(path.join(ROOT, 'data', 'server.log'), 'a');

  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    detached: true,
    stdio: ['ignore', logFd, logFd],
    windowsHide: true,
    env: process.env,
  });
  child.unref();
  process.exit(0);
})();
