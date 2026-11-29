import { NextRequest, NextResponse } from 'next/server';
import { getAdminSupabase } from '@/lib/supabase';
import { demoOpportunities } from '@/lib/demo-data';
import type { Opportunity } from '@/lib/types';

function isAuthorizedCron(req: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return false;

  const authHeader = req.headers.get('authorization') || '';
  if (authHeader === `Bearer ${cronSecret}`) return true;

  const customHeader = req.headers.get('x-cron-secret');
  if (customHeader === cronSecret) return true;

  return false;
}

export async function POST(req: NextRequest) {
  return handleWorker(req);
}

export async function GET(req: NextRequest) {
  return handleWorker(req);
}

async function handleWorker(req: NextRequest) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json(
      { error: 'Unauthorized. Valid CRON_SECRET Bearer token or x-cron-secret header is required.' },
      { status: 401 },
    );
  }

  const db = getAdminSupabase();
  if (!db) {
    return NextResponse.json({ error: 'Supabase service role client is not configured.' }, { status: 503 });
  }

  const nowIso = new Date().toISOString();
  let notificationsCreated = 0;
  let skippedDuplicates = 0;
  let processedReminders = 0;

  try {
    // 1. Fetch due reminders (reminder_datetime <= now and is_enabled = true and pending/scheduled)
    const { data: dueReminders, error: remindersError } = await db
      .from('opportunity_reminders')
      .select('*')
      .eq('is_enabled', true)
      .in('delivery_status', ['pending', 'scheduled'])
      .lte('reminder_datetime', nowIso)
      .limit(100);

    if (remindersError) {
      return NextResponse.json({ error: remindersError.message }, { status: 500 });
    }

    if (dueReminders && dueReminders.length > 0) {
      for (const reminder of dueReminders) {
        processedReminders += 1;

        // Check deduplication in notification_history for this reminder_id
        const { data: existingNotification } = await db
          .from('notification_history')
          .select('id')
          .eq('reminder_id', reminder.id)
          .maybeSingle();

        if (existingNotification) {
          // Already created, mark reminder as sent
          await db
            .from('opportunity_reminders')
            .update({ delivery_status: 'sent', updated_at: nowIso })
            .eq('id', reminder.id);
          skippedDuplicates += 1;
          continue;
        }

        // Resolve opportunity details
        let opp: Opportunity | undefined = demoOpportunities.find(d => d.id === reminder.opportunity_id);
        if (!opp) {
          const { data: oppData } = await db
            .from('opportunities')
            .select('*')
            .eq('id', reminder.opportunity_id)
            .maybeSingle();
          if (oppData) opp = oppData as Opportunity;
        }

        const oppTitle = opp?.title || 'Tracked Opportunity';
        const oppOrg = opp?.organization ? ` (${opp.organization})` : '';
        const deadlineStr = opp?.deadline
          ? ` Deadline: ${new Date(opp.deadline + 'T00:00:00Z').toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' })}.`
          : '';

        let reminderLabel = 'Reminder';
        if (reminder.reminder_type === '7_days') reminderLabel = '7-Day Deadline Notice';
        else if (reminder.reminder_type === '3_days') reminderLabel = '3-Day Deadline Notice';
        else if (reminder.reminder_type === '1_day') reminderLabel = 'Final 24-Hour Notice';
        else if (reminder.reminder_type === 'deadline_day') reminderLabel = 'Deadline Today!';

        const title = `${reminderLabel}: ${oppTitle}`;
        const message = `Application deadline for ${oppTitle}${oppOrg} is approaching.${deadlineStr} Complete and submit your application now.`;

        // Insert notification
        const { error: notifError } = await db.from('notification_history').insert({
          id: crypto.randomUUID(),
          user_id: reminder.user_id,
          opportunity_id: reminder.opportunity_id,
          reminder_id: reminder.id,
          notification_channel: 'in_app',
          title,
          message,
          delivery_status: 'unread',
          sent_at: nowIso,
        });

        if (!notifError) {
          notificationsCreated += 1;
          await db
            .from('opportunity_reminders')
            .update({ delivery_status: 'sent', updated_at: nowIso })
            .eq('id', reminder.id);
        }
      }
    }

    // 2. Proactive Application Tracker check:
    // Identify applications whose deadline is within 2 days where no notification was sent in the last 48 hours
    const { data: upcomingApps } = await db
      .from('user_applications')
      .select('*')
      .in('application_status', ['Interested', 'Saved', 'Preparing', 'Ready'])
      .limit(50);

    if (upcomingApps && upcomingApps.length > 0) {
      for (const app of upcomingApps) {
        let opp: Opportunity | undefined = demoOpportunities.find(d => d.id === app.opportunity_id);
        if (!opp) {
          const { data: oppData } = await db
            .from('opportunities')
            .select('*')
            .eq('id', app.opportunity_id)
            .maybeSingle();
          if (oppData) opp = oppData as Opportunity;
        }

        if (opp?.deadline) {
          const deadlineDate = new Date(opp.deadline + 'T23:59:59Z');
          const diffDays = Math.ceil((deadlineDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24));

          if (diffDays >= 0 && diffDays <= 2) {
            // Check if notification already sent in last 48 hours
            const since48h = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
            const { data: recentNotif } = await db
              .from('notification_history')
              .select('id')
              .eq('user_id', app.user_id)
              .eq('opportunity_id', app.opportunity_id)
              .gte('sent_at', since48h)
              .maybeSingle();

            if (!recentNotif) {
              const title = diffDays === 0
                ? `Deadline Today: ${opp.title}`
                : `Deadline in ${diffDays} day${diffDays > 1 ? 's' : ''}: ${opp.title}`;
              const message = `Your tracked application for ${opp.title} (${opp.organization}) is due ${diffDays === 0 ? 'today' : `in ${diffDays} day(s)`}. Current status: ${app.application_status}.`;

              const { error: appNotifErr } = await db.from('notification_history').insert({
                id: crypto.randomUUID(),
                user_id: app.user_id,
                opportunity_id: app.opportunity_id,
                notification_channel: 'in_app',
                title,
                message,
                delivery_status: 'unread',
                sent_at: nowIso,
              });

              if (!appNotifErr) {
                notificationsCreated += 1;
              }
            }
          }
        }
      }
    }

    return NextResponse.json({
      ok: true,
      processedReminders,
      notificationsCreated,
      skippedDuplicates,
      timestamp: nowIso,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Reminder worker execution failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
