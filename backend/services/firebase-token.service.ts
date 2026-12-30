import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { ForbiddenError, UnauthorizedError } from '../repositories/errors.ts';
import { envService } from './env.service.ts';

const CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const BOOTSTRAPPED_ADMIN_EMAIL = 'ziyatovzafar98@gmail.com';

let cachedProjectId: string | null = null;
let cachedCerts: Record<string, string> | null = null;
let certsExpiresAt = 0;

function getProjectId(): string | null {
  if (cachedProjectId) return cachedProjectId;
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(cfgPath, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    if (parsed.projectId && parsed.projectId !== 'remixed-project-id') {
      cachedProjectId = parsed.projectId;
      return cachedProjectId;
    }
  } catch {
    // Missing config
  }
  return null;
}

async function fetchGoogleCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && now < certsExpiresAt) {
    return cachedCerts;
  }
  const res = await fetch(CERTS_URL);
  if (!res.ok) {
    throw new UnauthorizedError('Google sertifikatlarini yuklab bo‘lmadi.');
  }
  const cacheControl = res.headers.get('cache-control') ?? '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600 * 1000;
  cachedCerts = (await res.json()) as Record<string, string>;
  certsExpiresAt = now + Math.max(60_000, ttlMs);
  return cachedCerts;
}

function base64UrlDecode(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  return Buffer.from(padded, 'base64');
}

export interface VerifiedFirebaseToken {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  name?: string;
}

export async function verifyFirebaseIdToken(
  token: string,
): Promise<VerifiedFirebaseToken> {
  const projectId = getProjectId();
  if (!projectId) {
    throw new UnauthorizedError('Firebase projectId sozlanmagan.');
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new UnauthorizedError('Yaroqsiz Firebase ID token formati.');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  let header: { alg?: string; kid?: string };
  let payload: {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };

  try {
    header = JSON.parse(base64UrlDecode(headerB64).toString('utf8'));
    payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8'));
  } catch {
    throw new UnauthorizedError('Token ma’lumotlarini o‘qib bo‘lmadi.');
  }

  if (header.alg !== 'RS256' || !header.kid) {
    throw new UnauthorizedError('Token algoritmi yoki kid noto‘g‘ri.');
  }

  const certs = await fetchGoogleCerts();
  const cert = certs[header.kid];
  if (!cert) {
    throw new UnauthorizedError('Token imzo kaliti topilmadi.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const validSig = verifier.verify(cert, base64UrlDecode(signatureB64));
  if (!validSig) {
    throw new UnauthorizedError('Firebase ID token imzosi noto‘g‘ri.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (
    payload.aud !== projectId ||
    payload.iss !== `https://securetoken.google.com/${projectId}` ||
    !payload.sub ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec
  ) {
    throw new UnauthorizedError('Firebase ID token muddati tugagan yoki noto‘g‘ri.');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email.toLowerCase() : null,
    emailVerified: payload.email_verified === true,
    name: typeof payload.name === 'string' ? payload.name : undefined,
  };
}

export interface FirebaseAuthRequest extends Request {
  firebaseUser?: VerifiedFirebaseToken;
}

export async function requireFirebaseAdmin(
  req: FirebaseAuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      throw new UnauthorizedError('Firebase Auth token talab qilinadi.');
    }
    const token = header.slice('Bearer '.length).trim();
    const user = await verifyFirebaseIdToken(token);
    if (!user.emailVerified || !user.email) {
      throw new ForbiddenError('Tasdiqlangan Google email talab qilinadi.');
    }
    const allowedEmails = new Set([
      BOOTSTRAPPED_ADMIN_EMAIL,
      ...envService.getAdminAllowedEmails(),
    ]);
    if (!allowedEmails.has(user.email)) {
      throw new ForbiddenError('Ushbu Google akkauntga Admin ruxsati berilmagan.');
    }
    req.firebaseUser = user;
    next();
  } catch (err) {
    next(err);
  }
}
