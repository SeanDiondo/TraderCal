import { db } from '../src/db/index.js';
import { contacts } from '../src/db/schema.js';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const email = typeof body?.email === 'string' ? body.email.trim() : '';
    const message = typeof body?.message === 'string' ? body.message.trim() : '';

    if (!name || name.length > 255 || !/^\S+@\S+\.\S+$/.test(email) || email.length > 255 || !message) {
      return Response.json({ success: false, message: 'Name, valid email, and message are required' }, { status: 400 });
    }

    const [contact] = await db.insert(contacts).values({ name, email, message }).returning();
    return Response.json({ success: true, data: contact }, { status: 201 });
  } catch (error) {
    console.error('Error saving contact:', error);
    return Response.json({ success: false, message: 'Error saving contact information' }, { status: 500 });
  }
}
