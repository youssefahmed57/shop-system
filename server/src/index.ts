import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { initializeDatabase } from './db';
import authRoutes from './routes/auth';
import machineRoutes from './routes/machines';
import transactionRoutes from './routes/transactions';
import customerRoutes from './routes/customers';
import loanRoutes from './routes/loans';
import cashboxRoutes from './routes/cashbox';
import expenseRoutes from './routes/expenses';
import reportRoutes from './routes/reports';
import settingsRoutes from './routes/settings';
import walletRoutes from './routes/wallets';

const app = express();
const PORT = process.env.PORT || 3001;

// Middlewares
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(express.raw({ type: ['application/octet-stream', 'application/x-sqlite3'], limit: '50mb' }));

import { autoAccrueAllDailyFees } from './routes/loans';

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/machines', machineRoutes);
app.use('/api/transactions', transactionRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/loans', loanRoutes);
app.use('/api/cashbox', cashboxRoutes);
app.use('/api/expenses', expenseRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/wallets', walletRoutes);

// Serve frontend in production
const frontendPath = fs.existsSync(path.resolve(__dirname, '../../client/dist'))
  ? path.resolve(__dirname, '../../client/dist')
  : path.resolve(__dirname, '../client/dist');
app.use(express.static(frontendPath));
app.get('*', (req, res) => {
  if (!req.path.startsWith('/api')) {
    res.sendFile(path.join(frontendPath, 'index.html'));
  }
});

async function startServer() {
  await initializeDatabase();

  // Auto-accrue daily fees on server startup
  try {
    const result = autoAccrueAllDailyFees();
    if (result.totalAccruedCount > 0) {
      console.log(`⏰ Auto-accrued daily fees on startup: ${result.totalAccruedCount} fee entries across ${result.affectedLoans} loans.`);
    }
  } catch (e) {
    console.error('Auto-accrue error on startup:', e);
  }

  // Background scheduler: automatically accrue fees every 30 minutes
  setInterval(() => {
    try {
      autoAccrueAllDailyFees();
    } catch (e) {
      console.error('Scheduled auto-accrue error:', e);
    }
  }, 30 * 60 * 1000);

  if (require.main === module) {
    app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  }
}

startServer().catch(err => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});

export default app;
