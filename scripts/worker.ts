import dotenv from 'dotenv';

dotenv.config();

/**
 * Local & Scheduled Background Worker CLI
 * Processes bounded automation batches via /api/worker/tick or direct engine execution.
 * Usage: npm run worker
 */
async function runWorkerTick() {
  const baseUrl = process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
    ? process.env.APP_URL.replace(/\/$/, '')
    : `http://localhost:${process.env.PORT || 3000}`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (process.env.WORKER_CRON_SECRET) {
    headers.Authorization = `Bearer ${process.env.WORKER_CRON_SECRET}`;
  }

  console.log(`[worker] Triggering bounded batch tick at ${baseUrl}/api/worker/tick`);
  const res = await fetch(`${baseUrl}/api/worker/tick`, {
    method: 'POST',
    headers,
  });

  if (!res.ok) {
    const text = await res.text();
    console.error(`[worker] Tick failed (${res.status}): ${text}`);
    process.exit(1);
  }

  const data = await res.json();
  console.log('[worker] Tick complete:', JSON.stringify(data));
}

runWorkerTick().catch((err) => {
  console.error('[worker] Fatal error:', err);
  process.exit(1);
});
