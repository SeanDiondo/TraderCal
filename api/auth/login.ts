import { db } from '../../src/db/index.js';
import { users } from '../../src/db/schema.js';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { createAuthToken, privateHeaders, sessionCookie, sameSiteRequest, verifyRequest } from '../../src/server/auth.js';

export function GET(req: Request) {
  const user = verifyRequest(req);
  return Response.json({ expiresAt: (user?.exp ?? 0) * 1000 }, { headers: privateHeaders });
}

export function DELETE(req: Request) {
  if (!sameSiteRequest(req)) return new Response(null, { status: 403 });
  return new Response(null, { status: 204, headers: { ...privateHeaders, 'Set-Cookie': sessionCookie('') } });
}

export async function POST(req: Request) {
  if (!sameSiteRequest(req) || !req.headers.get('content-type')?.startsWith('application/json'))
    return Response.json({ success: false, message: 'Invalid request' }, { status: 403 });
  try {
    const body = await req.json();
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = body?.password;

    if (!email || typeof password !== 'string') {
      return Response.json({ success: false, message: 'Email and password are required' }, { status: 400 });
    }

    // Find user
    const user = await db.select().from(users).where(eq(users.email, email));
    if (user.length === 0) {
      return Response.json({ success: false, message: 'Invalid credentials' }, { status: 401 });
    }

    // Check password
    const isValidPassword = await bcrypt.compare(password, user[0].password);
    if (!isValidPassword) {
      return Response.json({ success: false, message: 'Invalid credentials' }, { status: 401 });
    }

    const token = createAuthToken({ userId: user[0].id, email: user[0].email });

    return Response.json({ success: true }, {
      headers: { ...privateHeaders, 'Set-Cookie': sessionCookie(token) },
    });
  } catch {
    console.error('Error logging in');
    return Response.json({ success: false, message: 'Error logging in' }, { status: 500 });
  }
}
