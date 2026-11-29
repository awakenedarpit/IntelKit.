'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  Globe,
  Plus,
  Search,
  SlidersHorizontal,
  ShieldCheck,
  CheckCircle2,
  Bell,
  BriefcaseBusiness,
  ArrowUpRight,
  CalendarDays,
  MapPin,
  Users,
  Sparkles,
  Check,
  X,
  AlertTriangle
} from 'lucide-react';
import type { Opportunity, ReminderType } from '@/lib/types';
import { SubmitOpportunityModal } from '@/components/submit-opportunity-modal';
import { createClient } from '@/lib/supabase/client';
import { getUrgencyInfo } from '@/lib/tracker-reminders';

// Initial curated community pool listings to guarantee high-signal content out of the box
const initialCommunityOpportunities: Opportunity[] = [
  {
    id: 'comm-1',
    title: 'Linux Foundation Mentorship 2027',
    organization: 'The Linux Foundation',
    category: 'Open Source',
    type: 'Mentorship',
    location: 'Global',
    mode: 'Remote',
    deadline: '2027-02-15',
    url: 'https://lfx.linuxfoundation.org/tools/mentorship/',
    description: 'Work with core maintainers across Cloud Native, Kernel, and Security open source projects. Full-time and part-time stipends available for active student contributors.',
    eligibility: ['Open to students & early-career developers', 'Proficiency in C, Go, Rust, or Python', 'Passion for open source'],
    skills: ['Linux', 'Go', 'Kubernetes', 'Git', 'Open Source'],
    source: 'Community Submission',
    stipend: '$3,000 – $6,600 stipend',
    featured: true,
    tags: ['LFX', 'Mentorship', 'Cloud Native'],
    is_community: true,
    visibility_status: 'approved',
    submitted_by: null
  },
  {
    id: 'comm-2',
    title: 'CERN Summer Student Programme 2027',
    organization: 'CERN',
    category: 'Research',
    type: 'Fellowship',
    location: 'Geneva, Switzerland',
    mode: 'On-site',
    deadline: '2027-01-31',
    url: 'https://careers.cern/summer',
    description: 'Spend 8 to 13 weeks participating in cutting-edge computing and physics projects at the Large Hadron Collider in Geneva. Includes travel allowance and living subsistence.',
    eligibility: ['Undergraduate or Master students with at least 3 years completed', 'Enrolled in Computer Science, Physics, or Engineering', 'Good knowledge of English or French'],
    skills: ['C++', 'Python', 'Distributed Systems', 'Data Analysis'],
    source: 'Community Submission',
    stipend: '90 CHF/day subsistence + travel',
    featured: true,
    tags: ['CERN', 'Physics', 'Research'],
    is_community: true,
    visibility_status: 'approved',
    submitted_by: null
  },
  {
    id: 'comm-3',
    title: 'MLH Fellowship Open Source Cohort',
    organization: 'Major League Hacking',
    category: 'Internship',
    type: 'Fellowship',
    location: 'Global',
    mode: 'Remote',
    deadline: '2026-12-15',
    url: 'https://fellowship.mlh.io/',
    description: 'A 12-week remote internship alternative where fellows contribute directly to production open source software used by millions worldwide with dedicated mentor guidance.',
    eligibility: ['Available 30+ hours/week', 'Proficiency in at least one modern language', 'Ability to communicate in English'],
    skills: ['JavaScript', 'Python', 'GitHub', 'CI/CD', 'Code Review'],
    source: 'Community Submission',
    stipend: 'Educational stipend provided',
    featured: false,
    tags: ['MLH', 'Fellowship', 'Remote'],
    is_community: true,
    visibility_status: 'approved',
    submitted_by: null
  },
  {
    id: 'comm-4',
    title: 'ETHGlobal Hackathon Circuit',
    organization: 'ETHGlobal',
    category: 'Hackathon',
    type: 'Competition',
    location: 'Global',
    mode: 'Hybrid',
    deadline: '2026-12-28',
    url: 'https://ethglobal.com/',
    description: 'Premier hackathon series for building decentralized applications, zero-knowledge proofs, and web3 infrastructure with over $500,000 in pooled bounties.',
    eligibility: ['Open to all developers, designers, and students worldwide', 'Teams of 1–5 builders'],
    skills: ['Solidity', 'TypeScript', 'Next.js', 'Cryptography', 'Smart Contracts'],
    source: 'Community Submission',
    stipend: '$500,000 in prizes & grants',
    featured: false,
    tags: ['Web3', 'Hackathon', 'Ethereum'],
    is_community: true,
    visibility_status: 'approved',
    submitted_by: null
  }
];

