import { randomBytes } from 'node:crypto';
import { mkdtemp, rm, rmdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';

const mailbox = (process.env.PIXBUDDY_SMTP_USER || '').trim().toLowerCase();
if (!/^[^\s@]+@163\.com$/.test(mailbox) || !process.env.PIXBUDDY_SMTP_PASSWORD) {
  console.error('Enter the mailbox and authorization code using test-163-mail.ps1.');
  process.exit(1);
}

const temporary = await mkdtemp(path.resolve(os.tmpdir(), 'pixbuddy-163-'));
Object.assign(process.env, {
  D92_DB_PATH: path.join(temporary, 'verification.db'),
  PIXBUDDY_SMTP_HOST: 'smtp.163.com',
  PIXBUDDY_SMTP_PORT: '465',
  PIXBUDDY_SMTP_TLS: 'implicit',
  PIXBUDDY_SMTP_FROM: mailbox,
  PIXBUDDY_EMAIL_OTP_URL: '',
  PIXBUDDY_VERIFICATION_SECRET: randomBytes(32).toString('hex'),
});
let database;
let input;
try {
  const { db } = await import('../server/db/database.ts');
  database = db;
  const { migratePixBuddyAuth, sendVerification, verifyCode } = await import('../server/services/pixbuddyAuth.ts');
  migratePixBuddyAuth();
  await sendVerification({ kind: 'email', value: mailbox }, 'register', '');
  console.log('163 accepted the PixBuddy message. Check your inbox or spam folder.');
  input = createInterface({ input: process.stdin, output: process.stdout });
  const code = await input.question('Enter the 6-digit code from the message: ');
  if (!verifyCode(mailbox, 'register', '', code.trim())) throw new Error('The received code is incorrect or expired.');
  console.log('PASS: a real PixBuddy verification email reached your 163 mailbox.');
} catch (error) {
  console.error(error instanceof Error ? error.message : '163 verification failed.');
  process.exitCode = 1;
} finally {
  input?.close();
  database?.close();
  await rm(path.join(temporary, 'verification.db'), { force: true });
  await rm(path.join(temporary, 'verification.db-shm'), { force: true });
  await rm(path.join(temporary, 'verification.db-wal'), { force: true });
  await rmdir(temporary);
}
