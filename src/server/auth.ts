import jwt from 'jsonwebtoken';

export interface AuthenticatedUser {
  userId: number;
  email: string;
  exp?: number;
}

export function createAuthToken(user: AuthenticatedUser): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not configured');

  return jwt.sign(user, secret, { expiresIn: '7d' });
}

export function verifyAuthHeader(authorization: string | undefined): AuthenticatedUser | null {
  const secret = process.env.JWT_SECRET;
  const match = authorization?.match(/^Bearer\s+(.+)$/i);
  if (!secret || !match) return null;

  try {
    const payload = jwt.verify(match[1], secret, { algorithms: ['HS256'] });
    if (typeof payload === 'string' || !Number.isInteger(payload.userId) || typeof payload.email !== 'string') {
      return null;
    }

    return { userId: payload.userId as number, email: payload.email, exp: payload.exp };
  } catch {
    return null;
  }
}

export const privateHeaders = { 'Cache-Control': 'private, no-store' };

export function sessionCookie(token: string) {
  const secure = process.env.NODE_ENV === 'production' || process.env.VERCEL ? '; Secure' : '';
  return `tc_session=${token}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${token ? 604800 : 0}${secure}`;
}

export function sameSiteRequest(req: Request) {
  const site = req.headers.get('sec-fetch-site');
  return !site || site === 'same-origin';
}

export function verifyRequest(req: Request) {
  const auth = req.headers.get('authorization');
  if (auth) return verifyAuthHeader(auth);
  if (!sameSiteRequest(req)) return null;
  const token = req.headers.get('cookie')?.match(/(?:^|;\s*)tc_session=([^;]+)/)?.[1];
  return token ? verifyAuthHeader('Bearer ' + token) : null;
}
