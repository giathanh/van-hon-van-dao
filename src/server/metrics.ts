// Basic server metrics, one row per day (Vietnam time). Only counts and totals: no names, emails or tokens.
import crypto from 'node:crypto';
import type { RequestHandler } from 'express';
import { onlineCharacters } from './character.js';
import { chatGuests } from './chat.js';
import { pool } from './db.js';

const SLOW_MS = 500;
const DAY = "(now() at time zone 'Asia/Ho_Chi_Minh')::date";
const empty = () => ({ peak: 0, saveErrors: 0, requests: 0, errors: 0, ms: 0, max: 0, slow: 0 });
let pending = empty(); // counted since the last flush

const online = () => onlineCharacters.size + chatGuests.size;
export const sampleOnline = () => { pending.peak = Math.max(pending.peak, online()); };
export const countSaveError = () => { pending.saveErrors++; };

export const timeApi: RequestHandler = (_req, res, next) => {
  const t0 = performance.now();
  res.once('close', () => {
    const ms = Math.round(performance.now() - t0);
    pending.requests++; pending.ms += ms; pending.max = Math.max(pending.max, ms);
    if (res.statusCode >= 500) pending.errors++;
    if (ms > SLOW_MS) pending.slow++;
  });
  next();
};

export async function flushMetrics() {
  sampleOnline();
  const p = pending; pending = empty();
  try {
    await pool.query(`insert into server_days as d values (${DAY}, $1, $2, $3, $4, $5, $6, $7)
      on conflict (day) do update set peak_online = greatest(d.peak_online, excluded.peak_online),
        save_errors = d.save_errors + excluded.save_errors, api_requests = d.api_requests + excluded.api_requests,
        api_errors = d.api_errors + excluded.api_errors, api_ms_total = d.api_ms_total + excluded.api_ms_total,
        api_ms_max = greatest(d.api_ms_max, excluded.api_ms_max), api_slow = d.api_slow + excluded.api_slow`,
    [p.peak, p.saveErrors, p.requests, p.errors, p.ms, p.max, p.slow]);
  } catch (e) {
    // Keep the counts for the next flush: a database outage is exactly when they matter.
    pending = {
      peak: Math.max(pending.peak, p.peak), saveErrors: pending.saveErrors + p.saveErrors, requests: pending.requests + p.requests,
      errors: pending.errors + p.errors, ms: pending.ms + p.ms, max: Math.max(pending.max, p.max), slow: pending.slow + p.slow,
    };
    throw e;
  }
  // Fold finished days into one row each, so stone_flow only ever holds today.
  await pool.query(`with old as (delete from stone_flow where day < ${DAY} returning day, net)
    insert into stone_days as d select day, coalesce(sum(net) filter (where net > 0), 0), coalesce(-sum(net) filter (where net < 0), 0)
      from old group by day
    on conflict (day) do update set created = d.created + excluded.created, spent = d.spent + excluded.spent`);
}

export function startMetrics() {
  const flush = () => void flushMetrics().catch((e) => console.error('[metrics] flush failed:', e.message));
  setInterval(sampleOnline, 5_000).unref();
  setInterval(flush, 60_000).unref();
}

/** Flushes pending counts and returns the snapshot shared by GET /metrics and the admin overview. */
export async function metricsReport() {
  await flushMetrics();
  const days = await pool.query(`with stones as (
      select day, created, spent from stone_days
      union all
      select day, coalesce(sum(net) filter (where net > 0), 0), coalesce(-sum(net) filter (where net < 0), 0) from stone_flow group by day
    ), totals as (select day, sum(created)::bigint as created, sum(spent)::bigint as spent from stones group by day)
    select to_char(day, 'YYYY-MM-DD') as day, coalesce(d.peak_online, 0) as "peakOnline", coalesce(d.save_errors, 0) as "saveErrors",
      coalesce(d.api_requests, 0) as "apiRequests", coalesce(d.api_errors, 0) as "apiErrors",
      coalesce(d.api_ms_total / nullif(d.api_requests, 0), 0) as "apiAvgMs", coalesce(d.api_ms_max, 0) as "apiMaxMs",
      coalesce(d.api_slow, 0) as "apiSlow", coalesce(t.created, 0) as "stonesCreated", coalesce(t.spent, 0) as "stonesSpent"
    from server_days d full join totals t using (day) order by day desc limit 30`);
  const total = await pool.query(`select (
      (select coalesce(sum(spirit_stones), 0) from characters)
      + (select coalesce(sum(spirit_stones), 0) from mails where claimed_at is null)
      + (select coalesce(sum(current_bid), 0) from auctions where closed_at is null and highest_bidder_id is not null))::bigint as stones`);
  return { online: online(), stonesTotal: total.rows[0].stones, days: days.rows };
}

const digest = (s: string) => crypto.createHash('sha256').update(s).digest();
/** GET /metrics. Off (404) unless METRICS_TOKEN has at least 32 characters. */
export const metricsHandler: RequestHandler = async (req, res) => {
  const token = process.env.METRICS_TOKEN || '';
  if (token.length < 32) { res.status(404).json({ error: 'API không tồn tại' }); return; }
  if (!crypto.timingSafeEqual(digest(req.headers.authorization || ''), digest('Bearer ' + token))) {
    res.status(401).json({ error: 'Sai mã truy cập' }); return;
  }
  res.json(await metricsReport());
};
