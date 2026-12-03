const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { spawn } = require('child_process');

function compareSemver(a, b) {
  const pa = String(a || '0.0.0')
    .replace(/^v/i, '')
    .split('-')[0]
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0')
    .replace(/^v/i, '')
    .split('-')[0]
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

function fetchJson(targetUrl, timeoutMs = 12000, redirectsLeft = 4) {
  return new Promise((resolve) => {
    try {
      const parsedUrl = new URL(targetUrl);
      const client = parsedUrl.protocol === 'https:' ? https : http;
      const req = client.get(
        targetUrl,
        {
          headers: {
            Accept: 'application/json',
            'User-Agent': 'HafsaRoasteryPOS-Updater/1.2',
          },
        },
        (res) => {
          if (
            res.statusCode &&
            res.statusCode >= 300 &&
            res.statusCode < 400 &&
            res.headers.location &&
            redirectsLeft > 0
          ) {
            res.resume();
            const nextUrl = new URL(res.headers.location, targetUrl).toString();
            resolve(fetchJson(nextUrl, timeoutMs, redirectsLeft - 1));
            return;
          }
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => {
            const raw = Buffer.concat(chunks).toString('utf-8');
            if (res.statusCode !== 200) {
              resolve({
                ok: false,
                statusCode: res.statusCode,
                error: `تعذر فحص التحديثات (رمز الخادم ${res.statusCode})`,
              });
              return;
            }
            try {
              resolve({ ok: true, data: JSON.parse(raw) });
            } catch {
              resolve({ ok: false, error: 'استجابة بيان التحديث غير صالحة' });
            }
          });
        }
      );
      req.on('error', (err) => {
        resolve({ ok: false, error: `تعذر الاتصال بخادم التحديثات: ${err.message}` });
      });
      req.setTimeout(timeoutMs, () => {
        req.destroy();
        resolve({ ok: false, error: 'انتهت مهلة الاتصال بخادم التحديثات' });
      });
    } catch (err) {
      resolve({ ok: false, error: err?.message || 'رابط التحديث غير صالح' });
    }
  });
}

function normalizeManifestPayload(raw, currentVersion) {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'بيانات التحديث غير مكتملة' };
  }

  // Support GitHub Releases API format automatically
  if (typeof raw.tag_name === 'string' && Array.isArray(raw.assets)) {
    const exeAsset =
      raw.assets.find(
        (a) =>
          typeof a?.name === 'string' &&
          a.name.toLowerCase().endsWith('.exe') &&
          !a.name.toLowerCase().includes('portable')
      ) ||
      raw.assets.find(
        (a) => typeof a?.name === 'string' && a.name.toLowerCase().endsWith('.exe')
      );
    const latestVersion = raw.tag_name.replace(/^v/i, '').trim();
    const downloadUrl = exeAsset?.browser_download_url || '';
    const updateAvailable =
      Boolean(downloadUrl) && compareSemver(latestVersion, currentVersion) > 0;
    return {
      ok: true,
      currentVersion,
      latestVersion,
      updateAvailable,
      downloadUrl,
      fileName: exeAsset?.name || `Hafsa-POS-${latestVersion}.exe`,
      releaseNotes: typeof raw.body === 'string' ? raw.body.trim() : '',
      publishedAt: raw.published_at || '',
      sha256: '',
    };
  }

  // Standard Hafsa ERP /api/desktop-update manifest format
  const latestVersion = String(raw.version || currentVersion).replace(/^v/i, '').trim();
  const downloadUrl = typeof raw.downloadUrl === 'string' ? raw.downloadUrl.trim() : '';
  const updateAvailable =
    Boolean(downloadUrl) && compareSemver(latestVersion, currentVersion) > 0;

  return {
    ok: true,
    currentVersion,
    latestVersion,
    updateAvailable,
    downloadUrl,
    fileName: raw.fileName || `Hafsa-POS-Setup-${latestVersion}.exe`,
    releaseNotes: typeof raw.releaseNotes === 'string' ? raw.releaseNotes.trim() : '',
    publishedAt: typeof raw.publishedAt === 'string' ? raw.publishedAt : '',
    sha256: typeof raw.sha256 === 'string' ? raw.sha256.trim().toLowerCase() : '',
  };
}

async function checkForDesktopUpdate({ currentVersion, manifestUrl }) {
  const target = String(manifestUrl || '').trim();
  if (!target) {
    return {
      ok: false,
      currentVersion,
      updateAvailable: false,
      error: 'رابط فحص التحديثات غير مضبوط',
    };
  }
  const fetched = await fetchJson(target);
  if (!fetched.ok) {
    return {
      ok: false,
      currentVersion,
      updateAvailable: false,
      error: fetched.error,
    };
  }
  return normalizeManifestPayload(fetched.data, currentVersion);
}

