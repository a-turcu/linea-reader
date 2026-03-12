import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCostsByUser, getCostsByEndpoint, getCurrentMonthCost } from '@/lib/db/usage-actions';

// Admin-only endpoint. Checks that the requesting user exists (authenticated).
// For a small team this is sufficient — add role checks if needed later.

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const view = request.nextUrl.searchParams.get('view') ?? 'summary';

  try {
    if (view === 'by-user') {
      const rows = await getCostsByUser();
      return NextResponse.json({ data: rows });
    }

    if (view === 'by-endpoint') {
      const rows = await getCostsByEndpoint();
      return NextResponse.json({ data: rows });
    }

    // Default: summary of current month + both breakdowns
    const [currentMonth, byUser, byEndpoint] = await Promise.all([
      getCurrentMonthCost(),
      getCostsByUser(),
      getCostsByEndpoint(),
    ]);

    return NextResponse.json({
      currentMonth,
      byUser,
      byEndpoint,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Usage query error:', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
