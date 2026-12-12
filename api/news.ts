export async function GET() {
  const apiKey = process.env.RAPIDAPI_KEY;
  if (!apiKey) {
    return Response.json({ success: false, message: 'Economic calendar is not configured' }, { status: 503 });
  }

  const today = new Date();
  const nextWeek = new Date(today);
  nextWeek.setDate(today.getDate() + 7);
  const dateFrom = today.toISOString().slice(0, 10);
  const dateTo = nextWeek.toISOString().slice(0, 10);

  try {
    const response = await fetch(
      `https://multilingual-economic-calendar-api-by-truedata.p.rapidapi.com/economic-events/filter?date_from=${dateFrom}&date_to=${dateTo}&lang=en`,
      {
        headers: {
          'x-rapidapi-host': 'multilingual-economic-calendar-api-by-truedata.p.rapidapi.com',
          'x-rapidapi-key': apiKey,
        },
      },
    );

    if (!response.ok) {
      return Response.json({ success: false, message: 'Economic calendar provider request failed' }, { status: 502 });
    }

    return Response.json({ success: true, data: await response.json() });
  } catch (error) {
    console.error('Error fetching economic calendar:', error);
    return Response.json({ success: false, message: 'Economic calendar is temporarily unavailable' }, { status: 502 });
  }
}
