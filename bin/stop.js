const { execSync } = require('child_process');

console.log('========================================================');
console.log('               إيقاف تشغيل سيرفر النظام');
console.log('========================================================\n');

try {
  const output = execSync('netstat -ano | findstr :3001', { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  const lines = output.trim().split('\n');
  const pids = new Set();
  for (const line of lines) {
    const parts = line.trim().split(/\s+/);
    if (parts.length >= 5 && parts[1].includes(':3001') && parts[3] === 'LISTENING') {
      pids.add(parts[4]);
    }
  }
  
  if (pids.size === 0) {
    console.log('السيرفر غير مشغل حالياً (المنفذ 3001 متاح).');
  } else {
    for (const pid of pids) {
      try {
        execSync(`taskkill /F /PID ${pid}`, { stdio: 'ignore' });
        console.log(`[✓] تم إيقاف عملية السيرفر بنجاح (PID: ${pid})`);
      } catch (err) {
        console.log(`[!] تعذر إيقاف العملية (PID: ${pid})`);
      }
    }
  }
} catch (e) {
  console.log('السيرفر غير مشغل حالياً (المنفذ 3001 متاح).');
}

console.log('\n========================================================');
