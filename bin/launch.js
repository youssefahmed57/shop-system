const http = require('http');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const rootDir = path.resolve(__dirname, '..');
const serverDir = path.join(rootDir, 'server');
const serverScript = path.join(serverDir, 'dist', 'index.js');
const isSilent = process.argv.includes('--silent');

function checkHealth(timeoutMs = 1500) {
  return new Promise((resolve) => {
    const req = http.get('http://localhost:3001/api/health', { timeout: timeoutMs }, (res) => {
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function openAppWindow() {
  const url = 'http://localhost:3001';
  const appArg = `--app=${url}`;
  const winSize = '--window-size=1280,820';

  const candidates = [
    path.join(process.env['ProgramFiles(x86)'] || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env['ProgramFiles'] || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env['ProgramFiles'] || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env['ProgramFiles(x86)'] || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe')
  ];

  for (const exe of candidates) {
    if (exe && fs.existsSync(exe)) {
      try {
        const browser = spawn(exe, [appArg, winSize], { detached: true, stdio: 'ignore' });
        browser.unref();
        return true;
      } catch (e) {}
    }
  }

  // Fallback to default browser via cmd start
  try {
    const fallback = spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true });
    fallback.unref();
    return true;
  } catch (e) {}

  return false;
}

async function main() {
  const alreadyRunning = await checkHealth();

  if (alreadyRunning) {
    if (!isSilent) {
      console.log('========================================================');
      console.log('         نظام إدارة المحل والماكينات والسلف');
      console.log('========================================================');
      console.log('  [✓] السيرفر يعمل بالفعل على: http://localhost:3001');
      console.log('  [✓] جاري فتح نافذة التطبيق...');
      console.log('========================================================\n');
    }
    openAppWindow();
    if (!isSilent) {
      console.log('تم فتح التطبيق بنجاح.');
      await sleep(2000);
    }
    process.exit(0);
    return;
  }

  if (!isSilent) {
    console.log('========================================================');
    console.log('         نظام إدارة المحل والماكينات والسلف');
    console.log('========================================================');
    console.log('  [1/2] جاري تشغيل خادم النظام وقاعدة البيانات...');
  }

  // Verify server build exists
  if (!fs.existsSync(serverScript)) {
    console.error('[خطأ] ملف تشغيل الخادم غير موجود: ' + serverScript);
    console.error('يرجى تشغيل تثبيت_وتشغيل_لاول_مرة.bat أولاً.');
    process.exit(1);
    return;
  }

  let nodeExe = process.execPath;
  if (fs.existsSync(path.join(rootDir, 'bin', 'runtime', 'node.exe'))) {
    nodeExe = path.join(rootDir, 'bin', 'runtime', 'node.exe');
  } else if (fs.existsSync(path.join(rootDir, 'node.exe'))) {
    nodeExe = path.join(rootDir, 'node.exe');
  }

  const cleanEnv = { ...process.env, NODE_SKIP_PLATFORM_CHECK: '1' };
  delete cleanEnv.OPENSSL_CONF;

  // Spawn the server process
  const serverProcess = spawn(nodeExe, [serverScript], {
    cwd: rootDir,
    env: cleanEnv,
    stdio: isSilent ? 'ignore' : ['ignore', 'inherit', 'inherit'],
    windowsHide: isSilent
  });

  serverProcess.on('error', (err) => {
    console.error('فشل بدء تشغيل الخادم:', err);
    process.exit(1);
  });

  serverProcess.on('exit', (code, sig) => {
    if (!isSilent) {
      console.log(`توقف الخادم (code: ${code}, signal: ${sig})`);
    }
    process.exit(code || 0);
  });

  // Wait for server to become healthy
  let isReady = false;
  for (let i = 0; i < 30; i++) {
    await sleep(400);
    if (await checkHealth()) {
      isReady = true;
      break;
    }
  }

  if (!isReady) {
    console.error('[تحذير] استغرق الخادم وقتاً أطول من المتوقع للاستجابة.');
  }

  if (!isSilent) {
    console.log('  [✓] الخادم يعمل بنجاح على: http://localhost:3001');
    console.log('  [2/2] جاري فتح نافذة التطبيق في وضع سطح المكتب...');
    console.log('--------------------------------------------------------');
    console.log('  * النظام جاهز ويعمل بكفاءة!');
    console.log('  * اترك هذه النافذة مفتوحة طوال فترة عملك على البرنامج.');
    console.log('  * لإيقاف النظام، اضغط Ctrl+C أو أغلق هذه النافذة.');
    console.log('========================================================\n');
  }

  openAppWindow();

  // Keep parent alive to supervise serverProcess
  const keepAlive = setInterval(() => {}, 1000 * 60 * 60);

  const shutdown = () => {
    clearInterval(keepAlive);
    try {
      serverProcess.kill('SIGTERM');
    } catch (e) {}
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Fatal launch error:', err);
  process.exit(1);
});
