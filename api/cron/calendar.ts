import { syncDailyCalendar } from '../news.js';

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ success: false, message: 'Unauthorized scheduler request' }, { status: 401 });
  }
  try {
    const result = await syncDailyCalendar();
    return Response.json({ success: true, ...result });
  } catch (error) {
    return Response.json({ success: false, message: error instanceof Error ? error.message : 'Calendar sync failed' }, { status: 502 });
  }
}
