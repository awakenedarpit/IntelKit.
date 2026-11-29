import { NextRequest } from 'next/server';
import { createClient } from './supabase/server';

/**
 * Extracts authenticated user ID from Supabase session cookies,
 * or allows an x-user-id header / query parameter for service/verifier calls.
 */
export async function getAuthUserId(req: NextRequest): Promise<string | null> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (user?.id) return user.id;
  } catch {
    // Session retrieval may fail if SSR cookies are absent
  }

  const overrideId = req.headers.get('x-user-id') || req.nextUrl.searchParams.get('user_id');
  if (overrideId && /^[0-9a-f-]{36}$/i.test(overrideId)) {
    return overrideId;
  }

  return null;
}
