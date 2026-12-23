'use strict';

/**
 * تحديث الموقع تلقائيًا من GitHub:
 *   - فحص وجود تحديث أحدث في الفرع (git fetch + مقارنة)
 *   - تطبيق التحديث (git pull --ff-only) + npm install إن تغيّر package.json
 *   - إعادة تشغيل الخادم بنفسه بعد التحديث
 *
 * يعمل فقط إذا كان مجلد المشروع نسخة Git مرتبطة بمستودع (git clone).
 */

const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');

const ROOT = path.join(__dirname, '..');
const AUTO_CHECK_MS = 6 * 60 * 60 * 1000; // كل 6 ساعات
const CACHE_MS = 60 * 1000;

const isGitRepo = () => fs.existsSync(path.join(ROOT, '.git'));

function run(cmd, args, timeout = 60000) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { cwd: ROOT, timeout, windowsHide: true }, (err, stdout, stderr) => {
      if (err) {
        err.message = (stderr || stdout || err.message || '').toString().trim() || err.message;
        return reject(err);
      }
      resolve((stdout || '').toString().trim());
    });
  });
}

const git = (args, timeout) => run('git', args, timeout);

let cache = { at: 0, result: null };
let busy = false;

async function repoInfo() {
  if (!isGitRepo()) return { isGit: false };
  try {
    let remote = '';
    try { remote = await git(['config', '--get', 'remote.origin.url']); } catch {}
    const branch = await git(['rev-parse', '--abbrev-ref', 'HEAD']);
    const sha = await git(['rev-parse', 'HEAD']);
    const date = await git(['log', '-1', '--format=%cI']);
    const subject = await git(['log', '-1', '--format=%s']);
    return { isGit: true, remote, branch, sha, short: sha.slice(0, 7), date, subject };
  } catch (e) {
    return { isGit: true, remote: null, branch: null, error: e.message };
  }
}

/** هل يوجد تحديث في الفرع البعيد؟ */
async function checkForUpdate({ force = false } = {}) {
  if (!force && cache.result && Date.now() - cache.at < CACHE_MS) return cache.result;
  const base = await repoInfo();
  if (!base.isGit || !base.branch) {
    return { isGit: false, available: false, checkedAt: new Date().toISOString() };
  }

  let result;
  try {
    await git(['fetch', '--quiet', 'origin'], 45000);
    const head = await git(['rev-parse', 'HEAD']);
    const upstream = await git(['rev-parse', `origin/${base.branch}`]);
    const behind = Number(await git(['rev-list', '--count', `HEAD..origin/${base.branch}`])) || 0;
    const latestMsg = await git(['log', '-1', '--format=%s', `origin/${base.branch}`]);
    result = {
      isGit: true,
      available: upstream !== head && behind > 0,
      behind,
      branch: base.branch,
      remote: base.remote,
      current: head.slice(0, 7),
      latest: upstream.slice(0, 7),
      latestMessage: latestMsg,
      checkedAt: new Date().toISOString(),
    };
  } catch (e) {
    result = {
      isGit: true,
      available: false,
      branch: base.branch,
      remote: base.remote,
      current: base.sha ? base.sha.slice(0, 7) : null,
      error: e.message,
      checkedAt: new Date().toISOString(),
    };
  }
  cache = { at: Date.now(), result };
  return result;
}

/** نسحب التحديث ونثبّت الحزم إن تغيّرت package.json */
async function applyUpdate() {
  if (busy) return { ok: false, error: 'عملية تحديث جارية بالفعل.' };
  busy = true;
  try {
    const status = await checkForUpdate({ force: true });
    if (!status.isGit) return { ok: false, error: 'التحديث التلقائي غير متاح: المجلد ليس نسخة Git.' };
    if (status.error) return { ok: false, error: `تعذّر الوصول إلى GitHub: ${status.error}` };
    if (!status.available) return { ok: false, nothing: true, error: 'لا يوجد تحديث جديد.' };

    const before = await git(['rev-parse', 'HEAD']);
    await git(['pull', '--ff-only', 'origin', status.branch], 90000);
    const after = await git(['rev-parse', 'HEAD']);
    if (before === after) return { ok: false, nothing: true, error: 'لا يوجد تحديث جديد.' };

    const changed = (await git(['diff', '--name-only', before, after])).split('\n').filter(Boolean);
    let installed = false;
    if (changed.includes('package.json') || changed.includes('package-lock.json')) {
      await run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['install', '--omit=dev', '--no-audit', '--no-fund'], 180000);
      installed = true;
    }

    cache = { at: 0, result: null };
    return {
      ok: true,
      from: before.slice(0, 7),
      to: after.slice(0, 7),
      changedFiles: changed,
      installed,
      needsRestart: true,
    };
  } catch (e) {
    return { ok: false, error: e.message };
  } finally {
    busy = false;
  }
}

const portBusy = (port) =>
  new Promise((resolve) => {
    const s = net.connect({ port, host: '127.0.0.1' });
    const done = (v) => { s.destroy(); resolve(v); };
    s.setTimeout(700, () => done(false));
    s.once('connect', () => done(true));
    s.once('error', () => done(false));
  });

/** يشغّل scripts/restart.js (ينتظر تحرير المنفذ ثم يشغّل الخادم من جديد) ثم يخرج */
function scheduleRestart(delayMs = 600) {
  const child = spawn(process.execPath, [path.join(ROOT, 'scripts', 'restart.js')], {
    cwd: ROOT,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    env: process.env,
  });
  child.unref();
  setTimeout(() => process.exit(0), delayMs);
}

/** فحص دوري: إن وُجد تحديث نطبقه ونعيد التشغيل */
function startAutoUpdate({ enabled, port, log = console.log }) {
  const tick = async (first) => {
    try {
      if (enabled && !(await enabled())) return;
      if (!(await repoInfo()).isGit) return;
      const s = await checkForUpdate({ force: true });
      if (s.available) {
        log(`[update] تحديث جديد متاح (${s.current} → ${s.latest}: ${s.latestMessage}) — جارٍ التطبيق…`);
        const r = await applyUpdate();
        if (r.ok) {
          log(`[update] تم التحديث إلى ${r.to}${r.installed ? ' + تثبيت الحزم' : ''} — إعادة التشغيل…`);
          scheduleRestart();
        } else if (!r.nothing) {
          log('[update] فشل التحديث:', r.error);
        }
      } else if (first) {
        log('[update] لا يوجد تحديث جديد.');
      }
    } catch (e) {
      log('[update] خطأ في الفحص:', e.message);
    }
  };
  setTimeout(() => tick(true), 60 * 1000);
  setInterval(() => tick(false), AUTO_CHECK_MS).unref();
}

module.exports = {
  ROOT,
  isGitRepo,
  repoInfo,
  checkForUpdate,
  applyUpdate,
  scheduleRestart,
  startAutoUpdate,
  portBusy,
};
