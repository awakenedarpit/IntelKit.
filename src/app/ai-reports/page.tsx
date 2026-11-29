'use client';

import { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import {
  BrainCircuit,
  Sparkles,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Info,
  Trash2,
  Search,
  Filter,
  Check,
  Building,
  Target,
  Award
} from 'lucide-react';
import type { FitReport, Opportunity, MatchClassification, EligibilityStatus, FitRecommendation } from '@/lib/types';
import { demoOpportunities } from '@/lib/demo-data';
import { createClient } from '@/lib/supabase/client';

export default function AIReportsPage() {
  const [reports, setReports] = useState<FitReport[]>([]);
  const [opportunitiesMap, setOpportunitiesMap] = useState<Record<string, Opportunity>>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterEligibility, setFilterEligibility] = useState<string>('all');
  const [error, setError] = useState<string | null>(null);
  const [user, setUser] = useState<{ id: string } | null>(null);

  // Load user reports & opportunities
  useEffect(() => {
    let active = true;

    async function loadData() {
      try {
        const supabase = createClient();
        const { data: { user: currentUser } } = await supabase.auth.getUser();

        if (!active) return;
        setUser(currentUser ? { id: currentUser.id } : null);

        if (!currentUser) {
          setLoading(false);
          return;
        }

        // 1. Try /api/fit-report?all=true first
        try {
          const apiRes = await fetch('/api/fit-report?all=true');
          if (apiRes.ok) {
            const apiData = await apiRes.json();
            if (apiData.reports) {
              const map: Record<string, Opportunity> = {};
              demoOpportunities.forEach(op => { map[op.id] = op; });
              apiData.reports.forEach((r: FitReport & { opportunity?: Opportunity }) => {
                if (r.opportunity) map[r.opportunity_id] = r.opportunity;
              });
              if (active) {
                setReports(apiData.reports);
                setOpportunitiesMap(map);
              }
              return;
            }
          }
        } catch {
          // Fallback to Supabase direct client query
        }

        // 2. Fetch reports directly from Supabase
        const { data: reportRows, error: repErr } = await supabase
          .from('opportunity_fit_reports')
          .select('*')
          .eq('user_id', currentUser.id)
          .order('updated_at', { ascending: false });

        if (repErr) throw repErr;

        const loadedReports = (reportRows || []) as FitReport[];
        if (active) setReports(loadedReports);

        // Fetch opportunities corresponding to reports
        const oppIds = Array.from(new Set(loadedReports.map(r => r.opportunity_id)));
        const map: Record<string, Opportunity> = {};

        // 1. Populate from demo data
        demoOpportunities.forEach(op => {
          map[op.id] = op;
        });

        // 2. Query Supabase for any DB opportunities
        if (oppIds.length > 0) {
          const { data: oppRows } = await supabase
            .from('opportunities')
            .select('*')
            .in('id', oppIds);

          if (oppRows) {
            oppRows.forEach((row: Opportunity) => {
              map[row.id] = row;
            });
          }
        }

        if (active) setOpportunitiesMap(map);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Could not load your AI fit reports.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadData();
    return () => { active = false; };
  }, []);

  // Delete saved report
  async function handleDelete(reportId: string, opportunityId: string) {
    if (!confirm('Are you sure you want to remove this saved AI Fit Report?')) return;
    try {
      const res = await fetch(`/api/fit-report?opportunity_id=${encodeURIComponent(opportunityId)}`, {
        method: 'DELETE'
      });
      if (!res.ok) {
        const supabase = createClient();
        const { error: delErr } = await supabase
          .from('opportunity_fit_reports')
          .delete()
          .eq('id', reportId);

        if (delErr) throw delErr;
      }

      setReports(prev => prev.filter(r => r.id !== reportId));
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to delete report.');
    }
  }

  // Filtered reports
  const filteredReports = useMemo(() => {
    return reports.filter(r => {
      const opp = opportunitiesMap[r.opportunity_id];
      const titleMatch = (opp?.title || r.opportunity_id).toLowerCase().includes(search.toLowerCase()) ||
        (opp?.organization || '').toLowerCase().includes(search.toLowerCase());

      const eligibilityMatch =
        filterEligibility === 'all' ||
        r.eligibility_status.toLowerCase() === filterEligibility.toLowerCase();

      return titleMatch && eligibilityMatch;
    });
  }, [reports, opportunitiesMap, search, filterEligibility]);

  // Statistics
  const stats = useMemo(() => {
    const total = reports.length;
    const highMatches = reports.filter(r => r.overall_score >= 75).length;
    const eligibleCount = reports.filter(r => r.eligibility_status === 'Eligible').length;
    const applyNowCount = reports.filter(r => r.recommendation === 'Apply Now').length;
    return { total, highMatches, eligibleCount, applyNowCount };
  }, [reports]);

  const getScoreColor = (score: number) => {
    if (score >= 85) return '#20BF7A'; // Mint
    if (score >= 70) return '#0E5842'; // Spruce
    if (score >= 50) return '#B45309'; // Amber
    return '#BA1A1A'; // Red
  };

  const getClassificationBadgeClass = (cls: MatchClassification) => {
    switch (cls) {
      case 'Excellent': return 'fit-badge fit-badge-excellent';
      case 'Strong': return 'fit-badge fit-badge-strong';
      case 'Moderate': return 'fit-badge fit-badge-moderate';
      case 'Low': return 'fit-badge fit-badge-low';
      default: return 'fit-badge';
    }
  };

  const getEligibilityBadgeClass = (status: EligibilityStatus) => {
    switch (status) {
      case 'Eligible': return 'eligibility-badge eligibility-confirmed';
      case 'Potentially Eligible': return 'eligibility-badge eligibility-potential';
      case 'Not Eligible': return 'eligibility-badge eligibility-ineligible';
      case 'Insufficient Info': return 'eligibility-badge eligibility-info';
      default: return 'eligibility-badge';
    }
  };

  const getRecommendationBadgeClass = (rec: FitRecommendation) => {
    switch (rec) {
      case 'Apply Now': return 'recommendation-badge rec-apply-now';
      case 'Apply After Preparation': return 'recommendation-badge rec-prep';
      case 'Consider Alternatives': return 'recommendation-badge rec-alternatives';
      case 'Not Eligible': return 'recommendation-badge rec-ineligible';
      default: return 'recommendation-badge';
    }
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">SMARTER DECISIONS, CLEARER DIRECTION</div>
          <h1>AI Fit Reports</h1>
          <p>Review comprehensive eligibility, skill gap, and recommendation reports generated for your profile.</p>
        </div>
        <Link href="/discover" className="button button-primary">
          <Sparkles size={16} /> Explore opportunities
        </Link>
      </div>

      {/* Hero Overview */}
      <div className="ai-intro">
        <div className="ai-orb">
          <BrainCircuit size={36} />
        </div>
        <div>
          <span className="hero-kicker">
            <Sparkles size={13} /> GEMINI-POWERED OPPORTUNITY FIT ENGINE
          </span>
          <h2>Grounding every decision in verified criteria.</h2>
          <p>
            IntelKit analyzes your student education, skills, and goals against specific opportunity
            eligibility rules, calculating honest 0–100 match scores without fabricating prerequisites.
          </p>
          <div className="ai-intro-actions">
            <Link className="button button-light" href="/profile">
              Update Student Profile <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      </div>

      {/* Intelligence Metric Cards */}
      <div className="stats-grid" style={{ marginBottom: 28 }}>
        <div className="stat-card">
          <div className="stat-icon stat-violet">
            <BrainCircuit size={19} />
          </div>
          <span>Total Reports</span>
          <b>{stats.total}</b>
          <small>Opportunities analyzed</small>
        </div>
        <div className="stat-card">
          <div className="stat-icon stat-teal">
            <Award size={19} />
          </div>
          <span>High Matches</span>
          <b>{stats.highMatches}</b>
          <small>Score ≥ 75/100</small>
        </div>
        <div className="stat-card">
          <div className="stat-icon stat-blue">
            <CheckCircle2 size={19} />
          </div>
          <span>Confirmed Eligible</span>
          <b>{stats.eligibleCount}</b>
          <small>All prerequisites met</small>
        </div>
        <div className="stat-card">
          <div className="stat-icon stat-orange">
            <Target size={19} />
          </div>
          <span>Apply Now</span>
          <b>{stats.applyNowCount}</b>
          <small>Ready for submission</small>
        </div>
      </div>

      {error && (
        <div className="fit-error-alert" role="alert" style={{ marginBottom: 20 }}>
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Authenticated user vs anonymous check */}
      {!loading && !user && (
        <div className="panel" style={{ padding: 32, textAlign: 'center', marginBottom: 25 }}>
          <BrainCircuit size={40} style={{ color: '#20BF7A', margin: '0 auto 12px' }} />
          <h3>Sign In to Save & View AI Fit Reports</h3>
          <p style={{ maxWidth: 460, margin: '8px auto 20px', color: '#5E736A', fontSize: 12 }}>
            Your fit reports are securely linked to your account and profile. Sign in to review your saved
            analyses and generate new ones.
          </p>
          <Link href="/login" className="button button-primary">
            Sign In to IntelKit <ArrowRight size={15} />
          </Link>
        </div>
      )}

      {/* Filter and Search Bar */}
      {user && (
        <div className="search-toolbar">
          <div className="search-box">
            <Search size={18} />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search reports by role, organization, or skill..."
              aria-label="Search reports"
            />
          </div>
          <div className="filter-control">
            <Filter size={16} />
            <select
              aria-label="Filter eligibility"
              value={filterEligibility}
              onChange={e => setFilterEligibility(e.target.value)}
            >
              <option value="all">All Eligibility</option>
              <option value="eligible">Eligible</option>
              <option value="potentially eligible">Potentially Eligible</option>
              <option value="not eligible">Not Eligible</option>
              <option value="insufficient info">Insufficient Info</option>
            </select>
          </div>
        </div>
      )}

      {/* Reports List */}
      {loading ? (
        <div className="empty-state">
          <BrainCircuit size={32} className="spin-slow" style={{ color: '#20BF7A', margin: '0 auto 10px' }} />
          <p>Loading your saved AI Fit Reports...</p>
        </div>
      ) : user && filteredReports.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">
            <BrainCircuit size={24} />
          </div>
          <h3>{reports.length === 0 ? 'No AI Fit Reports Generated Yet' : 'No Reports Match Your Search'}</h3>
          <p>
            {reports.length === 0
              ? 'Visit any opportunity listing and click "Generate AI Fit Report" to get a detailed breakdown of eligibility and skills match.'
              : 'Try clearing your filters or search keywords.'}
          </p>
          {reports.length === 0 ? (
            <Link className="button button-primary" href="/discover">
              Discover opportunities
            </Link>
          ) : (
            <button
              className="button button-secondary"
              onClick={() => { setSearch(''); setFilterEligibility('all'); }}
            >
              Clear filters
            </button>
          )}
        </div>
      ) : user ? (
        <div className="fit-reports-dashboard-grid">
          {filteredReports.map(report => {
            const opp = opportunitiesMap[report.opportunity_id];
            const title = opp?.title || 'Opportunity ' + report.opportunity_id;
            const org = opp?.organization || 'Organization';
            const category = opp?.category || 'General';
            const scoreColor = getScoreColor(report.overall_score);

            return (
              <article key={report.id} className="fit-dashboard-card">
                <div className="fit-dash-topline">
                  <div className="fit-dash-score-badge" style={{ borderColor: scoreColor }}>
                    <span className="fit-dash-score-num" style={{ color: scoreColor }}>
                      {report.overall_score}
                    </span>
                    <span className="fit-dash-score-sub">FIT</span>
                  </div>

                  <div className="fit-dash-title-block">
                    <span className="soft-tag">{category}</span>
                    <h3>
                      <Link href={`/opportunities/${encodeURIComponent(report.opportunity_id)}`}>
                        {title}
                      </Link>
                    </h3>
                    <div className="fit-dash-org">
                      <Building size={12} />
                      <span>{org}</span>
                    </div>
                  </div>

                  <button
                    className="fit-dash-delete-btn"
                    onClick={() => void handleDelete(report.id, report.opportunity_id)}
                    title="Delete saved report"
                    aria-label={`Delete report for ${title}`}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>

                <div className="fit-dash-badges">
                  <span className={getClassificationBadgeClass(report.report_data?.match_classification || 'Moderate')}>
                    {report.report_data?.match_classification || 'Moderate'} Match
                  </span>
                  <span className={getEligibilityBadgeClass(report.eligibility_status)}>
                    {report.eligibility_status === 'Eligible' && <Check size={11} />}
                    {report.eligibility_status === 'Potentially Eligible' && <AlertTriangle size={11} />}
                    {report.eligibility_status === 'Not Eligible' && <XCircle size={11} />}
                    {report.eligibility_status === 'Insufficient Info' && <Info size={11} />}
                    {report.eligibility_status}
                  </span>
                  <span className={getRecommendationBadgeClass(report.recommendation)}>
                    {report.recommendation}
                  </span>
                </div>

                <p className="fit-dash-summary">
                  {report.report_data?.summary || 'Comprehensive assessment generated by IntelKit AI.'}
                </p>

                {/* Score breakdown mini bar */}
                {report.report_data?.score_breakdown && (
                  <div className="fit-dash-mini-bars">
                    <div className="mini-bar-item">
                      <small>Eligibility</small>
                      <b>{report.report_data.score_breakdown.eligibility?.score ?? 0}%</b>
                    </div>
                    <div className="mini-bar-item">
                      <small>Skills</small>
                      <b>{report.report_data.score_breakdown.skills?.score ?? 0}%</b>
                    </div>
                    <div className="mini-bar-item">
                      <small>Experience</small>
                      <b>{report.report_data.score_breakdown.experience?.score ?? 0}%</b>
                    </div>
                  </div>
                )}

                <div className="fit-dash-footer">
                  <span className="fit-dash-date">
                    Generated {new Date(report.updated_at || report.created_at).toLocaleDateString()}
                  </span>
                  <Link
                    href={`/opportunities/${encodeURIComponent(report.opportunity_id)}#ai-fit-report`}
                    className="text-link"
                  >
                    View full report <ArrowUpRight size={15} />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      ) : null}

      {/* Suggested opportunities for more reports */}
      <div className="section-title-row" style={{ marginTop: 42 }}>
        <div>
          <div className="eyebrow">READY TO ANALYZE</div>
          <h2>Analyze more opportunities</h2>
          <p>Pick a high-signal listing to evaluate your readiness.</p>
        </div>
      </div>

      <div className="report-list">
        {demoOpportunities.slice(0, 4).map(o => (
          <div className="report-row" key={o.id}>
            <div className="report-symbol">
              <Sparkles size={18} />
            </div>
            <div className="report-main">
              <b>{o.title}</b>
              <span>{o.organization} · {(o.skills || []).slice(0, 3).join(', ')}</span>
            </div>
            <span className="soft-tag">{o.category}</span>
            <Link
              href={`/opportunities/${o.id}#ai-fit-report`}
              className="button button-secondary"
              style={{ padding: '6px 12px', fontSize: 11 }}
            >
              Analyze fit <ArrowRight size={13} />
            </Link>
          </div>
        ))}
      </div>

      <p className="helper-note">
        <CheckCircle2 size={15} /> All match scores are grounded in your real profile details and opportunity requirements; no fabricated answers.
      </p>
    </>
  );
}
