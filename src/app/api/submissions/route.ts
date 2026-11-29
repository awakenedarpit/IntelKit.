import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthUserId } from '@/lib/auth-helper';
import { getAdminSupabase } from '@/lib/supabase';
import { isValidHttpUrl } from '@/lib/security';
import { scrapeUrl, extractOpportunity } from '@/lib/ingest';
import type { Opportunity, OpportunitySubmission } from '@/lib/types';

const postSchema = z.object({
  url: z.string().url().refine(isValidHttpUrl, 'Must be a valid, publicly reachable HTTP(S) URL'),
  category: z.string().optional(),
  notes: z.string().optional(),
});

function normalizeUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    parsed.hash = '';
    // Normalize trailing slash for root paths
    if (parsed.pathname === '/') parsed.pathname = '';
    return parsed.toString();
  } catch {
    return rawUrl.trim();
  }
}

/**
 * GET /api/submissions
 * Lists community submitted opportunities
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const userOnly = searchParams.get('user_only') === 'true';
  const category = searchParams.get('category');
  const search = searchParams.get('search')?.toLowerCase();

  const db = getAdminSupabase();
  if (!db) {
    return NextResponse.json({ ok: true, opportunities: [], submissions: [] });
  }

  const userId = await getAuthUserId(req);

  // If user_only requested but not logged in, return 401
  if (userOnly && !userId) {
    return NextResponse.json({ error: 'Unauthorized. Sign in to view your submissions.' }, { status: 401 });
  }

  // 1. Fetch from opportunities where is_community = true
  let oppQuery = db
    .from('opportunities')
    .select('*')
    .eq('is_community', true)
    .order('created_at', { ascending: false })
    .limit(100);

  if (userOnly && userId) {
    oppQuery = oppQuery.eq('submitted_by', userId);
  } else {
    oppQuery = oppQuery.eq('visibility_status', 'approved');
  }

  if (category && category !== 'All') {
    oppQuery = oppQuery.eq('category', category);
  }

  const { data: opportunities, error: oppError } = await oppQuery;
  if (oppError) {
    return NextResponse.json({ error: oppError.message }, { status: 500 });
  }

  // 2. Fetch submissions table records
  let subQuery = db
    .from('opportunity_submissions')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);

  if (userOnly && userId) {
    subQuery = subQuery.eq('submitted_by', userId);
  }

  const { data: submissions } = await subQuery;

  // Filter in memory if search query provided
  let filteredOpps = (opportunities || []) as Opportunity[];
  if (search) {
    filteredOpps = filteredOpps.filter(
      o =>
        o.title.toLowerCase().includes(search) ||
        o.organization.toLowerCase().includes(search) ||
        (o.skills && o.skills.some(s => s.toLowerCase().includes(search))),
    );
  }

  return NextResponse.json({
    ok: true,
    total: filteredOpps.length,
    opportunities: filteredOpps,
    submissions: (submissions || []) as OpportunitySubmission[],
  });
}

/**
 * POST /api/submissions
 * Submits a new opportunity URL: validates, scrapes with Firecrawl, extracts with Gemini, persists.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { url, category, notes } = postSchema.parse(body);
    const normalized = normalizeUrl(url);

    const db = getAdminSupabase();
    if (!db) {
      return NextResponse.json({ error: 'Database service is not configured' }, { status: 503 });
    }

    const userId = await getAuthUserId(req);

    // 1. Check for duplicates in opportunities
    const { data: existingOpp } = await db
      .from('opportunities')
      .select('id, title, organization, url, category')
      .or(`url.eq.${normalized},url.eq.${url}`)
      .maybeSingle();

    if (existingOpp) {
      // Record duplicate submission if user is logged in
      if (userId) {
        await db.from('opportunity_submissions').insert({
          id: crypto.randomUUID(),
          submitted_by: userId,
          submitted_url: url,
          opportunity_id: existingOpp.id,
          category: category || existingOpp.category || 'Opportunity',
          submission_status: 'Duplicate',
          moderation_notes: 'Duplicate: URL already exists in opportunities catalog.',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
      }

      return NextResponse.json(
        {
          ok: false,
          duplicate: true,
          message: `This opportunity is already cataloged as "${existingOpp.title}" (${existingOpp.organization}).`,
          existingOpportunity: existingOpp,
        },
        { status: 409 },
      );
    }

    // 2. Check for recent pending submissions for the same URL
    const { data: pendingSub } = await db
      .from('opportunity_submissions')
      .select('id, submitted_url, submission_status')
      .eq('submitted_url', url)
      .in('submission_status', ['Pending', 'Processing', 'Approved'])
      .maybeSingle();

    if (pendingSub) {
      return NextResponse.json(
        {
          ok: false,
          duplicate: true,
          message: 'This link has already been submitted and is currently being processed or verified.',
        },
        { status: 409 },
      );
    }

    // 3. Scrape webpage with Firecrawl
    let scraped: { markdown: string; title: string; description: string; url: string };
    try {
      scraped = await scrapeUrl(url);
    } catch (scrapeErr) {
      const errMessage = scrapeErr instanceof Error ? scrapeErr.message : 'Webpage scraping failed';

      // Persist failed submission if user is authenticated
      if (userId) {
        await db.from('opportunity_submissions').insert({
          id: crypto.randomUUID(),
          submitted_by: userId,
          submitted_url: url,
          category: category || 'Opportunity',
          submission_status: 'Rejected',
          moderation_notes: `Scrape error: ${errMessage}`,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
      }

      return NextResponse.json(
        {
          error: `Could not retrieve opportunity page content: ${errMessage}. Verify the URL is publicly accessible without login.`,
        },
        { status: 422 },
      );
    }

    // 4. Extract structured opportunity with AI
    let opportunity: Opportunity;
    try {
      opportunity = await extractOpportunity({
        url,
        markdown: scraped.markdown,
        pageTitle: scraped.title,
        submittedBy: userId || undefined,
        isCommunity: true,
        visibilityStatus: 'approved',
        category: category || undefined,
      });
    } catch (extractErr) {
      const errMessage = extractErr instanceof Error ? extractErr.message : 'AI extraction failed';

      if (userId) {
        await db.from('opportunity_submissions').insert({
          id: crypto.randomUUID(),
          submitted_by: userId,
          submitted_url: url,
          category: category || 'Opportunity',
          submission_status: 'Rejected',
          moderation_notes: `Extraction error: ${errMessage}`,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
      }

      return NextResponse.json(
        { error: `AI analysis failed: ${errMessage}` },
        { status: 502 },
      );
    }

    // 5. Persist submission record
    const submissionId = crypto.randomUUID();
    const submissionRecord: OpportunitySubmission = {
      id: submissionId,
      submitted_by: userId || null,
      submitted_url: url,
      opportunity_id: opportunity.id,
      category: opportunity.category || category || 'Community',
      submission_status: 'Approved',
      moderation_notes: notes ? `User note: ${notes}` : 'Extracted and verified by IntelKit AI',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      opportunity,
    };

    const { error: subInsertError } = await db.from('opportunity_submissions').insert({
      id: submissionId,
      submitted_by: userId || null,
      submitted_url: url,
      opportunity_id: opportunity.id,
      category: opportunity.category || category || 'Community',
      submission_status: 'Approved',
      moderation_notes: submissionRecord.moderation_notes,
      created_at: submissionRecord.created_at,
      updated_at: submissionRecord.updated_at,
    });

    if (subInsertError) {
      // Non-fatal if opportunity was already saved
      console.warn('Could not save submission tracking row:', subInsertError.message);
    }

    return NextResponse.json(
      {
        ok: true,
        submission: submissionRecord,
        opportunity,
        message: 'Opportunity successfully extracted and added to Community Pool!',
      },
      { status: 201 },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid request payload';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
