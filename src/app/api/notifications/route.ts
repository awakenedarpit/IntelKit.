import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthUserId } from '@/lib/auth-helper';
import { getAdminSupabase } from '@/lib/supabase';
import { demoOpportunities } from '@/lib/demo-data';
import type { Opportunity } from '@/lib/types';

const postSchema = z.object({
  id: z.string().uuid().optional(),
  all: z.boolean().optional(),
});

/**
 * GET /api/notifications?unread_only=true
 */
export async function GET(req: NextRequest) {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized. Please sign in.' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const unreadOnly = searchParams.get('unread_only') === 'true';

  const db = getAdminSupabase();
  if (!db) {
    return NextResponse.json({ ok: true, notifications: [], unreadCount: 0 });
  }

  let query = db
    .from('notification_history')
    .select('*')
    .eq('user_id', userId)
    .order('sent_at', { ascending: false })
    .limit(50);

  if (unreadOnly) {
    query = query.eq('delivery_status', 'unread');
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Count unread
  const { count: unreadCount } = await db
    .from('notification_history')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('delivery_status', 'unread');

  // Enrich with opportunity info
  const enriched = (data || []).map((notif) => {
    let opp: Opportunity | undefined;
    if (notif.opportunity_id) {
      opp = demoOpportunities.find(d => d.id === notif.opportunity_id);
    }
    return {
      ...notif,
      opportunity: opp || null,
    };
  });

  return NextResponse.json({
    ok: true,
    notifications: enriched,
    unreadCount: unreadCount || 0,
  });
}

/**
 * POST /api/notifications
 * Body: { id: "uuid", all: boolean }
 * Marks notifications as read
 */
export async function POST(req: NextRequest) {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized. Please sign in.' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = postSchema.parse(body);

    const db = getAdminSupabase();
    if (!db) {
      return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
    }

    if (parsed.all) {
      const { data, error } = await db
        .from('notification_history')
        .update({ delivery_status: 'read' })
        .eq('user_id', userId)
        .eq('delivery_status', 'unread')
        .select();

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true, updatedCount: data?.length || 0 });
    }

    if (parsed.id) {
      const { data, error } = await db
        .from('notification_history')
        .update({ delivery_status: 'read' })
        .eq('id', parsed.id)
        .eq('user_id', userId)
        .select();

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true, updatedCount: data?.length || 0 });
    }

    return NextResponse.json({ error: 'Provide either id or all: true' }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid request payload';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

/**
 * DELETE /api/notifications?id=... or ?all=true
 */
export async function DELETE(req: NextRequest) {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  const all = searchParams.get('all') === 'true';

  const db = getAdminSupabase();
  if (!db) {
    return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
  }

  if (all) {
    const { error } = await db
      .from('notification_history')
      .delete()
      .eq('user_id', userId);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (id) {
    const { error } = await db
      .from('notification_history')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: 'Provide id or all=true parameter' }, { status: 400 });
}
