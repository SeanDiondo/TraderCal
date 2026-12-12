import jwt from 'jsonwebtoken';

export interface AuthenticatedUser {
  userId: number;
  email: string;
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
    const payload = jwt.verify(match[1], secret);
    if (typeof payload === 'string' || !Number.isInteger(payload.userId) || typeof payload.email !== 'string') {
      return null;
    }

    return { userId: payload.userId as number, email: payload.email };
  } catch {
    return null;
  }
}
