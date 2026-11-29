import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthUserId } from '@/lib/auth-helper';
import { getAdminSupabase } from '@/lib/supabase';
import { demoOpportunities } from '@/lib/demo-data';
import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
  type UserApplication,
  type ActivityHistoryItem,
  type Opportunity,
} from '@/lib/types';

const postSchema = z.object({
  opportunity_id: z.string().min(1),
  application_status: z.enum(APPLICATION_STATUSES).optional(),
  personal_notes: z.string().optional(),
  applied_at: z.string().nullable().optional(),
  opportunity: z.any().optional(),
});

const patchSchema = z.object({
  id: z.string().uuid().optional(),
  opportunity_id: z.string().optional(),
  application_status: z.enum(APPLICATION_STATUSES).optional(),
  personal_notes: z.string().optional(),
  applied_at: z.string().nullable().optional(),
  note_append: z.string().optional(),
});

/**
 * GET /api/applications
 * Returns user applications with enriched opportunity details and summary metrics.
 */
export async function GET(req: NextRequest) {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized. Please sign in.' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const oppId = searchParams.get('opportunity_id');
  const statusFilter = searchParams.get('status');
  const search = searchParams.get('search')?.toLowerCase();

  const db = getAdminSupabase();
  if (!db) {
    return NextResponse.json({ ok: true, applications: [], metrics: emptyMetrics() });
  }

  let query = db
    .from('user_applications')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });

  if (oppId) {
    query = query.eq('opportunity_id', oppId);
  }

  if (statusFilter && statusFilter !== 'All') {
    query = query.eq('application_status', statusFilter);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rawApps = (data || []) as UserApplication[];

  // Fetch all opportunities in one batch if missing from jsonb
  const enrichedApps = rawApps.map((app) => {
    let opp = app.opportunity;
    if (!opp) {
      opp = demoOpportunities.find(d => d.id === app.opportunity_id) || null;
    }
    return {
      ...app,
      opportunity: opp,
    };
  });

  // Filter by search query if provided
  let filteredApps = enrichedApps;
  if (search) {
    filteredApps = enrichedApps.filter((app) => {
      const oppTitle = app.opportunity?.title?.toLowerCase() || '';
      const oppOrg = app.opportunity?.organization?.toLowerCase() || '';
      const notes = (app.personal_notes || '').toLowerCase();
      return oppTitle.includes(search) || oppOrg.includes(search) || notes.includes(search);
    });
  }

  // Calculate summary metrics across all applications of this user
  const metrics = calculateMetrics(enrichedApps);

  return NextResponse.json({
    ok: true,
    total: filteredApps.length,
    applications: filteredApps,
    metrics,
  });
}

/**
 * POST /api/applications
 * Starts tracking an opportunity or updates an existing application record
 */
