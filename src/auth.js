'use strict';

const crypto = require('crypto');
const express = require('express');
const store = require('./store');
const mailer = require('./mailer');

const SESSION_COOKIE = 'wp_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 200;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
if (!process.env.SESSION_SECRET) {
  console.warn('[auth] SESSION_SECRET is not set — using a temporary key, so sessions reset on restart.');
}

const router = express.Router();

// --- helpers -------------------------------------------------------------

const normalizeEmail = (value) => String(value || '').trim().toLowerCase();

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, n, r, p, saltHex, hashHex] = parts;
  const expected = Buffer.from(hashHex, 'hex');
  if (!expected.length) return false;
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
  });
  return crypto.timingSafeEqual(expected, actual);
}

const newToken = () => crypto.randomBytes(32).toString('hex');
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

function parseCookies(header) {
  const cookies = {};
  for (const part of String(header || '').split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const name = part.slice(0, index).trim();
    if (!name) continue;
    try {
      cookies[name] = decodeURIComponent(part.slice(index + 1).trim());
    } catch {
      cookies[name] = part.slice(index + 1).trim();
    }
  }
  return cookies;
}

function signSession(userId) {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, exp: Date.now() + SESSION_TTL_MS }),
  ).toString('base64url');
  const signature = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function readSession(req) {
  const raw = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (!raw) return null;

  const [payload, signature] = raw.split('.');
  if (!payload || !signature) return null;

  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const provided = Buffer.from(signature);
  const wanted = Buffer.from(expected);
  if (provided.length !== wanted.length || !crypto.timingSafeEqual(provided, wanted)) return null;

  let data;
  try {
    data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!data || typeof data.uid !== 'string' || !(data.exp > Date.now())) return null;
  return data;
}

function setSessionCookie(req, res, userId) {
  const parts = [
    `${SESSION_COOKIE}=${signSession(userId)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (req.protocol === 'https') parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name || '',
    emailVerified: Boolean(user.emailVerified),
    createdAt: user.createdAt,
  };
}

function verificationUrl(req, token) {
  // Behind a proxy the public scheme/host live in the forwarded headers.
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const proto = forwardedProto || req.protocol;
  const host = req.headers['x-forwarded-host'] || req.get('host');
  return `${proto}://${host}/verify?token=${token}`;
}

function sendError(res, status, error, extra) {
  return res.status(status).json({ error, ...extra });
}

// --- routes --------------------------------------------------------------

router.post('/signup', async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body && req.body.email);
    const name = String((req.body && req.body.name) || '').trim().slice(0, 80);
    const password = String((req.body && req.body.password) || '');

    if (!EMAIL_RE.test(email)) return sendError(res, 400, 'Enter a valid email address.');
    if (password.length < MIN_PASSWORD_LENGTH) {
      return sendError(res, 400, `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
    }
    if (password.length > MAX_PASSWORD_LENGTH) {
      return sendError(res, 400, 'That password is too long.');
    }

    const token = newToken();
    try {
      await store.mutate((data) => {
        if (data.users.some((user) => user.email === email)) {
          const error = new Error('An account with this email already exists. Try signing in instead.');
          error.status = 409;
          throw error;
        }
        data.users.push({
          id: crypto.randomUUID(),
          email,
          name,
          passwordHash: hashPassword(password),
          emailVerified: false,
          createdAt: new Date().toISOString(),
          verification: {
            tokenHash: hashToken(token),
            expiresAt: Date.now() + VERIFICATION_TTL_MS,
            sentAt: Date.now(),
          },
        });
      });
    } catch (error) {
      if (error.status) return sendError(res, error.status, error.message);
      throw error;
    }

    const url = verificationUrl(req, token);
    const delivery = await mailer.sendConfirmation({ to: email, name, url });

    res.status(201).json({
      ok: true,
      email,
      verificationRequired: true,
      emailSent: delivery.delivered,
      ...(delivery.delivered ? {} : { devVerifyUrl: url }),
    });
  } catch (error) {
    next(error);
  }
});

router.post('/verify', async (req, res, next) => {
  try {
    const token = String((req.body && req.body.token) || '').trim();
    if (!token) return sendError(res, 400, 'This confirmation link is missing its token.');

    const tokenHash = hashToken(token);
    const outcome = await store.mutate((data) => {
      const user = data.users.find(
        (candidate) => candidate.verification && candidate.verification.tokenHash === tokenHash,
      );
      if (!user) {
        return { error: 'This confirmation link is invalid or has already been used.', status: 400 };
      }
      if (user.verification.expiresAt < Date.now()) {
        return {
          error: 'This confirmation link has expired. Request a new one from the sign-in page.',
          status: 410,
          expired: true,
        };
      }
      user.emailVerified = true;
      delete user.verification;
      return { ok: true, id: user.id, email: user.email };
    });

    if (!outcome.ok) return sendError(res, outcome.status, outcome.error, { expired: outcome.expired });
    setSessionCookie(req, res, outcome.id);
    res.json({ ok: true, email: outcome.email });
  } catch (error) {
    next(error);
  }
});

router.post('/resend', async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body && req.body.email);
    if (!EMAIL_RE.test(email)) return sendError(res, 400, 'Enter a valid email address.');

    const user = store.findByEmail(email);
    if (!user || user.emailVerified) return res.json({ ok: true, emailSent: false });

    const sentAt = (user.verification && user.verification.sentAt) || 0;
    if (Date.now() - sentAt < RESEND_COOLDOWN_MS) {
      return sendError(res, 429, 'Please wait a minute before requesting another email.');
    }

    const token = newToken();
    await store.mutate((data) => {
      const target = data.users.find((candidate) => candidate.id === user.id);
      if (!target) return;
      target.verification = {
        tokenHash: hashToken(token),
        expiresAt: Date.now() + VERIFICATION_TTL_MS,
        sentAt: Date.now(),
      };
    });

    const url = verificationUrl(req, token);
    const delivery = await mailer.sendConfirmation({ to: email, name: user.name, url });

    res.json({
      ok: true,
      emailSent: delivery.delivered,
      ...(delivery.delivered ? {} : { devVerifyUrl: url }),
    });
  } catch (error) {
    next(error);
  }
});

router.post('/signin', (req, res) => {
  const email = normalizeEmail(req.body && req.body.email);
  const password = String((req.body && req.body.password) || '');

  const user = store.findByEmail(email);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return sendError(res, 401, 'Incorrect email or password.');
  }
  if (!user.emailVerified) {
    return sendError(res, 403, 'Please confirm your email address before signing in.', {
      code: 'EMAIL_NOT_VERIFIED',
    });
  }

  setSessionCookie(req, res, user.id);
  res.json({ user: publicUser(user) });
});

router.post('/logout', (req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  const session = readSession(req);
  const user = session && store.findById(session.uid);
  if (!user) return res.json({ user: null });
  res.json({ user: publicUser(user) });
});

module.exports = { router, readSession, publicUser };
