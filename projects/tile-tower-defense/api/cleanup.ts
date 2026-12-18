import type { IncomingMessage, ServerResponse } from 'node:http';
import { cleanupWorlds } from '../scripts/lib/world-cleanup.js';

export default async function cleanup(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Cache-Control', 'no-store');
  const secret = process.env.CRON_SECRET;
  const token = process.env.SPACETIME_ADMIN_TOKEN;
  if (req.method !== 'GET' || !secret || req.headers.authorization !== `Bearer ${secret}`) {
    res.writeHead(401).end();
    return;
  }
  if (!token) {
    res.writeHead(503).end();
    return;
  }
  try {
    const removed = await cleanupWorlds(`Bearer ${token}`);
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ removed }));
  } catch {
    res.writeHead(503).end();
  }
}
