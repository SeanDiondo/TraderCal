import { db } from '../../src/db/index.js';
import { users } from '../../src/db/schema.js';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = body?.password;
    const name = typeof body?.name === 'string' ? body.name.trim() : '';

    if (!email || !/^\S+@\S+\.\S+$/.test(email) || typeof password !== 'string' || password.length < 8 || !name) {
      return Response.json({ success: false, message: 'Provide a valid email, a name, and a password of at least 8 characters' }, { status: 400 });
    }

    // Check if user already exists
    const existingUser = await db.select().from(users).where(eq(users.email, email));
    if (existingUser.length > 0) {
      return Response.json({ success: false, message: 'User already exists' }, { status: 400 });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create user
    const result = await db.insert(users).values({
      email,
      password: hashedPassword,
      name,
    }).returning();

    return Response.json({ 
      success: true, 
      message: 'User registered successfully',
      user: { id: result[0].id, email: result[0].email, name: result[0].name }
    });
  } catch (error) {
    console.error('Error registering user:', error);
    return Response.json({ success: false, message: 'Error registering user' }, { status: 500 });
  }
}
