import { Router, Response } from 'express';
import { db } from '../db';
import { DB_PATH, DB_DIR } from '../db-wrapper';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import path from 'path';
import fs from 'fs';
import bcrypt from 'bcryptjs';

const router = Router();
router.use(authMiddleware);

router.get('/', (req: AuthRequest, res: Response) => {
  const settings = db.prepare('SELECT * FROM settings').all() as any[];
  const obj: Record<string, string> = {};
  settings.forEach(s => {
    obj[s.key] = s.value;
  });
  res.json(obj);
});

router.put('/', (req: AuthRequest, res: Response) => {
  const updates = req.body as Record<string, string>;
  const upsert = db.prepare(`
    INSERT INTO settings (key, value, updated_at)
    VALUES (?, ?, datetime('now', '+2 hours'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `);

  const updateTx = db.transaction(() => {
    for (const [key, value] of Object.entries(updates)) {
      upsert.run(key, String(value));
    }
  });
  updateTx();

  res.json({ success: true, message: 'تم حفظ الإعدادات بنجاح' });
});

// Backup database
router.get('/backup', (req: AuthRequest, res: Response) => {
  const dbPath = DB_PATH;
  if (!fs.existsSync(dbPath)) {
    return res.status(404).json({ error: 'ملف قاعدة البيانات غير موجود' });
  }
  
  // Checkpoint WAL into the main database file before streaming
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch (e) {
    console.error('Checkpoint error:', e);
  }

  const backupName = `shop_backup_${new Date().toISOString().replace(/[:.]/g, '-')}.db`;
  res.setHeader('Content-Disposition', `attachment; filename="${backupName}"`);
  res.setHeader('Content-Type', 'application/octet-stream');
  fs.createReadStream(dbPath).pipe(res);
});

// Restore database
router.post('/restore', (req: AuthRequest, res: Response) => {
  try {
    let backupBuffer: Buffer | null = null;

    if (req.body && req.body.backup_base64) {
      backupBuffer = Buffer.from(req.body.backup_base64, 'base64');
    } else if (Buffer.isBuffer(req.body) && req.body.length > 0) {
      backupBuffer = req.body;
    }

    if (!backupBuffer || backupBuffer.length === 0) {
      return res.status(400).json({ error: 'لم يتم إرسال ملف النسخة الاحتياطية' });
    }

    const tempPath = path.join(DB_DIR, `restore_temp_${Date.now()}.db`);
    fs.writeFileSync(tempPath, backupBuffer);

    // Call restore
    (db as any).restore(tempPath);

    // Clean temp file
    try { fs.unlinkSync(tempPath); } catch {}

    res.json({ success: true, message: 'تم استعادة قاعدة البيانات بنجاح' });
  } catch (err: any) {
    res.status(500).json({ error: 'فشل استعادة قاعدة البيانات: ' + (err.message || 'ملف غير صالح') });
  }
});

// Reset all operations (protected by admin password)
router.post('/reset-operations', (req: AuthRequest, res: Response) => {
  const { admin_password } = req.body;
  const admin = db.prepare("SELECT * FROM users WHERE username = 'admin' LIMIT 1").get() as any;
  if (!admin_password || !bcrypt.compareSync(String(admin_password), admin.password_hash)) {
    return res.status(403).json({ error: 'كلمة مرور المدير غير صحيحة. عملية تصفير البيانات مخصصة للمدير فقط.' });
  }

  const resetTx = db.transaction(() => {
    db.prepare('DELETE FROM transactions').run();
    db.prepare('DELETE FROM cashbox').run();
    db.prepare('DELETE FROM loan_payments').run();
    db.prepare('DELETE FROM fee_accruals').run();
    db.prepare('DELETE FROM loans').run();
    db.prepare('DELETE FROM expenses').run();
    db.prepare('DELETE FROM machine_replenishments').run();
    db.prepare('DELETE FROM machine_audit').run();
    db.prepare('DELETE FROM customers').run();
    db.prepare(`
      UPDATE machines SET
        opening_balance = 0,
        current_balance = 0,
        total_withdrawn = 0,
        total_profit = 0,
        total_transactions = 0,
        updated_at = datetime('now', '+2 hours')
    `).run();
    db.prepare(`
      DELETE FROM sqlite_sequence WHERE name IN (
        'transactions', 'cashbox', 'loan_payments', 'fee_accruals',
        'loans', 'expenses', 'machine_replenishments', 'machine_audit', 'customers'
      )
    `).run();
  });
  resetTx();
  try { db.exec('PRAGMA wal_checkpoint(TRUNCATE);'); } catch {}

  res.json({ success: true, message: 'تم تصفير جميع العمليات والحركات والأرصدة بنجاح.' });
});

export default router;
