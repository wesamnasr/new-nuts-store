import { after } from 'next/server';

/**
 * Schedules a post-response background task via Next.js 15 `after()` so Vercel
 * Serverless keeps executing until Telegram/WhatsApp notifications complete.
 * Falls back cleanly when route handlers are invoked directly outside a Next.js request scope (e.g. unit tests).
 */
export function scheduleAfterResponse(task: () => Promise<void>): void {
  try {
    after(task);
  } catch {
    void task().catch((err) => console.error('Background task error:', err));
  }
}
