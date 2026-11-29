'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BriefcaseBusiness,
  Calendar,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  Grid3X3,
  Layers,
  List,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
  CheckCircle2,
  AlertTriangle,
  History,
  FileText,
  Bell,
  ArrowUpRight,
  RefreshCw,
} from 'lucide-react';
import type { Opportunity } from '@/lib/types';
import {
  type TrackerStage,
  type ActivityItem,
  type OpportunityReminder,
  type ReminderType,
  TRACKER_STAGES,
  STAGE_CONFIG,
  getUrgencyInfo,
  normalizeStage,
  calculateReminderDate,
  formatFriendlyDate,
} from '@/lib/tracker-reminders';
import { createClient } from '@/lib/supabase/client';
import { demoOpportunities } from '@/lib/demo-data';

export interface AppTrackerItem {
  id: string;
  user_id?: string;
  opportunity_id: string;
  opportunity: Opportunity;
  application_status: TrackerStage;
  applied_at: string | null;
  deadline: string | null;
  personal_notes: string;
  activity_history: ActivityItem[];
  created_at: string;
  updated_at: string;
  fit_score?: number | null;
}

type ViewMode = 'kanban' | 'list' | 'calendar';

export default function ApplicationTracker() {
  const [items, setItems] = useState<AppTrackerItem[]>([]);
  const [savedPool, setSavedPool] = useState<{ opportunity_id: string; opportunity: Opportunity }[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [successToast, setSuccessToast] = useState('');

  // View state: 'kanban' | 'list' | 'calendar'
  const [viewMode, setViewMode] = useState<ViewMode>('kanban');

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedStageFilter, setSelectedStageFilter] = useState<string>('All');
  const [sortBy, setSortBy] = useState<'deadline_asc' | 'deadline_desc' | 'updated_desc' | 'name_asc'>('deadline_asc');

  // Modals & Drawers
  const [selectedApp, setSelectedApp] = useState<AppTrackerItem | null>(null);
  const [addingModalOpen, setAddingModalOpen] = useState(false);

  // Drag and drop state
  const [draggingAppId, setDraggingAppId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<TrackerStage | null>(null);

  // Calendar View State
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => new Date());

  // Show temporary feedback toast
  function showToast(msg: string) {
    setSuccessToast(msg);
    setTimeout(() => setSuccessToast(''), 3500);
  }

  // Load applications from API or Supabase
  async function loadData() {
    try {
      setLoading(true);
      setMessage('');
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();

      const oppsMap = new Map<string, Opportunity>();
      demoOpportunities.forEach(o => oppsMap.set(o.id, o));

      if (user) {
        // Fetch saved pool for the "Add from saved" option
        const [savedRes, oppsRes] = await Promise.all([
          supabase.from('saved_opportunities').select('opportunity_id, opportunity').eq('user_id', user.id).order('created_at', { ascending: false }),
          supabase.from('opportunities').select('*').limit(150),
        ]);

        if (oppsRes.data) oppsRes.data.forEach((o: Opportunity) => oppsMap.set(o.id, o));
        if (savedRes.data) {
          savedRes.data.forEach((r: { opportunity_id: string; opportunity: Opportunity }) => {
            if (r.opportunity) oppsMap.set(r.opportunity_id, r.opportunity);
          });
          setSavedPool(savedRes.data as { opportunity_id: string; opportunity: Opportunity }[]);
        }

        // Try /api/applications endpoint first
        let apiLoaded = false;
        try {
          const res = await fetch('/api/applications');
          if (res.ok) {
            const json = await res.json();
            const list = (json.applications || json.data || []) as Record<string, unknown>[];
            const formatted: AppTrackerItem[] = list.map(raw => {
              const oppId = String(raw.opportunity_id || '');
              const opp = (raw.opportunity as Opportunity) || oppsMap.get(oppId) || {
                id: oppId,
                title: 'Opportunity',
                organization: 'Organization',
                category: 'General',
                type: 'Opportunity',
                location: 'Remote',
                mode: 'Online',
                deadline: (raw.deadline as string) || null,
                url: '#',
                description: '',
                eligibility: [],
                skills: [],
                source: 'Tracker',
              };
              return {
                id: String(raw.id || `app-${Date.now()}`),
                user_id: user.id,
                opportunity_id: oppId,
                opportunity: opp,
                application_status: normalizeStage((raw.application_status as string) || (raw.status as string)),
                applied_at: (raw.applied_at as string) || null,
                deadline: (raw.deadline as string) || opp.deadline || null,
                personal_notes: String(raw.personal_notes || raw.notes || ''),
                activity_history: Array.isArray(raw.activity_history) ? (raw.activity_history as ActivityItem[]) : [],
                created_at: String(raw.created_at || new Date().toISOString()),
                updated_at: String(raw.updated_at || new Date().toISOString()),
              };
            });
            setItems(formatted);
            apiLoaded = true;
          }
        } catch {
          apiLoaded = false;
        }

        // Fallback to Supabase directly if API not ready
        if (!apiLoaded) {
          // Check user_applications table
          const { data: initialApps, error: dbErr } = await supabase
            .from('user_applications')
            .select('*')
            .eq('user_id', user.id)
            .order('updated_at', { ascending: false });

          let dbApps = initialApps;

          // If user_applications has error or empty, check legacy applications table
          if (dbErr || !dbApps || dbApps.length === 0) {
            const { data: legApps } = await supabase
              .from('applications')
              .select('*')
              .eq('user_id', user.id)
              .order('updated_at', { ascending: false });
            if (legApps && legApps.length > 0) {
              dbApps = legApps;
            }
          }

          if (dbApps && dbApps.length > 0) {
            const formatted: AppTrackerItem[] = dbApps.map((raw: Record<string, unknown>) => {
              const oppId = String(raw.opportunity_id || '');
              const opp = (raw.opportunity as Opportunity) || oppsMap.get(oppId) || {
                id: oppId,
                title: 'Tracked Opportunity',
                organization: 'Organization',
                category: 'General',
                type: 'Opportunity',
                location: 'Remote',
                mode: 'Online',
                deadline: (raw.deadline as string) || null,
                url: '#',
                description: '',
                eligibility: [],
                skills: [],
                source: 'Tracker',
              };
              return {
                id: String(raw.id),
                user_id: user.id,
                opportunity_id: oppId,
                opportunity: opp,
                application_status: normalizeStage((raw.application_status as string) || (raw.status as string)),
                applied_at: (raw.applied_at as string) || null,
                deadline: (raw.deadline as string) || opp.deadline || null,
                personal_notes: String(raw.personal_notes || raw.notes || ''),
                activity_history: Array.isArray(raw.activity_history) ? (raw.activity_history as ActivityItem[]) : [
                  {
                    id: `act-${raw.id}-init`,
                    action: 'Added to Application Tracker',
                    description: 'Initial status: ' + normalizeStage((raw.application_status as string) || (raw.status as string)),
                    details: 'Initial status: ' + normalizeStage((raw.application_status as string) || (raw.status as string)),
                    timestamp: String(raw.created_at || new Date().toISOString()),
                  },
                ],
                created_at: String(raw.created_at || new Date().toISOString()),
                updated_at: String(raw.updated_at || new Date().toISOString()),
              };
            });
            setItems(formatted);
          }
        }
      } else {
        // Guest Demo Data: high quality starter applications covering varied stages
        const starter: AppTrackerItem[] = [
          {
            id: 'demo-app-1',
            user_id: 'guest',
            opportunity_id: demoOpportunities[0].id,
            opportunity: demoOpportunities[0],
            application_status: 'Preparing',
            applied_at: null,
            deadline: demoOpportunities[0].deadline,
            personal_notes: 'Drafting proposal for open source mentoring organizations. Need to review past issues and community guidelines.',
            activity_history: [
              {
                id: 'act-1-1',
                action: 'Opportunity Saved',
                description: 'Discovered in IntelKit Signal Desk',
                details: 'Discovered in IntelKit Signal Desk',
                timestamp: new Date(Date.now() - 4 * 86400000).toISOString(),
              },
              {
                id: 'act-1-2',
                action: 'Moved to Preparing',
                description: 'Began drafting project proposal',
                details: 'Began drafting project proposal',
                timestamp: new Date(Date.now() - 2 * 86400000).toISOString(),
              },
            ],
            created_at: new Date(Date.now() - 4 * 86400000).toISOString(),
            updated_at: new Date(Date.now() - 2 * 86400000).toISOString(),
            fit_score: 88,
          },
          {
            id: 'demo-app-2',
            user_id: 'guest',
            opportunity_id: demoOpportunities[1].id,
            opportunity: demoOpportunities[1],
            application_status: 'Applied',
            applied_at: '2026-10-25',
            deadline: demoOpportunities[1].deadline,
            personal_notes: 'Team submitted prototype for rural logistics problem statement. Awaiting evaluation round.',
            activity_history: [
              {
                id: 'act-2-1',
                action: 'Application Submitted',
                description: 'Uploaded solution deck and registration details',
                details: 'Uploaded solution deck and registration details',
                timestamp: '2026-10-25T14:30:00Z',
              },
            ],
            created_at: '2026-10-20T10:00:00Z',
            updated_at: '2026-10-25T14:30:00Z',
            fit_score: 92,
          },
          {
            id: 'demo-app-3',
            user_id: 'guest',
            opportunity_id: demoOpportunities[2].id,
            opportunity: demoOpportunities[2],
            application_status: 'Shortlisted',
            applied_at: '2026-11-02',
            deadline: demoOpportunities[2].deadline,
            personal_notes: 'Pitch deck accepted for semifinals! Pitch coaching scheduled for next Tuesday.',
            activity_history: [
              {
                id: 'act-3-1',
                action: 'Shortlisted for Semifinals',
                description: 'Invited to regional presentation round',
                details: 'Invited to regional presentation round',
                timestamp: new Date(Date.now() - 1 * 86400000).toISOString(),
              },
            ],
            created_at: '2026-10-15T09:00:00Z',
            updated_at: new Date(Date.now() - 1 * 86400000).toISOString(),
            fit_score: 85,
          },
        ];
        setItems(starter);
      }
    } catch (err) {
      console.error(err);
      setMessage(err instanceof Error ? err.message : 'Could not load your applications.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
  }, []);

  // Sync selectedApp with items array whenever items change
  useEffect(() => {
    if (selectedApp) {
      const refreshed = items.find(i => i.id === selectedApp.id);
      if (refreshed) setSelectedApp(refreshed);
    }
  }, [items, selectedApp]);

  // Update status with activity history record
  async function updateStatus(appId: string, newStage: TrackerStage) {
    const target = items.find(i => i.id === appId);
    if (!target || target.application_status === newStage) return;

    const oldStage = target.application_status;
    const nowIso = new Date().toISOString();

    const activityEntry: ActivityItem = {
      id: `act-${Date.now()}`,
      action: `Status changed from ${oldStage} to ${newStage}`,
      description: `Moved from ${oldStage} to ${newStage}`,
      timestamp: nowIso,
      from_status: oldStage,
      to_status: newStage,
      previousStatus: oldStage,
      newStatus: newStage,
    };

    const updatedHistory = [activityEntry, ...(target.activity_history || [])];
    const appliedDate = newStage === 'Applied' && !target.applied_at ? nowIso.slice(0, 10) : target.applied_at;

    // Optimistic UI update
    setItems(prev =>
      prev.map(item =>
        item.id === appId
          ? {
              ...item,
              application_status: newStage,
              applied_at: appliedDate,
              activity_history: updatedHistory,
              updated_at: nowIso,
            }
          : item
      )
    );

    showToast(`Moved to ${newStage}`);

    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();

      if (user) {
        // Try API
        let apiDone = false;
        try {
          const res = await fetch('/api/applications', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: target.id,
              application_status: newStage,
              applied_at: appliedDate,
              activity_history: updatedHistory,
            }),
          });
          if (res.ok) apiDone = true;
        } catch {
          apiDone = false;
        }

        if (!apiDone) {
          // Update Supabase user_applications or applications
          try {
            await supabase
              .from('user_applications')
              .update({
                application_status: newStage,
                applied_at: appliedDate,
                activity_history: updatedHistory,
                updated_at: nowIso,
              })
              .eq('id', target.id);
          } catch {}

          try {
            await supabase
              .from('applications')
              .update({
                status: newStage,
                applied_at: appliedDate,
                updated_at: nowIso,
              })
              .eq('id', target.id);
          } catch {}
        }
      }
    } catch (err) {
      console.error('Update status error:', err);
    }
  }

  // Update personal notes
  async function updateNotes(appId: string, notes: string) {
    const target = items.find(i => i.id === appId);
    if (!target || target.personal_notes === notes) return;

    const nowIso = new Date().toISOString();
    const entry: ActivityItem = {
      id: `act-${Date.now()}`,
      action: 'Notes updated',
      description: 'Updated personal application notes',
      timestamp: nowIso,
    };
    const updatedHistory = [entry, ...(target.activity_history || [])];

    setItems(prev =>
      prev.map(item =>
        item.id === appId
          ? { ...item, personal_notes: notes, activity_history: updatedHistory, updated_at: nowIso }
          : item
      )
    );

    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        let apiDone = false;
        try {
          const res = await fetch('/api/applications', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: target.id,
              personal_notes: notes,
              activity_history: updatedHistory,
            }),
          });
          if (res.ok) apiDone = true;
        } catch {
          apiDone = false;
        }

        if (!apiDone) {
          try {
            await supabase
              .from('user_applications')
              .update({ personal_notes: notes, activity_history: updatedHistory, updated_at: nowIso })
              .eq('id', target.id);
          } catch {}

          try {
            await supabase
              .from('applications')
              .update({ notes, updated_at: nowIso })
              .eq('id', target.id);
          } catch {}
        }
      }
    } catch (err) {
      console.error('Update notes error:', err);
    }
  }

  // Add custom activity log entry
  async function addCustomActivity(appId: string, text: string) {
    const target = items.find(i => i.id === appId);
    if (!target || !text.trim()) return;

    const nowIso = new Date().toISOString();
    const entry: ActivityItem = {
      id: `act-${Date.now()}`,
      action: text.trim(),
      description: text.trim(),
      timestamp: nowIso,
    };
    const updatedHistory = [entry, ...(target.activity_history || [])];

    setItems(prev =>
      prev.map(item =>
        item.id === appId
          ? { ...item, activity_history: updatedHistory, updated_at: nowIso }
          : item
      )
    );

    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        try {
          await supabase
            .from('user_applications')
            .update({ activity_history: updatedHistory, updated_at: nowIso })
            .eq('id', target.id);
        } catch {}
      }
    } catch (err) {
      console.error(err);
    }
  }

  // Delete tracked application
  async function deleteApplication(appId: string) {
    setItems(prev => prev.filter(i => i.id !== appId));
    if (selectedApp?.id === appId) setSelectedApp(null);
    showToast('Application removed from tracker');

    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        let apiDone = false;
        try {
          const res = await fetch(`/api/applications?id=${appId}`, { method: 'DELETE' });
          if (res.ok) apiDone = true;
        } catch {
          apiDone = false;
        }

        if (!apiDone) {
          try {
            await supabase.from('user_applications').delete().eq('id', appId);
          } catch {}
          try {
            await supabase.from('applications').delete().eq('id', appId);
          } catch {}
        }
      }
    } catch (err) {
      console.error(err);
    }
  }

  // Add opportunity to tracker
  async function addOpportunityToTracker(opp: Opportunity, initialStage: TrackerStage = 'Interested') {
    const existing = items.find(i => i.opportunity_id === opp.id);
    if (existing) {
      setMessage(`"${opp.title}" is already in your tracker under ${existing.application_status}.`);
      return;
    }

    const nowIso = new Date().toISOString();
    const newApp: AppTrackerItem = {
      id: `app-${Date.now()}`,
      user_id: 'user',
      opportunity_id: opp.id,
      opportunity: opp,
      application_status: initialStage,
      applied_at: initialStage === 'Applied' ? nowIso.slice(0, 10) : null,
      deadline: opp.deadline || null,
      personal_notes: '',
      activity_history: [
        {
          id: `act-${Date.now()}`,
          action: `Added to tracker as ${initialStage}`,
          description: `Added to tracker as ${initialStage}`,
          timestamp: nowIso,
        },
      ],
      created_at: nowIso,
      updated_at: nowIso,
    };

    setItems(prev => [newApp, ...prev]);
    setAddingModalOpen(false);
    showToast(`Added ${opp.title} to tracker`);

    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        let apiDone = false;
        try {
          const res = await fetch('/api/applications', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              opportunity_id: opp.id,
              application_status: initialStage,
              opportunity: opp,
              deadline: opp.deadline,
              personal_notes: '',
              activity_history: newApp.activity_history,
            }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.application) {
              setItems(prev => prev.map(item => (item.id === newApp.id ? { ...item, id: data.application.id } : item)));
            }
            apiDone = true;
          }
        } catch {
          apiDone = false;
        }

        if (!apiDone) {
          try {
            const { data } = await supabase
              .from('user_applications')
              .upsert({
                user_id: user.id,
                opportunity_id: opp.id,
                application_status: initialStage,
                opportunity: opp,
                deadline: opp.deadline,
                personal_notes: '',
                activity_history: newApp.activity_history,
                created_at: nowIso,
                updated_at: nowIso,
              })
              .select()
              .single();

            if (data) {
              setItems(prev => prev.map(item => (item.id === newApp.id ? { ...item, id: data.id } : item)));
            }
          } catch {}
        }
      }
    } catch (err) {
      console.error(err);
    }
  }

  // Summary Metrics derived from actual records:
  // Total, Interested, Preparing, Applied, Under Review, Shortlisted, Selected, Rejected, Withdrawn
  const metricCounts = useMemo(() => {
    const counts: Record<string, number> = {
      Total: items.length,
      Interested: 0,
      Preparing: 0,
      Applied: 0,
      'Under Review': 0,
      Shortlisted: 0,
      Selected: 0,
      Rejected: 0,
      Withdrawn: 0,
    };
    items.forEach(item => {
      const stage = item.application_status;
      if (counts[stage] !== undefined) {
        counts[stage]++;
      }
    });
    return counts;
  }, [items]);

  // Categories list for filter
  const categoriesList = useMemo(() => {
    const set = new Set<string>();
    items.forEach(i => {
      if (i.opportunity?.category) set.add(i.opportunity.category);
    });
    return ['All', ...Array.from(set)];
  }, [items]);

  // Filtered & Sorted items
  const filteredItems = useMemo(() => {
    let result = [...items];

    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(
        i =>
          i.opportunity?.title?.toLowerCase().includes(q) ||
          i.opportunity?.organization?.toLowerCase().includes(q) ||
          i.personal_notes?.toLowerCase().includes(q) ||
          i.opportunity?.skills?.some(s => s.toLowerCase().includes(q))
      );
    }

    // Category filter
    if (selectedCategory !== 'All') {
      result = result.filter(i => i.opportunity?.category === selectedCategory);
    }

    // Status filter
    if (selectedStageFilter !== 'All') {
      result = result.filter(i => i.application_status === selectedStageFilter);
    }

    // Sorting
    result.sort((a, b) => {
      if (sortBy === 'deadline_asc') {
        if (!a.deadline) return 1;
        if (!b.deadline) return -1;
        return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
      }
      if (sortBy === 'deadline_desc') {
        if (!a.deadline) return 1;
        if (!b.deadline) return -1;
        return new Date(b.deadline).getTime() - new Date(a.deadline).getTime();
      }
      if (sortBy === 'updated_desc') {
        return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
      }
      if (sortBy === 'name_asc') {
        return (a.opportunity?.title || '').localeCompare(b.opportunity?.title || '');
      }
      return 0;
    });

    return result;
  }, [items, searchQuery, selectedCategory, selectedStageFilter, sortBy]);

  return (
    <div style={{ maxWidth: 1450, margin: '0 auto', paddingBottom: 80 }}>
      {/* Top Page Header */}
      <div className="page-heading" style={{ marginBottom: 20 }}>
        <div>
          <div className="eyebrow" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <BriefcaseBusiness size={12} style={{ color: '#20BF7A' }} />
            APPLICATION TRACKER 2.0
          </div>
          <h1>Opportunity Pipeline</h1>
          <p style={{ maxWidth: 680 }}>
            Track every opportunity from discovery through preparation, review rounds, and selection. Live sync across Kanban, List, and Calendar views.
          </p>
        </div>

        {/* View Switcher & Action Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {/* 3 View Tabs */}
          <div
            style={{
              display: 'inline-flex',
              background: '#fff',
              border: '1px solid #E1E8E4',
              borderRadius: 10,
              padding: 3,
            }}
          >
            <button
              onClick={() => setViewMode('kanban')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                border: 'none',
                background: viewMode === 'kanban' ? '#063D2E' : 'transparent',
                color: viewMode === 'kanban' ? '#fff' : '#5E736A',
                padding: '7px 13px',
                borderRadius: 7,
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
                transition: 'all 0.15s',
              }}
            >
              <Grid3X3 size={14} /> Kanban
            </button>
            <button
              onClick={() => setViewMode('list')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                border: 'none',
                background: viewMode === 'list' ? '#063D2E' : 'transparent',
                color: viewMode === 'list' ? '#fff' : '#5E736A',
                padding: '7px 13px',
                borderRadius: 7,
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
                transition: 'all 0.15s',
              }}
            >
              <List size={14} /> List View
            </button>
            <button
              onClick={() => setViewMode('calendar')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                border: 'none',
                background: viewMode === 'calendar' ? '#063D2E' : 'transparent',
                color: viewMode === 'calendar' ? '#fff' : '#5E736A',
                padding: '7px 13px',
                borderRadius: 7,
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
                transition: 'all 0.15s',
              }}
            >
              <Calendar size={14} /> Calendar
            </button>
          </div>

          <button className="button button-primary" onClick={() => setAddingModalOpen(true)}>
            <Plus size={16} /> Add Opportunity
          </button>
        </div>
      </div>

      {/* Notifications / Toast Feedback */}
      {successToast && (
        <div
          role="status"
          style={{
            background: '#EAF7F1',
            border: '1px solid #A7F3D0',
            color: '#063D2E',
            padding: '11px 16px',
            borderRadius: 9,
            marginBottom: 18,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          <CheckCircle2 size={16} style={{ color: '#20BF7A' }} />
          {successToast}
        </div>
      )}

      {message && (
        <div
          role="alert"
          style={{
            background: '#FEE2E2',
            border: '1px solid #FCA5A5',
            color: '#991B1B',
            padding: '11px 16px',
            borderRadius: 9,
            marginBottom: 18,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontSize: 12,
          }}
        >
          <AlertTriangle size={16} />
          {message}
          <button
            onClick={() => setMessage('')}
            style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', color: '#991B1B' }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* 9 Summary Metric Cards: Total, Interested, Preparing, Applied, Under Review, Shortlisted, Selected, Rejected, Withdrawn */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
          gap: 10,
          marginBottom: 22,
        }}
      >
        {/* Total Metric Card */}
        <div
          onClick={() => setSelectedStageFilter('All')}
          style={{
            background: '#fff',
            border: selectedStageFilter === 'All' ? '2px solid #063D2E' : '1px solid #E1E8E4',
            borderRadius: 11,
            padding: '12px 14px',
            cursor: 'pointer',
            boxShadow: 'var(--shadow)',
            transition: 'all 0.15s',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: '#5E736A' }}>TOTAL</span>
            <Layers size={14} style={{ color: '#063D2E' }} />
          </div>
          <b style={{ fontSize: 20, fontFamily: 'Manrope, sans-serif', color: '#11221C', display: 'block', marginTop: 4 }}>
            {metricCounts.Total}
          </b>
          <span style={{ fontSize: 9, color: '#788A83' }}>All tracked</span>
        </div>

        {/* 8 Stage Cards */}
        {TRACKER_STAGES.map(stage => {
          const cfg = STAGE_CONFIG[stage];
          const isSelected = selectedStageFilter === stage;
          return (
            <div
              key={stage}
              onClick={() => setSelectedStageFilter(isSelected ? 'All' : stage)}
              style={{
                background: '#fff',
                border: isSelected ? `2px solid ${cfg.dotColor}` : '1px solid #E1E8E4',
                borderRadius: 11,
                padding: '12px 14px',
                cursor: 'pointer',
                boxShadow: 'var(--shadow)',
                transition: 'all 0.15s',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 10, fontWeight: 700, color: cfg.color, display: 'flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: cfg.dotColor }} />
                  {stage.toUpperCase()}
                </span>
              </div>
              <b style={{ fontSize: 20, fontFamily: 'Manrope, sans-serif', color: '#11221C', display: 'block', marginTop: 4 }}>
                {metricCounts[stage]}
              </b>
              <span style={{ fontSize: 9, color: '#788A83', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'block' }}>
                {stage === 'Under Review' ? 'Reviewing' : stage}
              </span>
            </div>
          );
        })}
      </div>

      {/* Search, Category, and Sorting Filters Bar */}
      <div className="search-toolbar" style={{ marginBottom: 20 }}>
        {/* Search */}
        <div className="search-box">
          <Search size={15} />
          <input
            type="text"
            placeholder="Search by opportunity name, organization, skills, or personal notes…"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#788A83' }}
            >
              <X size={14} />
            </button>
          )}
        </div>

        {/* Category Filter */}
        <div className="filter-control">
          <span style={{ fontSize: 10, color: '#788A83' }}>Category:</span>
          <select value={selectedCategory} onChange={e => setSelectedCategory(e.target.value)}>
            {categoriesList.map(c => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        {/* Stage Filter */}
        <div className="filter-control">
          <span style={{ fontSize: 10, color: '#788A83' }}>Status:</span>
          <select value={selectedStageFilter} onChange={e => setSelectedStageFilter(e.target.value)}>
            <option value="All">All Stages ({items.length})</option>
            {TRACKER_STAGES.map(s => (
              <option key={s} value={s}>
                {s} ({metricCounts[s]})
              </option>
            ))}
          </select>
        </div>

        {/* Sort */}
        <div className="filter-control">
          <span style={{ fontSize: 10, color: '#788A83' }}>Sort:</span>
          <select value={sortBy} onChange={e => setSortBy(e.target.value as typeof sortBy)}>
            <option value="deadline_asc">Deadline (Soonest)</option>
            <option value="deadline_desc">Deadline (Latest)</option>
            <option value="updated_desc">Recently Updated</option>
            <option value="name_asc">Opportunity Name (A–Z)</option>
          </select>
        </div>

        <button
          onClick={() => void loadData()}
          className="icon-button"
          title="Refresh tracker"
          style={{ width: 38, height: 38, background: '#fff', border: '1px solid #E1E8E4', borderRadius: 9 }}
        >
          <RefreshCw size={15} />
        </button>
      </div>

      {/* Main View Area */}
      {loading ? (
        <div className="empty-state">
          <p>Loading application pipeline…</p>
        </div>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">
            <BriefcaseBusiness size={24} />
          </div>
          <h3>Application Pipeline is Empty</h3>
          <p>Save opportunities from Discover, then track their deadlines, notes, and stages here.</p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
            <Link className="button button-primary" href="/discover">
              Explore Opportunities
            </Link>
            <button className="button button-secondary" onClick={() => setAddingModalOpen(true)}>
              <Plus size={16} /> Add Custom Entry
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* 1. KANBAN VIEW */}
          {viewMode === 'kanban' && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                gap: 14,
                alignItems: 'start',
              }}
            >
              {TRACKER_STAGES.filter(
                stage => selectedStageFilter === 'All' || selectedStageFilter === stage
              ).map(stage => {
                const cfg = STAGE_CONFIG[stage];
                const columnItems = filteredItems.filter(i => i.application_status === stage);
                const isOver = dragOverStage === stage;

                return (
                  <div
                    key={stage}
                    onDragOver={e => {
                      e.preventDefault();
                      setDragOverStage(stage);
                    }}
                    onDragLeave={() => setDragOverStage(null)}
                    onDrop={e => {
                      e.preventDefault();
                      const droppedId = e.dataTransfer.getData('text/plain') || draggingAppId;
                      if (droppedId) {
                        void updateStatus(droppedId, stage);
                      }
                      setDraggingAppId(null);
                      setDragOverStage(null);
                    }}
                    style={{
                      background: isOver ? '#EAF7F1' : '#F1F5F3',
                      border: isOver ? '2px dashed #20BF7A' : '1px solid #E1E8E4',
                      borderRadius: 12,
                      padding: 12,
                      minHeight: 320,
                      transition: 'background 0.15s, border 0.15s',
                    }}
                  >
                    {/* Column Header */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginBottom: 12,
                        padding: '2px 4px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: cfg.dotColor }} />
                        <b style={{ fontSize: 12, color: '#11221C' }}>{stage}</b>
                      </div>
                      <span
                        style={{
                          background: '#fff',
                          border: '1px solid #E1E8E4',
                          color: '#5E736A',
                          fontSize: 10,
                          fontWeight: 700,
                          padding: '2px 7px',
                          borderRadius: 6,
                        }}
                      >
                        {columnItems.length}
                      </span>
                    </div>

                    {/* Column Items */}
                    <div style={{ display: 'grid', gap: 10 }}>
                      {columnItems.length === 0 ? (
                        <div
                          style={{
                            padding: '30px 10px',
                            textAlign: 'center',
                            border: '1px dashed #D5E0D9',
                            borderRadius: 10,
                            color: '#788A83',
                            fontSize: 11,
                          }}
                        >
                          No opportunities in {stage}
                        </div>
                      ) : (
                        columnItems.map(item => {
                          const urgency = getUrgencyInfo(item.deadline);
                          return (
                            <div
                              key={item.id}
                              draggable
                              onDragStart={e => {
                                e.dataTransfer.setData('text/plain', item.id);
                                setDraggingAppId(item.id);
                              }}
                              onDragEnd={() => {
                                setDraggingAppId(null);
                                setDragOverStage(null);
                              }}
                              onClick={() => setSelectedApp(item)}
                              style={{
                                background: '#fff',
                                border: '1px solid #E1E8E4',
                                borderTop: `3px solid ${cfg.dotColor}`,
                                borderRadius: 10,
                                padding: 13,
                                boxShadow: '0 2px 8px rgba(6,61,46,0.04)',
                                cursor: 'grab',
                                transition: 'transform 0.15s, box-shadow 0.15s',
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                                <small style={{ fontSize: 9, color: '#788A83', fontWeight: 600 }}>
                                  {item.opportunity?.organization}
                                </small>
                                <span
                                  style={{
                                    fontSize: 9,
                                    fontWeight: 700,
                                    color: urgency.color,
                                    background: urgency.bg,
                                    border: `1px solid ${urgency.borderColor}`,
                                    padding: '2px 6px',
                                    borderRadius: 5,
                                  }}
                                >
                                  {urgency.badgeText}
                                </span>
                              </div>

                              <h4 style={{ margin: '4px 0 8px', fontSize: 13, fontFamily: 'Manrope, sans-serif', color: '#11221C', lineHeight: 1.4 }}>
                                {item.opportunity?.title}
                              </h4>

                              {/* Tags row */}
                              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 10 }}>
                                <span className="soft-tag" style={{ fontSize: 9, padding: '2px 6px' }}>
                                  {item.opportunity?.category}
                                </span>
                                {item.opportunity?.mode && (
                                  <span className="soft-tag" style={{ fontSize: 9, padding: '2px 6px' }}>
                                    {item.opportunity.mode}
                                  </span>
                                )}
                              </div>

                              {/* Notes preview if present */}
                              {item.personal_notes && (
                                <p
                                  style={{
                                    fontSize: 10,
                                    color: '#5E736A',
                                    background: '#F8FAF9',
                                    padding: '6px 8px',
                                    borderRadius: 6,
                                    margin: '0 0 10px',
                                    lineHeight: 1.4,
                                    display: '-webkit-box',
                                    WebkitLineClamp: 2,
                                    WebkitBoxOrient: 'vertical',
                                    overflow: 'hidden',
                                  }}
                                >
                                  {item.personal_notes}
                                </p>
                              )}

                              {/* Card Footer: Deadline & Move stage dropdown */}
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  borderTop: '1px solid #F1F5F3',
                                  paddingTop: 8,
                                  fontSize: 10,
                                }}
                                onClick={e => e.stopPropagation()}
                              >
                                <span style={{ color: '#788A83', display: 'flex', alignItems: 'center', gap: 4 }}>
                                  <CalendarDays size={12} />
                                  {formatFriendlyDate(item.deadline)}
                                </span>

                                <select
                                  value={item.application_status}
                                  onChange={e => void updateStatus(item.id, e.target.value as TrackerStage)}
                                  style={{
                                    fontSize: 10,
                                    border: '1px solid #D5E0D9',
                                    borderRadius: 6,
                                    padding: '2px 6px',
                                    background: '#fff',
                                    color: '#11221C',
                                  }}
                                >
                                  {TRACKER_STAGES.map(s => (
                                    <option key={s} value={s}>
                                      Move: {s}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 2. LIST VIEW */}
          {viewMode === 'list' && (
            <div
              style={{
                background: '#fff',
                border: '1px solid #E1E8E4',
                borderRadius: 14,
                overflow: 'hidden',
                boxShadow: 'var(--shadow)',
              }}
            >
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 12 }}>
                <thead>
                  <tr style={{ background: '#F8FAF9', borderBottom: '1px solid #E1E8E4', color: '#5E736A', fontSize: 10, letterSpacing: '0.5px' }}>
                    <th style={{ padding: '14px 18px', fontWeight: 700 }}>OPPORTUNITY & ORGANIZATION</th>
                    <th style={{ padding: '14px 14px', fontWeight: 700 }}>CATEGORY</th>
                    <th style={{ padding: '14px 14px', fontWeight: 700 }}>DEADLINE & COUNTDOWN</th>
                    <th style={{ padding: '14px 14px', fontWeight: 700 }}>STAGE</th>
                    <th style={{ padding: '14px 14px', fontWeight: 700 }}>LAST UPDATED</th>
                    <th style={{ padding: '14px 18px', fontWeight: 700, textAlign: 'right' }}>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.map(item => {
                    const urgency = getUrgencyInfo(item.deadline);
                    const cfg = STAGE_CONFIG[item.application_status];

                    return (
                      <tr
                        key={item.id}
                        style={{
                          borderBottom: '1px solid #F1F5F3',
                          transition: 'background 0.15s',
                          cursor: 'pointer',
                        }}
                        onClick={() => setSelectedApp(item)}
                      >
                        {/* Opportunity & Org */}
                        <td style={{ padding: '14px 18px' }}>
                          <b style={{ color: '#11221C', display: 'block', fontSize: 13, fontFamily: 'Manrope, sans-serif' }}>
                            {item.opportunity?.title}
                          </b>
                          <small style={{ color: '#788A83', fontSize: 10 }}>{item.opportunity?.organization}</small>
                        </td>

                        {/* Category */}
                        <td style={{ padding: '14px 14px' }}>
                          <span className="soft-tag" style={{ fontSize: 10 }}>
                            {item.opportunity?.category}
                          </span>
                        </td>

                        {/* Deadline & Urgency */}
                        <td style={{ padding: '14px 14px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: '50%',
                                background: urgency.color,
                                flexShrink: 0,
                              }}
                            />
                            <span style={{ fontWeight: 600, color: '#11221C' }}>
                              {formatFriendlyDate(item.deadline)}
                            </span>
                          </div>
                          <span
                            style={{
                              display: 'inline-block',
                              fontSize: 9,
                              fontWeight: 700,
                              color: urgency.color,
                              marginTop: 2,
                            }}
                          >
                            {urgency.badgeText}
                          </span>
                        </td>

                        {/* Status Dropdown */}
                        <td style={{ padding: '14px 14px' }} onClick={e => e.stopPropagation()}>
                          <select
                            value={item.application_status}
                            onChange={e => void updateStatus(item.id, e.target.value as TrackerStage)}
                            style={{
                              padding: '5px 8px',
                              borderRadius: 6,
                              fontSize: 11,
                              fontWeight: 600,
                              border: `1px solid ${cfg.dotColor}`,
                              background: cfg.bg,
                              color: cfg.color,
                              cursor: 'pointer',
                            }}
                          >
                            {TRACKER_STAGES.map(s => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </td>

                        {/* Updated */}
                        <td style={{ padding: '14px 14px', color: '#788A83', fontSize: 11 }}>
                          {formatFriendlyDate(item.updated_at)}
                        </td>

                        {/* Actions */}
                        <td style={{ padding: '14px 18px', textAlign: 'right' }} onClick={e => e.stopPropagation()}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <button
                              onClick={() => setSelectedApp(item)}
                              className="icon-button"
                              title="View details & notes"
                              style={{ width: 30, height: 30, borderRadius: 6, border: '1px solid #E1E8E4' }}
                            >
                              <Eye size={14} />
                            </button>
                            {item.opportunity?.url && (
                              <a
                                href={item.opportunity.url}
                                target="_blank"
                                rel="noreferrer"
                                className="icon-button"
                                title="Open official opportunity"
                                style={{ width: 30, height: 30, borderRadius: 6, border: '1px solid #E1E8E4' }}
                              >
                                <ExternalLink size={14} />
                              </a>
                            )}
                            <button
                              onClick={() => void deleteApplication(item.id)}
                              className="icon-button"
                              title="Remove from tracker"
                              style={{ width: 30, height: 30, borderRadius: 6, border: '1px solid #FCA5A5', color: '#B91C1C' }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* 3. CALENDAR VIEW */}
          {viewMode === 'calendar' && (
            <CalendarPipelineView
              items={filteredItems}
              monthDate={calendarMonth}
              onPrevMonth={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1))}
              onNextMonth={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1))}
              onToday={() => setCalendarMonth(new Date())}
              onSelectApp={app => setSelectedApp(app)}
            />
          )}
        </>
      )}

      {/* Application Detail Slide-out / Modal Drawer */}
      {selectedApp && (
        <ApplicationDetailDrawer
          app={selectedApp}
          onClose={() => setSelectedApp(null)}
          onStatusChange={newStage => void updateStatus(selectedApp.id, newStage)}
          onNotesChange={notes => void updateNotes(selectedApp.id, notes)}
          onAddActivity={act => void addCustomActivity(selectedApp.id, act)}
          onDelete={() => void deleteApplication(selectedApp.id)}
        />
      )}

      {/* Add Opportunity Modal */}
      {addingModalOpen && (
        <AddOpportunityModal
          onClose={() => setAddingModalOpen(false)}
          savedPool={savedPool}
          trackedOppIds={new Set(items.map(i => i.opportunity_id))}
          onAdd={addOpportunityToTracker}
        />
      )}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Interactive Calendar View Component
// -----------------------------------------------------------------------------
function CalendarPipelineView({
  items,
  monthDate,
  onPrevMonth,
  onNextMonth,
  onToday,
  onSelectApp,
}: {
  items: AppTrackerItem[];
  monthDate: Date;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onToday: () => void;
  onSelectApp: (app: AppTrackerItem) => void;
}) {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();

  // First day of month and total days in month
  const firstDay = new Date(year, month, 1).getDay(); // 0 = Sun
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  // Pre-calculate items per day (YYYY-MM-DD)
  const itemsByDate = useMemo(() => {
    const map = new Map<string, AppTrackerItem[]>();
    items.forEach(item => {
      if (item.deadline) {
        const dateKey = item.deadline.slice(0, 10);
        const list = map.get(dateKey) || [];
        list.push(item);
        map.set(dateKey, list);
      }
    });
    return map;
  }, [items]);

  const monthName = monthDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  // Grid cells: blank cells before day 1 + day cells
  const calendarCells = [];
  for (let i = 0; i < firstDay; i++) {
    calendarCells.push(null);
  }
  for (let day = 1; day <= daysInMonth; day++) {
    calendarCells.push(day);
  }

  const todayStr = new Date().toISOString().slice(0, 10);

  return (
    <div
      style={{
        background: '#fff',
        border: '1px solid #E1E8E4',
        borderRadius: 14,
        overflow: 'hidden',
        boxShadow: 'var(--shadow)',
      }}
    >
      {/* Calendar Top Controls */}
      <div
        style={{
          padding: '16px 20px',
          borderBottom: '1px solid #E1E8E4',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: '#F8FAF9',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <h3 style={{ margin: 0, fontSize: 16, fontFamily: 'Manrope, sans-serif' }}>{monthName}</h3>
          <button
            onClick={onToday}
            className="button button-light"
            style={{ padding: '5px 10px', fontSize: 10, height: 28 }}
          >
            Today
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            onClick={onPrevMonth}
            className="icon-button"
            style={{ width: 32, height: 32, borderRadius: 8, border: '1px solid #E1E8E4' }}
            title="Previous month"
          >
            <ChevronLeft size={16} />
          </button>
          <button
            onClick={onNextMonth}
            className="icon-button"
            style={{ width: 32, height: 32, borderRadius: 8, border: '1px solid #E1E8E4' }}
            title="Next month"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      {/* Days of Week Header */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          borderBottom: '1px solid #E1E8E4',
          background: '#FAFBF9',
          textAlign: 'center',
          fontSize: 10,
          fontWeight: 700,
          color: '#5E736A',
          padding: '10px 0',
        }}
      >
        <span>SUN</span>
        <span>MON</span>
        <span>TUE</span>
        <span>WED</span>
        <span>THU</span>
        <span>FRI</span>
        <span>SAT</span>
      </div>

      {/* Calendar Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          minHeight: 520,
        }}
      >
        {calendarCells.map((dayNum, idx) => {
          if (dayNum === null) {
            return (
              <div
                key={`empty-${idx}`}
                style={{
                  background: '#F9FAF9',
                  borderRight: '1px solid #F1F5F3',
                  borderBottom: '1px solid #F1F5F3',
                }}
              />
            );
          }

          const mm = String(month + 1).padStart(2, '0');
          const dd = String(dayNum).padStart(2, '0');
          const currentCellDate = `${year}-${mm}-${dd}`;
          const isToday = currentCellDate === todayStr;
          const dayItems = itemsByDate.get(currentCellDate) || [];

          return (
            <div
              key={currentCellDate}
              style={{
                borderRight: '1px solid #F1F5F3',
                borderBottom: '1px solid #F1F5F3',
                padding: 8,
                minHeight: 95,
                background: isToday ? '#F0FDF4' : '#fff',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: isToday ? 800 : 600,
                    color: isToday ? '#063D2E' : '#5E736A',
                    background: isToday ? '#20BF7A' : 'transparent',
                    colorScheme: isToday ? 'light' : undefined,
                    padding: isToday ? '2px 6px' : '0',
                    borderRadius: isToday ? 6 : 0,
                  }}
                >
                  {dayNum}
                </span>

                {dayItems.length > 0 && (
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: '50%',
                      background: '#DC2626',
                    }}
                  />
                )}
              </div>

              {/* Day's Opportunity Deadline Cards */}
              <div style={{ display: 'grid', gap: 4, marginTop: 4 }}>
                {dayItems.map(item => {
                  const cfg = STAGE_CONFIG[item.application_status];
                  return (
                    <div
                      key={item.id}
                      onClick={() => onSelectApp(item)}
                      title={`${item.opportunity.title} — ${item.opportunity.organization}`}
                      style={{
                        background: cfg.bg,
                        border: `1px solid ${cfg.dotColor}`,
                        color: cfg.color,
                        padding: '3px 6px',
                        borderRadius: 5,
                        fontSize: 9,
                        fontWeight: 700,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {item.opportunity.title}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Application Detail Slide-out / Modal Drawer Component
// -----------------------------------------------------------------------------
function ApplicationDetailDrawer({
  app,
  onClose,
  onStatusChange,
  onNotesChange,
  onAddActivity,
  onDelete,
}: {
  app: AppTrackerItem;
  onClose: () => void;
  onStatusChange: (newStage: TrackerStage) => void;
  onNotesChange: (notes: string) => void;
  onAddActivity: (act: string) => void;
  onDelete: () => void;
}) {
  const o = app.opportunity;
  const urgency = getUrgencyInfo(app.deadline);
  const cfg = STAGE_CONFIG[app.application_status];

  // Notes state with save feedback
  const [notesVal, setNotesVal] = useState(app.personal_notes || '');
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'dirty'>('saved');

  // Reminders state for this opportunity
  const [reminders, setReminders] = useState<OpportunityReminder[]>([]);

  // Custom activity entry
  const [customActText, setCustomActText] = useState('');

  // Load reminders for this opportunity
  useEffect(() => {
    async function loadOppReminders() {
      try {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          const { data } = await supabase
            .from('opportunity_reminders')
            .select('*')
            .eq('user_id', user.id)
            .eq('opportunity_id', o.id);
          if (data) setReminders(data as OpportunityReminder[]);
        }
      } catch (e) {
        console.error(e);
      }
    }
    void loadOppReminders();
  }, [o.id]);

  // Handle notes change
  function handleNotesChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setNotesVal(e.target.value);
    setSaveStatus('dirty');
  }

  function handleNotesBlur() {
    if (notesVal !== app.personal_notes) {
      setSaveStatus('saving');
      onNotesChange(notesVal);
      setTimeout(() => setSaveStatus('saved'), 600);
    }
  }

  // Quick toggle reminder preset
  async function toggleReminderPreset(type: ReminderType) {
    if (!app.deadline) return;
    const existing = reminders.find(r => r.reminder_type === type);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (existing) {
      // Toggle or delete
      if (user) {
        await supabase.from('opportunity_reminders').delete().eq('id', existing.id);
      }
      setReminders(prev => prev.filter(r => r.id !== existing.id));
    } else {
      const remDate = calculateReminderDate(app.deadline, type);
      if (!remDate) return;
      const newRec: OpportunityReminder = {
        id: `rem-${Date.now()}`,
        user_id: user?.id || 'guest',
        opportunity_id: o.id,
        reminder_datetime: remDate,
        reminder_type: type,
        is_enabled: true,
        delivery_status: 'scheduled',
        created_at: new Date().toISOString(),
      };
      if (user) {
        const { data } = await supabase
          .from('opportunity_reminders')
          .upsert({ ...newRec, user_id: user.id }, { onConflict: 'user_id,opportunity_id,reminder_type' })
          .select()
          .single();
        if (data) newRec.id = data.id;
      }
      setReminders(prev => [...prev, newRec]);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(6, 61, 46, 0.45)',
        backdropFilter: 'blur(3px)',
        zIndex: 120,
        display: 'flex',
        justifyContent: 'flex-end',
      }}
      onClick={onClose}
    >
      {/* Slide-out Panel */}
      <div
        onClick={e => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 620,
          height: '100vh',
          background: '#fff',
          boxShadow: '-10px 0 40px rgba(6,61,46,0.15)',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Drawer Header */}
        <div
          style={{
            padding: '20px 24px',
            borderBottom: '1px solid #E1E8E4',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            background: '#F8FAF9',
            position: 'sticky',
            top: 0,
            zIndex: 10,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span className="soft-tag" style={{ fontSize: 9, padding: '3px 7px' }}>
                {o.category}
              </span>
              <span style={{ fontSize: 11, color: '#788A83' }}>{o.organization}</span>
            </div>
            <h2 style={{ margin: 0, fontSize: 18, fontFamily: 'Manrope, sans-serif', color: '#11221C' }}>
              {o.title}
            </h2>
          </div>

          <button
            onClick={onClose}
            className="icon-button"
            style={{ width: 32, height: 32, borderRadius: 8, background: '#EAEFEA' }}
            title="Close drawer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Drawer Body */}
        <div style={{ padding: '24px', display: 'grid', gap: 24, flex: 1 }}>
          {/* Deadline Countdown Banner */}
          <div
            style={{
              background: urgency.bg,
              border: `1px solid ${urgency.borderColor}`,
              borderRadius: 11,
              padding: '14px 18px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <span style={{ fontSize: 10, fontWeight: 700, color: urgency.color, display: 'block' }}>
                DEADLINE STATUS
              </span>
              <b style={{ fontSize: 14, color: '#11221C', marginTop: 2, display: 'block' }}>
                {urgency.label}
              </b>
              <small style={{ fontSize: 10, color: '#5E736A' }}>
                Official deadline: {formatFriendlyDate(app.deadline)}
              </small>
            </div>
            <span
              style={{
                background: urgency.color,
                color: '#fff',
                fontWeight: 800,
                fontSize: 11,
                padding: '4px 10px',
                borderRadius: 20,
              }}
            >
              {urgency.badgeText}
            </span>
          </div>

          {/* Current Status Updater */}
          <div style={{ background: '#F8FAF9', border: '1px solid #E1E8E4', borderRadius: 12, padding: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: '#11221C' }}>Current Stage</span>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  background: cfg.bg,
                  color: cfg.color,
                  border: `1px solid ${cfg.dotColor}`,
                  padding: '3px 8px',
                  borderRadius: 6,
                }}
              >
                {app.application_status}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
              {TRACKER_STAGES.map(s => {
                const isCur = app.application_status === s;
                const c = STAGE_CONFIG[s];
                return (
                  <button
                    key={s}
                    onClick={() => onStatusChange(s)}
                    style={{
                      border: isCur ? `2px solid ${c.dotColor}` : '1px solid #D5E0D9',
                      background: isCur ? c.bg : '#fff',
                      color: isCur ? c.color : '#5E736A',
                      padding: '7px 4px',
                      borderRadius: 7,
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: 'pointer',
                      textAlign: 'center',
                      transition: 'all 0.15s',
                    }}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Direct Link to Official Opportunity & AI Fit Report */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {o.url && (
              <a
                href={o.url}
                target="_blank"
                rel="noreferrer"
                className="button button-light"
                style={{ border: '1px solid #E1E8E4', fontSize: 11, padding: '10px 14px' }}
              >
                Visit Official Site <ArrowUpRight size={14} />
              </a>
            )}

            <Link
              href={`/opportunities/${encodeURIComponent(o.id)}`}
              className="button button-primary"
              style={{ fontSize: 11, padding: '10px 14px' }}
            >
              <Sparkles size={14} /> View AI Fit Report
            </Link>
          </div>

          {/* Personal Notes Editor */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: '#11221C', display: 'flex', alignItems: 'center', gap: 6 }}>
                <FileText size={14} style={{ color: '#20BF7A' }} />
                Personal Notes & Interview Prep
              </label>
              <span style={{ fontSize: 10, color: saveStatus === 'saved' ? '#10B981' : '#B45309', fontWeight: 600 }}>
                {saveStatus === 'saved' && 'Saved ✓'}
                {saveStatus === 'saving' && 'Saving…'}
                {saveStatus === 'dirty' && 'Unsaved changes'}
              </span>
            </div>
            <textarea
              rows={4}
              value={notesVal}
              onChange={handleNotesChange}
              onBlur={handleNotesBlur}
              placeholder="Record notes on requirements, referral contacts, interview dates, questions asked…"
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 8,
                border: '1px solid #D5E0D9',
                fontSize: 12,
                color: '#11221C',
                lineHeight: 1.6,
                background: '#FAFBF9',
              }}
            />
          </div>

          {/* Deadline Reminders Manager for this Opportunity */}
          <div style={{ background: '#F8FAF9', border: '1px solid #E1E8E4', borderRadius: 12, padding: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: '#11221C', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Bell size={14} style={{ color: '#20BF7A' }} />
                Deadline Reminders for this Opportunity
              </span>
              <Link href="/reminders" style={{ fontSize: 10, color: '#063D2E', fontWeight: 700 }}>
                Manage all ↗
              </Link>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
              {(
                [
                  { type: '7_days', label: '7 days before' },
                  { type: '3_days', label: '3 days before' },
                  { type: '1_day', label: '1 day before' },
                  { type: 'deadline_day', label: 'On deadline' },
                ] as const
              ).map(preset => {
                const isActive = reminders.some(r => r.reminder_type === preset.type);
                return (
                  <button
                    key={preset.type}
                    onClick={() => void toggleReminderPreset(preset.type)}
                    style={{
                      border: isActive ? '1px solid #20BF7A' : '1px solid #D5E0D9',
                      background: isActive ? '#EAF7F1' : '#fff',
                      color: isActive ? '#063D2E' : '#5E736A',
                      padding: '6px 4px',
                      borderRadius: 7,
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: 'pointer',
                      textAlign: 'center',
                    }}
                  >
                    {isActive ? '✓ ' : '+ '}
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Activity History Timeline */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 12 }}>
              <History size={14} style={{ color: '#20BF7A' }} />
              <b style={{ fontSize: 12, color: '#11221C' }}>Activity History Timeline</b>
            </div>

            {/* Custom Log Event Input */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
              <input
                type="text"
                placeholder="Log an event (e.g., Completed coding assessment)…"
                value={customActText}
                onChange={e => setCustomActText(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && customActText.trim()) {
                    onAddActivity(customActText);
                    setCustomActText('');
                  }
                }}
                style={{
                  flex: 1,
                  padding: '7px 10px',
                  borderRadius: 7,
                  border: '1px solid #D5E0D9',
                  fontSize: 11,
                }}
              />
              <button
                className="button button-light"
                style={{ padding: '7px 12px', fontSize: 10 }}
                onClick={() => {
                  if (customActText.trim()) {
                    onAddActivity(customActText);
                    setCustomActText('');
                  }
                }}
              >
                Log Event
              </button>
            </div>

            {/* Timeline Events List */}
            <div style={{ display: 'grid', gap: 10, borderLeft: '2px solid #E1E8E4', paddingLeft: 14, marginLeft: 6 }}>
              {app.activity_history && app.activity_history.length > 0 ? (
                app.activity_history.map(item => (
                  <div key={item.id} style={{ position: 'relative', fontSize: 11 }}>
                    <span
                      style={{
                        position: 'absolute',
                        left: -19,
                        top: 3,
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        background: '#20BF7A',
                        border: '2px solid #fff',
                      }}
                    />
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <strong style={{ color: '#11221C' }}>{item.action}</strong>
                      <span style={{ fontSize: 9, color: '#788A83' }}>{formatFriendlyDate(item.timestamp)}</span>
                    </div>
                    {(item.details || item.description) && (
                      <p style={{ margin: '2px 0 0', color: '#5E736A', fontSize: 10 }}>
                        {item.details || item.description}
                      </p>
                    )}
                  </div>
                ))
              ) : (
                <div style={{ fontSize: 11, color: '#788A83' }}>No activity history recorded yet.</div>
              )}
            </div>
          </div>
        </div>

        {/* Drawer Footer Actions */}
        <div
          style={{
            padding: '16px 24px',
            borderTop: '1px solid #E1E8E4',
            background: '#F8FAF9',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <button
            onClick={onDelete}
            style={{
              background: 'none',
              border: 'none',
              color: '#B91C1C',
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 11,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <Trash2 size={14} /> Remove from Tracker
          </button>

          <button className="button button-light" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Add Opportunity to Tracker Modal
// -----------------------------------------------------------------------------
function AddOpportunityModal({
  onClose,
  savedPool,
  trackedOppIds,
  onAdd,
}: {
  onClose: () => void;
  savedPool: { opportunity_id: string; opportunity: Opportunity }[];
  trackedOppIds: Set<string>;
  onAdd: (opp: Opportunity, stage?: TrackerStage) => void;
}) {
  const [tab, setTab] = useState<'saved' | 'curated'>('saved');
  const [initialStage, setInitialStage] = useState<TrackerStage>('Interested');

  // Available opportunities not yet tracked
  const availableSaved = savedPool.filter(s => !trackedOppIds.has(s.opportunity_id));
  const availableDemo = demoOpportunities.filter(o => !trackedOppIds.has(o.id));

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(6, 61, 46, 0.45)',
        backdropFilter: 'blur(3px)',
        zIndex: 130,
        display: 'grid',
        placeItems: 'center',
        padding: 20,
      }}
    >
      <div
        style={{
          background: '#fff',
          borderRadius: 16,
          width: '100%',
          maxWidth: 580,
          boxShadow: '0 20px 50px rgba(6,61,46,0.2)',
          border: '1px solid #E1E8E4',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '18px 22px',
            borderBottom: '1px solid #E1E8E4',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <span className="eyebrow">NEW ENTRY</span>
            <h3 style={{ margin: '4px 0 0', fontSize: 17, fontFamily: 'Manrope, sans-serif' }}>
              Add Opportunity to Tracker
            </h3>
          </div>
          <button onClick={onClose} className="icon-button" style={{ width: 32, height: 32, borderRadius: 8, background: '#F1F5F3' }}>
            <X size={16} />
          </button>
        </div>

        {/* Tab Switcher & Stage Selection */}
        <div style={{ padding: '16px 22px 0', borderBottom: '1px solid #E1E8E4' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                onClick={() => setTab('saved')}
                style={{
                  border: 'none',
                  background: tab === 'saved' ? '#063D2E' : '#F1F5F3',
                  color: tab === 'saved' ? '#fff' : '#5E736A',
                  padding: '6px 12px',
                  borderRadius: 7,
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                From Saved Bookmarks ({availableSaved.length})
              </button>
              <button
                onClick={() => setTab('curated')}
                style={{
                  border: 'none',
                  background: tab === 'curated' ? '#063D2E' : '#F1F5F3',
                  color: tab === 'curated' ? '#fff' : '#5E736A',
                  padding: '6px 12px',
                  borderRadius: 7,
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Featured Catalog ({availableDemo.length})
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 10, color: '#788A83' }}>Initial Stage:</span>
              <select
                value={initialStage}
                onChange={e => setInitialStage(e.target.value as TrackerStage)}
                style={{
                  padding: '4px 8px',
                  borderRadius: 6,
                  fontSize: 10,
                  border: '1px solid #D5E0D9',
                }}
              >
                {TRACKER_STAGES.map(s => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* List of Available Items */}
        <div style={{ padding: '16px 22px', maxHeight: 380, overflowY: 'auto', display: 'grid', gap: 10 }}>
          {tab === 'saved' &&
            (availableSaved.length === 0 ? (
              <div style={{ padding: '40px 10px', textAlign: 'center', color: '#788A83', fontSize: 12 }}>
                <p>All your saved bookmarks are already tracked.</p>
                <Link className="button button-primary" href="/discover" onClick={onClose} style={{ display: 'inline-flex', marginTop: 10 }}>
                  Discover More Opportunities
                </Link>
              </div>
            ) : (
              availableSaved.map(({ opportunity_id, opportunity }) => (
                <div
                  key={opportunity_id}
                  style={{
                    border: '1px solid #E1E8E4',
                    borderRadius: 10,
                    padding: '12px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <div>
                    <b style={{ fontSize: 12, color: '#11221C', display: 'block' }}>{opportunity.title}</b>
                    <small style={{ fontSize: 10, color: '#788A83' }}>{opportunity.organization}</small>
                  </div>
                  <button
                    className="button button-primary"
                    style={{ padding: '6px 12px', fontSize: 10 }}
                    onClick={() => onAdd(opportunity, initialStage)}
                  >
                    <Plus size={14} /> Add
                  </button>
                </div>
              ))
            ))}

          {tab === 'curated' &&
            (availableDemo.length === 0 ? (
              <div style={{ padding: '40px 10px', textAlign: 'center', color: '#788A83', fontSize: 12 }}>
                All curated featured opportunities are already in your pipeline.
              </div>
            ) : (
              availableDemo.map(opp => (
                <div
                  key={opp.id}
                  style={{
                    border: '1px solid #E1E8E4',
                    borderRadius: 10,
                    padding: '12px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <div>
                    <b style={{ fontSize: 12, color: '#11221C', display: 'block' }}>{opp.title}</b>
                    <small style={{ fontSize: 10, color: '#788A83' }}>
                      {opp.organization} · {opp.category}
                    </small>
                  </div>
                  <button
                    className="button button-primary"
                    style={{ padding: '6px 12px', fontSize: 10 }}
                    onClick={() => onAdd(opp, initialStage)}
                  >
                    <Plus size={14} /> Add
                  </button>
                </div>
              ))
            ))}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '14px 22px',
            background: '#F8FAF9',
            borderTop: '1px solid #E1E8E4',
            display: 'flex',
            justifyContent: 'flex-end',
          }}
        >
          <button className="button button-light" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
