import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthUserId } from '@/lib/auth-helper';
import { getAdminSupabase } from '@/lib/supabase';
import { demoOpportunities } from '@/lib/demo-data';
import {
  evaluateOpportunityFit,
  getSavedFitReport,
  saveFitReport,
  deleteSavedFitReport,
} from '@/lib/ai/fit-report-engine';
import type { Opportunity, StudentProfileInput } from '@/lib/ai/fit-report-engine';

const postSchema = z.object({
  opportunity_id: z.string().min(1),
  regenerate: z.boolean().optional(),
  profile: z.object({
    full_name: z.string().optional(),
    education: z.string().optional(),
    skills: z.union([z.string(), z.array(z.string())]).optional(),
    interests: z.string().optional(),
  }).optional(),
});

/**
 * GET /api/fit-report?opportunity_id=xyz
 * or GET /api/fit-report?all=true
 */
export async function GET(req: NextRequest) {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized. Please sign in to view fit reports.' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const opportunityId = searchParams.get('opportunity_id');
  const all = searchParams.get('all') === 'true';

  const db = getAdminSupabase();

  if (all) {
    if (!db) {
      return NextResponse.json({ reports: [] });
    }
    const { data, error } = await db
      .from('opportunity_fit_reports')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Attach opportunity info if available
    const reportsWithOpportunity = (data || []).map(r => {
      const opp = demoOpportunities.find(d => d.id === r.opportunity_id);
      return { ...r, opportunity: opp || null };
    });

    return NextResponse.json({ reports: reportsWithOpportunity });
  }

  if (!opportunityId) {
    return NextResponse.json({ error: 'Missing opportunity_id query parameter' }, { status: 400 });
  }

  const existingReport = await getSavedFitReport(userId, opportunityId);
  if (!existingReport) {
    return NextResponse.json({ error: 'Report not found for this opportunity', notFound: true }, { status: 404 });
  }

  // Find opportunity metadata to return along with report
  let opp: Opportunity | undefined = demoOpportunities.find(d => d.id === opportunityId);
  if (!opp && db) {
    const { data } = await db.from('opportunities').select('*').eq('id', opportunityId).maybeSingle();
    if (data) opp = data as Opportunity;
  }

  return NextResponse.json({
    ok: true,
    report: { ...existingReport, opportunity: opp || null },
  });
}

/**
 * POST /api/fit-report
 * Generates or regenerates an AI Fit Report
 */
export async function POST(req: NextRequest) {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized. Please sign in to generate a fit report.' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = postSchema.parse(body);
    const { opportunity_id: oppId, regenerate, profile: providedProfile } = parsed;

    // Check if report already exists and regenerate is not requested
    if (!regenerate) {
      const existing = await getSavedFitReport(userId, oppId);
      if (existing) {
        return NextResponse.json({ ok: true, report: existing, cached: true });
      }
    }

    const db = getAdminSupabase();

    // 1. Fetch Opportunity
    let opportunity: Opportunity | undefined = demoOpportunities.find(d => d.id === oppId);
    if (!opportunity && db) {
      const { data } = await db.from('opportunities').select('*').eq('id', oppId).maybeSingle();
      if (data) opportunity = data as Opportunity;
    }

    if (!opportunity) {
      return NextResponse.json({ error: 'Opportunity not found' }, { status: 404 });
    }

    // 2. Fetch User Profile
    let studentProfile: StudentProfileInput = providedProfile || {};
    if (db && (!studentProfile.education || !studentProfile.skills)) {
      const { data: dbProfile } = await db
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (dbProfile) {
        studentProfile = {
          full_name: studentProfile.full_name || dbProfile.full_name || dbProfile.display_name,
          education: studentProfile.education || dbProfile.education,
          skills: studentProfile.skills || dbProfile.skills,
          interests: studentProfile.interests || dbProfile.interests,
        };
      }
    }

    // 3. Run AI / Heuristic evaluation
    const evaluation = await evaluateOpportunityFit({
      profile: studentProfile,
      opportunity,
    });

    // 4. Save to DB
    const saved = await saveFitReport(userId, oppId, evaluation);

    return NextResponse.json({
      ok: true,
      report: { ...saved, opportunity },
      regenerated: Boolean(regenerate),
    }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to evaluate fit report';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

/**
 * DELETE /api/fit-report?opportunity_id=xyz
 */
export async function DELETE(req: NextRequest) {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  let oppId = searchParams.get('opportunity_id');

  if (!oppId) {
    try {
      const body = await req.json();
      oppId = body?.opportunity_id;
    } catch {
      // no body
    }
  }

  if (!oppId) {
    return NextResponse.json({ error: 'Missing opportunity_id parameter' }, { status: 400 });
  }

  const deleted = await deleteSavedFitReport(userId, oppId);
  return NextResponse.json({ ok: deleted });
}