export default function CommunityPage() {
  const [opportunities, setOpportunities] = useState<Opportunity[]>(initialCommunityOpportunities);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All categories');
  const [statusFilter, setStatusFilter] = useState('All status');
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);

  // User state & tracking
  const [user, setUser] = useState<{ id: string } | null>(null);
  const [trackedIds, setTrackedIds] = useState<Set<string>>(new Set());
  const [trackingLoadingId, setTrackingLoadingId] = useState<string | null>(null);

  // Reminder modal state
  const [reminderModalOpp, setReminderModalOpp] = useState<Opportunity | null>(null);
  const [reminderType, setReminderType] = useState<ReminderType>('3_days');
  const [customDate, setCustomDate] = useState('');
  const [reminderSubmitting, setReminderSubmitting] = useState(false);
  const [reminderSuccess, setReminderSuccess] = useState<string | null>(null);
  const [reminderError, setReminderError] = useState<string | null>(null);

  // Toast / notification message
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Load community opportunities & user applications
  const loadOpportunities = useCallback(async () => {
    try {
      const supabase = createClient();
      const { data: { user: currentUser } } = await supabase.auth.getUser();
      setUser(currentUser ? { id: currentUser.id } : null);

      // Load tracked opportunities for user
      if (currentUser) {
        const { data: appData } = await supabase
          .from('user_applications')
          .select('opportunity_id')
          .eq('user_id', currentUser.id);

        if (appData) {
          setTrackedIds(new Set(appData.map(a => a.opportunity_id)));
        }
      }

      // 1. Try fetching from /api/submissions
      try {
        const subRes = await fetch('/api/submissions');
        if (subRes.ok) {
          const subData = await subRes.json();
          if (subData.opportunities && subData.opportunities.length > 0) {
            const merged = [...subData.opportunities];
            initialCommunityOpportunities.forEach(init => {
              if (!merged.some(m => m.url === init.url || m.id === init.id)) {
                merged.push(init);
              }
            });
            setOpportunities(merged);
            return;
          }
        }
      } catch {
        // Fallback to Supabase direct query
      }

      // 2. Query Supabase opportunities table
      const { data: oppData, error: oppErr } = await supabase
        .from('opportunities')
        .select('*')
        .eq('visibility_status', 'approved')
        .order('created_at', { ascending: false });

      if (!oppErr && oppData && oppData.length > 0) {
        // Merge with initial pool to avoid duplicates by URL
        const merged = [...oppData];
        initialCommunityOpportunities.forEach(init => {
          if (!merged.some(m => m.url === init.url || m.id === init.id)) {
            merged.push(init);
          }
        });
        setOpportunities(merged);
      } else {
        setOpportunities(initialCommunityOpportunities);
      }
    } catch (err) {
      console.warn('Could not load community items from Supabase, using curated pool:', err);
      setOpportunities(initialCommunityOpportunities);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOpportunities();
  }, [loadOpportunities]);

  // Track Application Handler
  async function handleTrackApplication(opp: Opportunity) {
    if (!user) {
      setToastMessage('Please sign in to track this opportunity in your application tracker.');
      setTimeout(() => setToastMessage(null), 4000);
      return;
    }

    setTrackingLoadingId(opp.id);
    try {
      // 1. Try /api/applications POST
      const res = await fetch('/api/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          opportunity_id: opp.id,
          application_status: 'Saved',
          personal_notes: 'Tracked from Community Pool',
          opportunity: opp
        })
      });

      if (!res.ok) {
        // Fallback to Supabase client directly
        const supabase = createClient();
        const { error: dbErr } = await supabase
          .from('user_applications')
          .upsert(
            {
              user_id: user.id,
              opportunity_id: opp.id,
              application_status: 'Saved',
              opportunity: opp,
              deadline: opp.deadline || null,
              personal_notes: 'Tracked from Community Pool',
              activity_history: [
                {
                  id: crypto.randomUUID(),
                  action: 'created_from_community',
                  from_status: undefined,
                  to_status: 'Saved',
                  description: 'Opportunity tracked from Community Public Pool',
                  timestamp: new Date().toISOString()
                }
              ]
            },
            { onConflict: 'user_id,opportunity_id' }
          );

        if (dbErr) throw dbErr;
      }

      setTrackedIds(prev => new Set(prev).add(opp.id));
      setToastMessage(`"${opp.title}" added to your Application Tracker!`);
      setTimeout(() => setToastMessage(null), 4000);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Could not track application.');
    } finally {
      setTrackingLoadingId(null);
    }
  }

  // Set Reminder Handler
  async function handleSaveReminder(e: React.FormEvent) {
    e.preventDefault();
    if (!reminderModalOpp || !user) return;

    setReminderSubmitting(true);
    setReminderError(null);
    setReminderSuccess(null);

    try {
      const res = await fetch('/api/reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          opportunity_id: reminderModalOpp.id,
          reminder_type: reminderType,
          custom_date: reminderType === 'custom' ? customDate : undefined
        })
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to schedule reminder.');
      }

      setReminderSuccess(`Reminder set for "${reminderModalOpp.title}"!`);
      setTimeout(() => {
        setReminderModalOpp(null);
        setReminderSuccess(null);
      }, 1500);
    } catch (err) {
      setReminderError(err instanceof Error ? err.message : 'Error setting reminder.');
    } finally {
      setReminderSubmitting(false);
    }
  }

  // Categories list
  const categories = useMemo(() => {
    const set = new Set<string>();
    opportunities.forEach(o => {
      if (o.category) set.add(o.category);
    });
    return Array.from(set).sort();
  }, [opportunities]);

  // Filtered opportunities
  const filtered = useMemo(() => {
    return opportunities.filter(o => {
      const matchQuery = `${o.title} ${o.organization} ${o.description} ${(o.skills || []).join(' ')} ${o.category}`
        .toLowerCase()
        .includes(search.toLowerCase());

      const matchCategory =
        categoryFilter === 'All categories' || o.category === categoryFilter;

      const matchStatus =
        statusFilter === 'All status' ||
        (statusFilter === 'Verified' && o.source !== 'Community Submission' && !o.is_community) ||
        (statusFilter === 'Community' && (o.is_community || o.source === 'Community Submission'));

      return matchQuery && matchCategory && matchStatus;
    });
  }, [opportunities, search, categoryFilter, statusFilter]);

  return (
    <>
      {/* Toast Alert */}
      {toastMessage && (
        <div className="community-toast" role="status">
          <CheckCircle2 size={16} />
          <span>{toastMessage}</span>
          <Link href="/tracker" className="toast-link">
            View Tracker ↗
          </Link>
        </div>
      )}

      {/* Page Header */}
      <div className="page-heading">
        <div>
          <div className="eyebrow">CROWDSOURCED & AI-VERIFIED</div>
          <h1>Community Opportunities Pool</h1>
          <p>
            Explore high-signal internships, hackathons, fellowships, and open-source programs
            submitted by ambitious builders and verified by IntelKit AI.
          </p>
        </div>
        <button
          className="button button-primary"
          onClick={() => setIsSubmitModalOpen(true)}
        >
          <Plus size={16} /> Submit an Opportunity
        </button>
      </div>

      {/* Community Banner */}
      <div className="community-hero-banner">
        <div className="community-hero-content">
          <div className="community-hero-badge">
            <Globe size={14} />
            <span>OPEN INTELLIGENCE POOL</span>
          </div>
          <h2>Powering peer discovery across top engineering programs.</h2>
          <p>
            Every community submission is scraped and structured by IntelKit with zero fabricated
            requirements. You can track opportunities directly into your private tracker and schedule
            smart deadline reminders in one click.
          </p>
        </div>
        <div className="community-hero-stats">
          <div className="c-stat-box">
            <b>{opportunities.length}</b>
            <span>Total Listings</span>
          </div>
          <div className="c-stat-box">
            <b>100%</b>
            <span>AI Verified</span>
          </div>
          <div className="c-stat-box">
            <b>Free</b>
            <span>Open Access</span>
          </div>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="search-toolbar">
        <div className="search-box">
          <Search size={18} />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search roles, technologies, organizations, or programs…"
            aria-label="Search community opportunities"
          />
        </div>

        <div className="filter-control">
          <SlidersHorizontal size={16} />
          <select
            aria-label="Filter category"
            value={categoryFilter}
            onChange={e => setCategoryFilter(e.target.value)}
          >
            <option>All categories</option>
            {categories.map(c => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        <div className="filter-control">
          <ShieldCheck size={16} />
          <select
            aria-label="Filter verification status"
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
          >
            <option>All status</option>
            <option value="Verified">Verified by IntelKit</option>
            <option value="Community">Community Sourced</option>
          </select>
        </div>
      </div>

      {/* Listing Grid */}
      {loading ? (
        <div className="empty-state">
          <Globe size={32} className="spin-slow" style={{ color: '#20BF7A', margin: '0 auto 10px' }} />
          <p>Loading community opportunities...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">
            <Globe size={24} />
          </div>
          <h3>No Opportunities Match Your Criteria</h3>
          <p>Try adjusting your search terms or filter selections, or be the first to submit this opportunity!</p>
          <button
            className="button button-primary"
            onClick={() => setIsSubmitModalOpen(true)}
            style={{ marginTop: 12 }}
          >
            <Plus size={16} /> Submit an Opportunity
          </button>
        </div>
      ) : (
        <div className="opportunity-grid">
          {filtered.map(o => {
            const urgency = getUrgencyInfo(o.deadline);
            const isTracked = trackedIds.has(o.id);
            const isCommunitySourced = o.is_community || o.source === 'Community Submission';

            return (
              <article key={o.id} className="opportunity-card community-card">
                {/* Topline */}
                <div className="card-topline">
                  <span className={`category-icon category-${o.category.toLowerCase().replace(/[^a-z]/g, '-').slice(0, 12)}`}>
                    {o.category.toLowerCase().includes('hack') ? '⚡' : o.category.toLowerCase().includes('intern') ? '◈' : o.category.toLowerCase().includes('open') ? '⌘' : '✳'}
                  </span>

                  <div className="card-heading">
                    <div className="org-name">{o.organization}</div>
                    <h3>
                      <Link href={`/opportunities/${encodeURIComponent(o.id)}`}>
                        {o.title}
                      </Link>
                    </h3>
                  </div>

                  {/* Verification Status Pill */}
                  <div className="comm-status-badge">
                    {isCommunitySourced ? (
                      <span className="comm-badge-community" title="Community Contributed">
                        <Users size={11} /> Community
                      </span>
                    ) : (
                      <span className="comm-badge-verified" title="Verified by IntelKit">
                        <ShieldCheck size={11} /> Verified
                      </span>
                    )}
                  </div>
                </div>

                {/* Submitter Attribution (No private PII) */}
                <div className="submitter-attribution">
                  <Users size={12} />
                  <span>Submitted by community member</span>
                </div>

                {/* Description */}
                <p className="card-description">{o.description}</p>

                {/* Tags */}
                <div className="tag-row">
                  <span className="soft-tag">{o.category}</span>
                  <span className="soft-tag">{o.mode || 'Flexible'}</span>
                  {o.stipend && <span className="soft-tag">{o.stipend}</span>}
                  {urgency.level !== 'none' && (
                    <span
                      className="urgency-pill"
                      style={{
                        backgroundColor: urgency.bg,
                        color: urgency.color,
                        borderColor: urgency.borderColor
                      }}
                    >
                      <CalendarDays size={11} /> {urgency.badgeText}
                    </span>
                  )}
                </div>

                {/* Meta */}
                <div className="card-meta">
                  <span>
                    <MapPin size={14} />
                    {o.location || 'Location flexible'}
                  </span>
                  <span>
                    <CalendarDays size={14} />
                    {o.deadline ? new Date(o.deadline + 'T00:00:00Z').toLocaleDateString() : 'Flexible'}
                  </span>
                </div>

                {/* Action Bar */}
                <div className="comm-card-actions">
                  <button
                    className={`comm-track-btn ${isTracked ? 'tracked' : ''}`}
                    onClick={() => void handleTrackApplication(o)}
                    disabled={trackingLoadingId === o.id || isTracked}
                    aria-label={`Track application for ${o.title}`}
                  >
                    {isTracked ? (
                      <>
                        <Check size={13} /> Tracked
                      </>
                    ) : (
                      <>
                        <BriefcaseBusiness size={13} /> Track Application
                      </>
                    )}
                  </button>

                  <button
                    className="comm-reminder-btn"
                    onClick={() => {
                      if (!user) {
                        setToastMessage('Please sign in to set a deadline reminder.');
                        setTimeout(() => setToastMessage(null), 4000);
                        return;
                      }
                      setReminderModalOpp(o);
                      setReminderError(null);
                      setReminderSuccess(null);
                    }}
                    aria-label={`Set reminder for ${o.title}`}
                  >
                    <Bell size={13} /> Set Reminder
                  </button>

                  <Link
                    href={`/opportunities/${encodeURIComponent(o.id)}#ai-fit-report`}
                    className="comm-fit-link"
                    title="View AI Fit Analysis"
                  >
                    <Sparkles size={13} /> Fit Report
                  </Link>
                </div>

                <div className="card-footer" style={{ marginTop: 8, paddingTop: 8 }}>
                  <span className="source-label">
                    {o.source || 'Community'}
                  </span>
                  <Link href={`/opportunities/${encodeURIComponent(o.id)}`} className="text-link">
                    Full details <ArrowUpRight size={14} />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Submission Modal */}
      <SubmitOpportunityModal
        isOpen={isSubmitModalOpen}
        onClose={() => setIsSubmitModalOpen(false)}
        onSubmitted={newOpp => {
          if (newOpp) {
            setOpportunities(prev => [newOpp, ...prev]);
            setToastMessage(`"${newOpp.title}" has been published to the community pool!`);
            setTimeout(() => setToastMessage(null), 4000);
          }
        }}
      />

      {/* Reminder Configuration Modal */}
      {reminderModalOpp && (
        <div className="modal-backdrop" onClick={() => setReminderModalOpp(null)}>
          <div className="modal-card" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-head">
              <div className="modal-title-wrap">
                <div className="modal-icon-badge">
                  <Bell size={18} />
                </div>
                <div>
                  <span className="eyebrow">SMART DEADLINE REMINDER</span>
                  <h2>Set Opportunity Reminder</h2>
                </div>
              </div>
              <button className="modal-close-btn" onClick={() => setReminderModalOpp(null)}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveReminder} className="modal-form">
              <div className="reminder-opp-banner">
                <b>{reminderModalOpp.title}</b>
                <span>{reminderModalOpp.organization}</span>
                <small>
                  Deadline: {reminderModalOpp.deadline ? new Date(reminderModalOpp.deadline + 'T00:00:00Z').toLocaleDateString('en', { month: 'long', day: 'numeric', year: 'numeric' }) : 'No fixed deadline'}
                </small>
              </div>

              {reminderSuccess && (
                <div className="auth-alert auth-alert-success">
                  <CheckCircle2 size={16} />
                  <span>{reminderSuccess}</span>
                </div>
              )}

              {reminderError && (
                <div className="fit-error-alert">
                  <AlertTriangle size={16} />
                  <span>{reminderError}</span>
                </div>
              )}

              <div className="form-field">
                <label>
                  <span>Select Notification Schedule</span>
                </label>
                <div className="reminder-options-grid">
                  <label className={`reminder-radio ${reminderType === '7_days' ? 'selected' : ''}`}>
                    <input
                      type="radio"
                      name="reminder_type"
                      value="7_days"
                      checked={reminderType === '7_days'}
                      onChange={() => setReminderType('7_days')}
                    />
                    <div>
                      <b>7 Days Before</b>
                      <small>Early heads-up to prepare documents</small>
                    </div>
                  </label>

                  <label className={`reminder-radio ${reminderType === '3_days' ? 'selected' : ''}`}>
                    <input
                      type="radio"
                      name="reminder_type"
                      value="3_days"
                      checked={reminderType === '3_days'}
                      onChange={() => setReminderType('3_days')}
                    />
                    <div>
                      <b>3 Days Before</b>
                      <small>Recommended: Final review & review checks</small>
                    </div>
                  </label>

                  <label className={`reminder-radio ${reminderType === '1_day' ? 'selected' : ''}`}>
                    <input
                      type="radio"
                      name="reminder_type"
                      value="1_day"
                      checked={reminderType === '1_day'}
                      onChange={() => setReminderType('1_day')}
                    />
                    <div>
                      <b>1 Day Before</b>
                      <small>Urgent reminder for tomorrow&apos;s cutoff</small>
                    </div>
                  </label>

                  <label className={`reminder-radio ${reminderType === 'deadline_day' ? 'selected' : ''}`}>
                    <input
                      type="radio"
                      name="reminder_type"
                      value="deadline_day"
                      checked={reminderType === 'deadline_day'}
                      onChange={() => setReminderType('deadline_day')}
                    />
                    <div>
                      <b>Deadline Morning</b>
                      <small>Alert at 09:00 AM on deadline day</small>
                    </div>
                  </label>

                  <label className={`reminder-radio ${reminderType === 'custom' ? 'selected' : ''}`}>
                    <input
                      type="radio"
                      name="reminder_type"
                      value="custom"
                      checked={reminderType === 'custom'}
                      onChange={() => setReminderType('custom')}
                    />
                    <div>
                      <b>Custom Date</b>
                      <small>Select an exact alert date</small>
                    </div>
                  </label>
                </div>
              </div>

              {reminderType === 'custom' && (
                <div className="form-field">
                  <label>Custom Alert Date</label>
                  <input
                    type="date"
                    required
                    value={customDate}
                    onChange={e => setCustomDate(e.target.value)}
                  />
                </div>
              )}

              <div className="modal-footer">
                <button
                  type="button"
                  className="button button-light"
                  onClick={() => setReminderModalOpp(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="button button-primary"
                  disabled={reminderSubmitting}
                >
                  <Bell size={15} />
                  {reminderSubmitting ? 'Scheduling...' : 'Save Reminder'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
