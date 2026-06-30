import type { Config } from '@netlify/functions';
import { createHash, timingSafeEqual } from 'node:crypto';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { database } from '../../db/index.js';
import { emailOtps } from '../../db/schema.js';

const MAX_ATTEMPTS = 5;

const json = (body: Record<string, unknown>, status = 200) =>
  Response.json(body, { status });

const normalizeEmail = (value: unknown) =>
  typeof value === 'string' ? value.trim().toLowerCase() : '';

const hashCode = (email: string, code: string) =>
  createHash('sha256').update(`${email}:${code}:${process.env.OTP_HASH_SECRET ?? 'triopy-otp'}`).digest('hex');

const hashesMatch = (expected: string, actual: string) => {
  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(actual);
  return expectedBuffer.length === actualBuffer.length && timingSafeEqual(expectedBuffer, actualBuffer);
};

export default async (req: Request) => {
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  const body = await req.json().catch(() => ({ email: '', otp: '' }));
  const email = normalizeEmail(body.email);
  const otp = typeof body.otp === 'string' ? body.otp.trim() : '';

  if (!email.endsWith('@gmail.com') || !/^\d{6}$/.test(otp)) {
    return json({ error: 'Enter the 6-digit code sent to your Gmail address.' }, 400);
  }

  const [record] = await database
    .select()
    .from(emailOtps)
    .where(and(
      eq(emailOtps.email, email),
      gt(emailOtps.expiresAt, new Date()),
      isNull(emailOtps.verifiedAt),
    ))
    .orderBy(desc(emailOtps.createdAt))
    .limit(1);

  if (!record || record.attempts >= MAX_ATTEMPTS) {
    return json({ error: 'The code is invalid or expired.' }, 400);
  }

  const codeHash = hashCode(email, otp);
  if (!hashesMatch(record.codeHash, codeHash)) {
    await database
      .update(emailOtps)
      .set({ attempts: record.attempts + 1 })
      .where(eq(emailOtps.id, record.id));

    return json({ error: 'The code is invalid or expired.' }, 400);
  }

  await database
    .update(emailOtps)
    .set({ verifiedAt: new Date() })
    .where(eq(emailOtps.id, record.id));

  return json({ ok: true });
};

export const config: Config = {
  path: '/api/auth/verify-signup-otp',
};
