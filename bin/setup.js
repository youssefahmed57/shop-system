const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

console.log('========================================================');
console.log('        نظام إدارة المحل والماكينات والسلف');
console.log('         التثبيت والتجهيز الشامل لأول مرة');
console.log('========================================================\n');

const rootDir = path.resolve(__dirname, '..');
const serverDir = path.join(rootDir, 'server');
const clientDir = path.join(rootDir, 'client');
const binDir = path.join(rootDir, 'bin');

function run(cmd, cwd, stepName) {
  console.log(`[...] ${stepName}...`);
  execSync(cmd, { cwd, stdio: 'inherit' });
  console.log(`[✓] تم بنجاح: ${stepName}\n`);
}

try {
  // Check if server and client are already pre-compiled
  const serverDistExists = fs.existsSync(path.join(serverDir, 'dist', 'index.js'));
  const clientDistExists = fs.existsSync(path.join(clientDir, 'dist', 'index.html'));

  if (serverDistExists && clientDistExists) {
    console.log('[✓] ملفات النظام مجهزة ومبنية مسبقاً (Ready to run).');
  } else {
    // Step 1: Server dependencies & build
    if (!fs.existsSync(path.join(serverDir, 'node_modules'))) {
      run('npm install', serverDir, 'تثبيت حزم الخادم (Server Dependencies)');
    }
    run('npm run build', serverDir, 'بناء كود الخادم (Server Build)');

    // Step 2: Client dependencies & build
    if (!fs.existsSync(path.join(clientDir, 'node_modules'))) {
      run('npm install', clientDir, 'تثبيت حزم الواجهة (Client Dependencies)');
    }
    run('npm run build', clientDir, 'بناء وتجهيز الواجهة (Client Build)');
  }

  // Step 3: Desktop Shortcut
  console.log('[...] إنشاء اختصار سطح المكتب...');
  try {
    execSync('cscript //Nologo create-shortcut.vbs', { cwd: binDir, stdio: 'inherit' });
    console.log('[✓] تم إنشاء اختصار سطح المكتب (Shop-System.lnk)\n');
  } catch (e) {
    console.log('[-] تعذر إنشاء الاختصار تلقائياً (يمكنك تشغيل النظام مباشرة من الملف).');
  }

  console.log('========================================================');
  console.log('          اكتمل التثبيت والتجهيز بنجاح 100%!');
  console.log('========================================================\n');
} catch (err) {
  console.error('\n[خطأ أثناء التثبيت والتجهيز]:', err.message);
  process.exit(1);
}