export async function POST(req: NextRequest) {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized. Please sign in.' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { opportunity_id: oppId, application_status: statusInput, personal_notes, applied_at, opportunity: passedOpp } = postSchema.parse(body);

    const db = getAdminSupabase();
    if (!db) {
      return NextResponse.json({ error: 'Database service is not configured' }, { status: 503 });
    }

    const nextStatus: ApplicationStatus = statusInput || 'Interested';

    // 1. Resolve Opportunity
    let opp: Opportunity | null = passedOpp || null;
    if (!opp) {
      opp = demoOpportunities.find(d => d.id === oppId) || null;
      if (!opp) {
        const { data: dbOpp } = await db.from('opportunities').select('*').eq('id', oppId).maybeSingle();
        if (dbOpp) opp = dbOpp as Opportunity;
      }
    }

    // 2. Check for existing application
    const { data: existing } = await db
      .from('user_applications')
      .select('*')
      .eq('user_id', userId)
      .eq('opportunity_id', oppId)
      .maybeSingle();

    const nowIso = new Date().toISOString();

    if (existing) {
      // Update existing application
      const currentHistory: ActivityHistoryItem[] = Array.isArray(existing.activity_history) ? existing.activity_history : [];
      let updatedHistory = currentHistory;

      if (existing.application_status !== nextStatus) {
        updatedHistory = [
          {
            id: crypto.randomUUID(),
            action: 'Status Updated',
            from_status: existing.application_status,
            to_status: nextStatus,
            description: `Application status transitioned from ${existing.application_status} to ${nextStatus}`,
            timestamp: nowIso,
          },
          ...currentHistory,
        ];
      }

      const updatePayload = {
        application_status: nextStatus,
        personal_notes: personal_notes !== undefined ? personal_notes : existing.personal_notes,
        applied_at: applied_at !== undefined ? applied_at : (nextStatus === 'Applied' && !existing.applied_at ? nowIso : existing.applied_at),
        activity_history: updatedHistory,
        opportunity: opp || existing.opportunity,
        deadline: opp?.deadline ? `${opp.deadline}T23:59:59Z` : existing.deadline,
        updated_at: nowIso,
      };

      const { data: updated, error: updateError } = await db
        .from('user_applications')
        .update(updatePayload)
        .eq('id', existing.id)
        .select()
        .single();

      if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 });
      return NextResponse.json({ ok: true, application: { ...updated, opportunity: opp || updated.opportunity } });
    }

    // 3. Create fresh application
    const newHistory: ActivityHistoryItem[] = [
      {
        id: crypto.randomUUID(),
        action: 'Application Tracked',
        to_status: nextStatus,
        description: `Added "${opp?.title || 'opportunity'}" to Application Tracker with status: ${nextStatus}`,
        timestamp: nowIso,
      },
    ];

    const insertPayload = {
      id: crypto.randomUUID(),
      user_id: userId,
      opportunity_id: oppId,
      application_status: nextStatus,
      applied_at: applied_at || (nextStatus === 'Applied' ? nowIso : null),
      personal_notes: personal_notes || '',
      activity_history: newHistory,
      opportunity: opp,
      deadline: opp?.deadline ? `${opp.deadline}T23:59:59Z` : null,
      created_at: nowIso,
      updated_at: nowIso,
    };

    const { data: created, error: insertError } = await db
      .from('user_applications')
      .insert(insertPayload)
      .select()
      .single();

    if (insertError) {
      return NextResponse.json({ error: insertError.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, application: { ...created, opportunity: opp } }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid request payload';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

/**
 * PATCH /api/applications
 * Updates status, personal notes, or appends to activity history
 */
export async function PATCH(req: NextRequest) {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = patchSchema.parse(body);

    if (!parsed.id && !parsed.opportunity_id) {
      return NextResponse.json({ error: 'Provide either id or opportunity_id' }, { status: 400 });
    }

    const db = getAdminSupabase();
    if (!db) {
      return NextResponse.json({ error: 'Database service is not configured' }, { status: 503 });
    }

    let query = db.from('user_applications').select('*').eq('user_id', userId);
    if (parsed.id) query = query.eq('id', parsed.id);
    else if (parsed.opportunity_id) query = query.eq('opportunity_id', parsed.opportunity_id);

    const { data: existing, error: fetchErr } = await query.maybeSingle();
    if (fetchErr || !existing) {
      return NextResponse.json({ error: 'Application record not found' }, { status: 404 });
    }

    const nowIso = new Date().toISOString();
    const updatedHistory: ActivityHistoryItem[] = Array.isArray(existing.activity_history) ? [...existing.activity_history] : [];

    // Check status change
    let nextStatus = existing.application_status;
    let appliedAt = existing.applied_at;

    if (parsed.application_status && parsed.application_status !== existing.application_status) {
      nextStatus = parsed.application_status;
      if (nextStatus === 'Applied' && !appliedAt) {
        appliedAt = nowIso;
      }
      updatedHistory.unshift({
        id: crypto.randomUUID(),
        action: 'Status Updated',
        from_status: existing.application_status,
        to_status: nextStatus,
        description: `Stage changed from ${existing.application_status} to ${nextStatus}`,
        timestamp: nowIso,
      });
    }

    // Check notes update
    let personalNotes = existing.personal_notes;
    if (parsed.personal_notes !== undefined) {
      personalNotes = parsed.personal_notes;
      updatedHistory.unshift({
        id: crypto.randomUUID(),
        action: 'Notes Saved',
        description: 'Personal notes updated',
        timestamp: nowIso,
      });
    }

    if (parsed.note_append) {
      personalNotes = personalNotes ? `${personalNotes}\n\n${parsed.note_append}` : parsed.note_append;
      updatedHistory.unshift({
        id: crypto.randomUUID(),
        action: 'Note Added',
        description: parsed.note_append.slice(0, 80),
        timestamp: nowIso,
      });
    }

    if (parsed.applied_at !== undefined) {
      appliedAt = parsed.applied_at;
    }

    const updateFields = {
      application_status: nextStatus,
      applied_at: appliedAt,
      personal_notes: personalNotes,
      activity_history: updatedHistory,
      updated_at: nowIso,
    };

    const { data: updated, error: updateErr } = await db
      .from('user_applications')
      .update(updateFields)
      .eq('id', existing.id)
      .select()
      .single();

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, application: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid request payload';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

/**
 * DELETE /api/applications?id=... or ?opportunity_id=...
 */
export async function DELETE(req: NextRequest) {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  const oppId = searchParams.get('opportunity_id');

  const db = getAdminSupabase();
  if (!db) {
    return NextResponse.json({ error: 'Database service is not configured' }, { status: 503 });
  }

  if (id) {
    const { error } = await db.from('user_applications').delete().eq('id', id).eq('user_id', userId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (oppId) {
    const { error } = await db.from('user_applications').delete().eq('opportunity_id', oppId).eq('user_id', userId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: 'Provide either id or opportunity_id parameter' }, { status: 400 });
}

function emptyMetrics() {
  return {
    total: 0,
    interested: 0,
    saved: 0,
    preparing: 0,
    ready: 0,
    applied: 0,
    under_review: 0,
    shortlisted: 0,
    interview_round: 0,
    selected: 0,
    rejected: 0,
    withdrawn: 0,
  };
}

function calculateMetrics(apps: UserApplication[]) {
  const m = emptyMetrics();
  m.total = apps.length;

  for (const app of apps) {
    switch (app.application_status) {
      case 'Interested': m.interested += 1; break;
      case 'Saved': m.saved += 1; break;
      case 'Preparing': m.preparing += 1; break;
      case 'Ready': m.ready += 1; break;
      case 'Applied': m.applied += 1; break;
      case 'Under Review': m.under_review += 1; break;
      case 'Shortlisted': m.shortlisted += 1; break;
      case 'Interview Round': m.interview_round += 1; break;
      case 'Selected': m.selected += 1; break;
      case 'Rejected': m.rejected += 1; break;
      case 'Withdrawn': m.withdrawn += 1; break;
      default: break;
    }
  }

  return m;
}