function downloadFileWithProgress(url, destPath, onProgress, redirectsLeft = 5) {
  return new Promise((resolve) => {
    try {
      const parsed = new URL(url);
      const client = parsed.protocol === 'https:' ? https : http;
      const req = client.get(
        url,
        {
          headers: {
            'User-Agent': 'HafsaRoasteryPOS-Updater/1.2',
          },
        },
        (res) => {
          if (
            res.statusCode &&
            res.statusCode >= 300 &&
            res.statusCode < 400 &&
            res.headers.location &&
            redirectsLeft > 0
          ) {
            res.resume();
            const nextUrl = new URL(res.headers.location, url).toString();
            resolve(downloadFileWithProgress(nextUrl, destPath, onProgress, redirectsLeft - 1));
            return;
          }
          if (res.statusCode !== 200) {
            res.resume();
            resolve({
              ok: false,
              error: `تعذر تحميل ملف التحديث (رمز الخادم ${res.statusCode})`,
            });
            return;
          }

          const totalBytes = Number(res.headers['content-length'] || 0);
          let receivedBytes = 0;
          const hash = crypto.createHash('sha256');
          const tmpDest = `${destPath}.part`;
          const out = fs.createWriteStream(tmpDest);

          res.on('data', (chunk) => {
            receivedBytes += chunk.length;
            hash.update(chunk);
            if (typeof onProgress === 'function') {
              const percent =
                totalBytes > 0 ? Math.min(99, Math.round((receivedBytes / totalBytes) * 100)) : 0;
              onProgress({
                percent,
                receivedBytes,
                totalBytes,
              });
            }
          });

          res.pipe(out);

          out.on('finish', () => {
            out.close(() => {
              try {
                if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
                fs.renameSync(tmpDest, destPath);
                if (typeof onProgress === 'function') {
                  onProgress({ percent: 100, receivedBytes, totalBytes: totalBytes || receivedBytes });
                }
                resolve({ ok: true, filePath: destPath, sha256: hash.digest('hex') });
              } catch (err) {
                resolve({ ok: false, error: `تعذر حفظ ملف التحديث: ${err.message}` });
              }
            });
          });

          out.on('error', (err) => {
            try {
              if (fs.existsSync(tmpDest)) fs.unlinkSync(tmpDest);
            } catch {}
            resolve({ ok: false, error: `خطأ أثناء كتابة ملف التحديث: ${err.message}` });
          });
        }
      );

      req.on('error', (err) => {
        resolve({ ok: false, error: `انقطع الاتصال أثناء تحميل التحديث: ${err.message}` });
      });
      req.setTimeout(120000, () => {
        req.destroy();
        resolve({ ok: false, error: 'انتهت مهلة تحميل ملف التحديث' });
      });
    } catch (err) {
      resolve({ ok: false, error: err?.message || 'رابط تحميل التحديث غير صالح' });
    }
  });
}

async function downloadAndLaunchUpdate({ downloadUrl, latestVersion, sha256, onProgress, onBeforeQuit }) {
  if (!downloadUrl || !/^https?:\/\//i.test(downloadUrl)) {
    return { ok: false, error: 'رابط تحميل التحديث غير صالح' };
  }

  const updateDir = path.join(os.tmpdir(), 'hafsa-pos-updates');
  fs.mkdirSync(updateDir, { recursive: true });
  const safeVer = String(latestVersion || Date.now()).replace(/[^0-9A-Za-z._-]/g, '');
  const installerPath = path.join(updateDir, `Hafsa-POS-Update-${safeVer}.exe`);

  const dl = await downloadFileWithProgress(downloadUrl, installerPath, onProgress);
  if (!dl.ok) {
    return dl;
  }

  if (sha256 && dl.sha256 && dl.sha256.toLowerCase() !== sha256.toLowerCase()) {
    try {
      fs.unlinkSync(installerPath);
    } catch {}
    return {
      ok: false,
      error: 'فشل التحقق الأمني من سلامة ملف التحديث (SHA-256 غير مطابق) — تم إلغاء التثبيت',
    };
  }

  try {
    const child = spawn(installerPath, [], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    });
    child.unref();
    if (typeof onBeforeQuit === 'function') {
      setTimeout(() => onBeforeQuit(), 500);
    }
    return { ok: true, installerPath };
  } catch (err) {
    return {
      ok: false,
      error: `تم تحميل التحديث لكن تعذر تشغيل المثبت تلقائياً: ${err.message}`,
      installerPath,
    };
  }
}

module.exports = {
  compareSemver,
  checkForDesktopUpdate,
  downloadAndLaunchUpdate,
};
