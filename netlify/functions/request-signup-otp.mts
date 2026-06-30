import type { Config } from '@netlify/functions';
import { createHash, randomInt } from 'node:crypto';
import { lt } from 'drizzle-orm';
import nodemailer from 'nodemailer';
import { database } from '../../db/index.js';
import { emailOtps } from '../../db/schema.js';

const OTP_TTL_MINUTES = 10;

const json = (body: Record<string, unknown>, status = 200) =>
  Response.json(body, { status });

const normalizeEmail = (value: unknown) =>
  typeof value === 'string' ? value.trim().toLowerCase() : '';

const hashCode = (email: string, code: string) =>
  createHash('sha256').update(`${email}:${code}:${process.env.OTP_HASH_SECRET ?? 'triopy-otp'}`).digest('hex');

const createTransport = () => {
  if (process.env.SMTP_HOST) {
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: process.env.SMTP_USER && process.env.SMTP_PASS
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
    });
  }

  if (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) {
    return nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.GMAIL_USER,
        pass: process.env.GMAIL_APP_PASSWORD,
      },
    });
  }

  return null;
};

export default async (req: Request) => {
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  const { email: rawEmail } = await req.json().catch(() => ({ email: '' }));
  const email = normalizeEmail(rawEmail);

  if (!email.endsWith('@gmail.com')) {
    return json({ error: 'Please use a Gmail address.' }, 400);
  }

  const transporter = createTransport();
  if (!transporter) {
    return json({ error: 'Email delivery is not configured.' }, 500);
  }

  const code = String(randomInt(100000, 1000000));
  const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000);

  await database.delete(emailOtps).where(lt(emailOtps.expiresAt, new Date()));
  await database.insert(emailOtps).values({
    email,
    codeHash: hashCode(email, code),
    expiresAt,
  });

  await transporter.sendMail({
    from: process.env.MAIL_FROM ?? process.env.GMAIL_USER ?? process.env.SMTP_USER,
    to: email,
    subject: 'Your Triopy verification code',
    text: `Your Triopy verification code is ${code}. It expires in ${OTP_TTL_MINUTES} minutes.`,
  });

  return json({ ok: true });
};

export const config: Config = {
  path: '/api/auth/request-signup-otp',
};
