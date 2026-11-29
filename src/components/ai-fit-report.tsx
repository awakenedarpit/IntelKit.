'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Sparkles,
  RefreshCw,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  HelpCircle,
  TrendingUp,
  BrainCircuit,
  Award,
  Layers,
  Check,
  X,
  ArrowRight,
  Info
} from 'lucide-react';
import type {
  Opportunity,
  FitReport,
  EligibilityCriterion,
  CriterionStatus,
  EligibilityStatus,
  FitRecommendation,
  MatchClassification
} from '@/lib/types';
import { createClient } from '@/lib/supabase/client';

interface AIFitReportProps {
  opportunity: Opportunity;
  initialReport?: FitReport | null;
}

export function AIFitReportView({ opportunity, initialReport }: AIFitReportProps) {
  const [report, setReport] = useState<FitReport | null>(initialReport || null);
  const [loading, setLoading] = useState(!initialReport);
  const [generating, setGenerating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [generationStep, setGenerationStep] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [user, setUser] = useState<{ id: string } | null>(null);
  const [userChecked, setUserChecked] = useState(false);

  // Check authentication
  useEffect(() => {
    let active = true;
    async function checkAuth() {
      try {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (active) {
          setUser(user ? { id: user.id } : null);
          setUserChecked(true);
        }
      } catch {
        if (active) {
          setUser(null);
          setUserChecked(true);
        }
      }
    }
    void checkAuth();
    return () => { active = false; };
  }, []);

  // Load existing report
  const loadExistingReport = useCallback(async () => {
    if (!opportunity?.id) return;
    setLoading(true);
    setError(null);
    try {
      // 1. Try API route first
      const res = await fetch(`/api/fit-report?opportunity_id=${encodeURIComponent(opportunity.id)}`);
      if (res.ok) {
        const data = await res.json();
        if (data.report) {
          setReport(data.report);
          setLoading(false);
          return;
        }
      }

      // 2. Fallback to Supabase client
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data, error: dbError } = await supabase
          .from('opportunity_fit_reports')
          .select('*')
          .eq('user_id', user.id)
          .eq('opportunity_id', opportunity.id)
          .maybeSingle();

        if (!dbError && data) {
          setReport(data as FitReport);
        }
      }
    } catch (err) {
      console.warn('Could not load existing fit report:', err);
    } finally {
      setLoading(false);
    }
  }, [opportunity?.id]);

  useEffect(() => {
    if (userChecked && !initialReport) {
      void loadExistingReport();
    } else if (initialReport) {
      setLoading(false);
    }
  }, [userChecked, initialReport, loadExistingReport]);

  // Generate / Regenerate Fit Report
  async function handleGenerate(force = false) {
    if (!user) {
      setError('Please sign in to generate a tailored AI Fit Report.');
      return;
    }

    setGenerating(true);
    setError(null);
    setGenerationStep('Analyzing student profile & academic background...');

    const stepTimer1 = setTimeout(() => {
      setGenerationStep('Matching skills, domain proficiencies, and tools...');
    }, 1200);

    const stepTimer2 = setTimeout(() => {
      setGenerationStep('Evaluating mandatory eligibility and qualification criteria...');
    }, 2400);

    const stepTimer3 = setTimeout(() => {
      setGenerationStep('Synthesizing actionable preparation roadmap & tips...');
    }, 3600);

    try {
      const res = await fetch('/api/fit-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          opportunity_id: opportunity.id,
          regenerate: force
        })
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to generate fit report. Please try again.');
      }

      const result = await res.json();
      if (result.report) {
        setReport(result.report);
      } else {
        throw new Error('No report data returned by the analysis engine.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error generating AI Fit Report.');
    } finally {
      clearTimeout(stepTimer1);
      clearTimeout(stepTimer2);
      clearTimeout(stepTimer3);
      setGenerating(false);
      setGenerationStep('');
    }
  }

  // Delete Fit Report
  async function handleDelete() {
    if (!report) return;
    if (!confirm('Are you sure you want to delete this saved AI Fit Report?')) return;

    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/fit-report?opportunity_id=${encodeURIComponent(opportunity.id)}`, {
        method: 'DELETE'
      });

      if (!res.ok) {
        // Fallback to Supabase client
        const supabase = createClient();
        const { error: dbErr } = await supabase
          .from('opportunity_fit_reports')
          .delete()
          .eq('opportunity_id', opportunity.id);

        if (dbErr) throw dbErr;
      }

      setReport(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete report.');
    } finally {
      setDeleting(false);
    }
  }

  // Visual helper functions
  const getScoreColor = (score: number) => {
    if (score >= 85) return '#20BF7A'; // Mint
    if (score >= 70) return '#0E5842'; // Spruce
    if (score >= 50) return '#B45309'; // Amber
    return '#BA1A1A'; // Crimson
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

  const getCriterionIcon = (status: CriterionStatus) => {
    switch (status) {
      case 'Meets':
        return <span className="criterion-pill pill-meets"><Check size={13}/> Meets</span>;
      case 'Needs verification':
        return <span className="criterion-pill pill-verify"><HelpCircle size={13}/> Needs verification</span>;
      case 'Partial match':
        return <span className="criterion-pill pill-partial"><TrendingUp size={13}/> Partial match</span>;
      case 'Missing':
        return <span className="criterion-pill pill-missing"><X size={13}/> Missing</span>;
      case 'Relevant':
        return <span className="criterion-pill pill-relevant"><Award size={13}/> Relevant</span>;
      default:
        return <span className="criterion-pill">{status}</span>;
    }
  };

  // Render loading initial state
  if (loading) {
    return (
      <section className="panel fit-report-container" aria-label="AI Opportunity Fit Report">
        <div className="fit-report-loading-state">
          <BrainCircuit size={28} className="spin-slow" />
          <span>Checking for existing AI Fit Report...</span>
        </div>
      </section>
    );
  }

  // Render Generation in Progress
  if (generating) {
    return (
      <section className="panel fit-report-container" aria-label="Generating AI Fit Report">
        <div className="fit-report-generating-card">
          <div className="generating-pulse-ring">
            <BrainCircuit size={36} />
          </div>
          <h3>Generating Intelligence Assessment</h3>
          <p className="generating-step-text">{generationStep || 'Analyzing opportunity against your profile...'}</p>
          <div className="generating-progress-bar">
            <div className="generating-progress-fill" />
          </div>
          <small className="generating-note">Grounding analysis on verified requirements. No fabricated scores or resources.</small>
        </div>
      </section>
    );
  }

  // Render "No Report Yet" state
  if (!report) {
    return (
      <section className="panel fit-report-empty-panel" aria-label="AI Opportunity Fit Report">
        <div className="fit-empty-header">
          <div className="fit-empty-icon">
            <BrainCircuit size={26} />
          </div>
          <div>
            <span className="eyebrow">AI INTELLIGENCE REPORT</span>
            <h2>Personalized Opportunity Fit Analysis</h2>
            <p>
              Compare this opportunity&apos;s criteria against your student profile to evaluate eligibility,
              skills match, experience depth, and personalized recommendations.
            </p>
          </div>
        </div>

        {error && (
          <div className="fit-error-alert" role="alert">
            <AlertTriangle size={16} />
            <span>{error}</span>
          </div>
        )}

        {!user ? (
          <div className="fit-auth-callout">
            <p>Sign in to your IntelKit account to analyze your fit and track your readiness.</p>
            <Link href="/login" className="button button-primary">
              Sign in to generate report <ArrowRight size={15} />
            </Link>
          </div>
        ) : (
          <div className="fit-generate-actions">
            <button
              className="button button-primary fit-generate-btn"
              onClick={() => void handleGenerate(false)}
            >
              <Sparkles size={16} />
              Generate AI Fit Report
            </button>
            <span className="fit-guarantee-note">
              <CheckCircle2 size={14} /> Evaluates mandatory eligibility, missing skills, and interview focus points
            </span>
          </div>
        )}
      </section>
    );
  }

  // Comprehensive Report View
  const data = report.report_data;
  const score = report.overall_score;
  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (score / 100) * circumference;
  const scoreColor = getScoreColor(score);

  return (
    <section className="panel fit-report-view-panel" aria-label="AI Opportunity Fit Report">
      {/* Top action bar */}
      <div className="fit-header-bar">
        <div className="fit-header-title">
          <div className="fit-header-icon">
            <BrainCircuit size={20} />
          </div>
          <div>
            <div className="fit-kicker-row">
              <span className="hero-kicker">INTELKIT AI REPORT</span>
              <span className="fit-report-date">
                Updated {new Date(report.updated_at || report.created_at).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' })}
              </span>
            </div>
            <h2>Opportunity Fit Assessment</h2>
          </div>
        </div>

        <div className="fit-header-actions">
          <button
            className="button button-secondary fit-action-btn"
            onClick={() => void handleGenerate(true)}
            disabled={generating}
            title="Regenerate Report"
          >
            <RefreshCw size={14} className={generating ? 'spin' : ''} />
            Regenerate
          </button>
          <button
            className="button button-light fit-delete-btn"
            onClick={() => void handleDelete()}
            disabled={deleting}
            title="Delete Saved Report"
            aria-label="Delete Saved Report"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {error && (
        <div className="fit-error-alert" role="alert">
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Mandatory eligibility failure banner */}
      {data.mandatory_failure && (
        <div className="mandatory-failure-banner" role="alert">
          <div className="failure-icon"><XCircle size={20} /></div>
          <div>
            <b>Mandatory Eligibility Requirement Not Met</b>
            <p>{data.mandatory_failure_reason || 'One or more required qualifications, degrees, or prerequisites do not match your current profile.'}</p>
          </div>
        </div>
      )}

      {/* (A) Overall Fit Score Section */}
      <div className="fit-score-hero">
        {/* Radial gauge */}
        <div className="fit-radial-wrapper">
          <svg className="fit-radial-svg" width="130" height="130" viewBox="0 0 130 130">
            <circle
              className="fit-radial-bg"
              cx="65"
              cy="65"
              r={radius}
              strokeWidth="10"
            />
            <circle
              className="fit-radial-fill"
              cx="65"
              cy="65"
              r={radius}
              strokeWidth="10"
              stroke={scoreColor}
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
              transform="rotate(-90 65 65)"
            />
          </svg>
          <div className="fit-radial-center">
            <span className="fit-score-number" style={{ color: scoreColor }}>{score}</span>
            <span className="fit-score-max">/100</span>
          </div>
        </div>

        {/* Score metadata and summary */}
        <div className="fit-score-info">
          <div className="fit-badges-row">
            <span className={getClassificationBadgeClass(data.match_classification)}>
              {data.match_classification} Match
            </span>
            <span className={getEligibilityBadgeClass(report.eligibility_status)}>
              {report.eligibility_status === 'Eligible' && <Check size={12} />}
              {report.eligibility_status === 'Potentially Eligible' && <AlertTriangle size={12} />}
              {report.eligibility_status === 'Not Eligible' && <X size={12} />}
              {report.eligibility_status === 'Insufficient Info' && <Info size={12} />}
              {report.eligibility_status}
            </span>
          </div>

          <p className="fit-summary-text">{data.summary}</p>

          {/* Weighted score breakdown bars */}
          {data.score_breakdown && (
            <div className="fit-weighted-bars">
              <div className="weighted-item">
                <div className="weighted-label">
                  <span>Eligibility (30%)</span>
                  <b>{data.score_breakdown.eligibility?.score ?? 0}%</b>
                </div>
                <div className="weighted-track">
                  <div className="weighted-fill" style={{ width: `${Math.min(100, data.score_breakdown.eligibility?.score ?? 0)}%`, background: '#20BF7A' }} />
                </div>
              </div>
              <div className="weighted-item">
                <div className="weighted-label">
                  <span>Skills (30%)</span>
                  <b>{data.score_breakdown.skills?.score ?? 0}%</b>
                </div>
                <div className="weighted-track">
                  <div className="weighted-fill" style={{ width: `${Math.min(100, data.score_breakdown.skills?.score ?? 0)}%`, background: '#0E5842' }} />
                </div>
              </div>
              <div className="weighted-item">
                <div className="weighted-label">
                  <span>Experience (20%)</span>
                  <b>{data.score_breakdown.experience?.score ?? 0}%</b>
                </div>
                <div className="weighted-track">
                  <div className="weighted-fill" style={{ width: `${Math.min(100, data.score_breakdown.experience?.score ?? 0)}%`, background: '#10B981' }} />
                </div>
              </div>
              <div className="weighted-item">
                <div className="weighted-label">
                  <span>Interest (10%)</span>
                  <b>{data.score_breakdown.interest?.score ?? 0}%</b>
                </div>
                <div className="weighted-track">
                  <div className="weighted-fill" style={{ width: `${Math.min(100, data.score_breakdown.interest?.score ?? 0)}%`, background: '#0284C7' }} />
                </div>
              </div>
              <div className="weighted-item">
                <div className="weighted-label">
                  <span>Readiness (10%)</span>
                  <b>{data.score_breakdown.readiness?.score ?? 0}%</b>
                </div>
                <div className="weighted-track">
                  <div className="weighted-fill" style={{ width: `${Math.min(100, data.score_breakdown.readiness?.score ?? 0)}%`, background: '#B45309' }} />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* (B) Eligibility Breakdown Table */}
      <div className="fit-section">
        <div className="fit-section-header">
          <Layers size={17} />
          <h3>Eligibility Breakdown</h3>
        </div>
        <div className="fit-table-wrap">
          <table className="fit-breakdown-table">
            <thead>
              <tr>
                <th style={{ width: '38%' }}>Requirement</th>
                <th style={{ width: '32%' }}>Student Profile Match</th>
                <th style={{ width: '30%' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {data.eligibility_breakdown && data.eligibility_breakdown.length > 0 ? (
                data.eligibility_breakdown.map((item: EligibilityCriterion, idx: number) => (
                  <tr key={idx} className={item.is_mandatory ? 'mandatory-row' : ''}>
                    <td>
                      <div className="req-title-wrap">
                        {item.is_mandatory && <span className="mandatory-tag">Mandatory</span>}
                        <b>{item.requirement}</b>
                      </div>
                      {item.notes && <span className="req-subnote">{item.notes}</span>}
                    </td>
                    <td>
                      <span className="profile-match-val">{item.student_profile_value || 'Not specified in profile'}</span>
                    </td>
                    <td>
                      {getCriterionIcon(item.status)}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={3} className="table-empty-cell">
                    No specific eligibility criteria specified by listing.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* (C) Skills Match Section */}
      <div className="fit-section">
        <div className="fit-section-header">
          <TrendingUp size={17} />
          <h3>Skills Match Analysis</h3>
          <span className="skills-match-badge">
            {data.skills_analysis?.match_percentage ?? 0}% Skills Overlap
          </span>
        </div>

        {/* Visual match gauge bar */}
        <div className="skills-gauge-wrap">
          <div className="skills-gauge-bar">
            <div
              className="skills-gauge-fill"
              style={{ width: `${Math.min(100, data.skills_analysis?.match_percentage ?? 0)}%` }}
            />
          </div>
        </div>

        {/* Skill tag groups */}
        <div className="skills-groups-grid">
          <div className="skills-group-card group-matching">
            <div className="skills-group-title">
              <CheckCircle2 size={14} />
              <span>Matching Skills ({data.skills_analysis?.matching_skills?.length || 0})</span>
            </div>
            <div className="skills-tag-wrap">
              {data.skills_analysis?.matching_skills?.length ? (
                data.skills_analysis.matching_skills.map((s, i) => (
                  <span key={i} className="skill-pill pill-match">{s}</span>
                ))
              ) : (
                <span className="skill-pill-empty">None recorded</span>
              )}
            </div>
          </div>

          <div className="skills-group-card group-partial">
            <div className="skills-group-title">
              <TrendingUp size={14} />
              <span>Partially Matching ({data.skills_analysis?.partially_matching_skills?.length || 0})</span>
            </div>
            <div className="skills-tag-wrap">
              {data.skills_analysis?.partially_matching_skills?.length ? (
                data.skills_analysis.partially_matching_skills.map((s, i) => (
                  <span key={i} className="skill-pill pill-partial">{s}</span>
                ))
              ) : (
                <span className="skill-pill-empty">None recorded</span>
              )}
            </div>
          </div>

          <div className="skills-group-card group-missing">
            <div className="skills-group-title">
              <XCircle size={14} />
              <span>Missing Competencies ({data.skills_analysis?.missing_skills?.length || 0})</span>
            </div>
            <div className="skills-tag-wrap">
              {data.skills_analysis?.missing_skills?.length ? (
                data.skills_analysis.missing_skills.map((s, i) => (
                  <span key={i} className="skill-pill pill-missing">{s}</span>
                ))
              ) : (
                <span className="skill-pill-empty">All required skills present</span>
              )}
            </div>
          </div>

          <div className="skills-group-card group-transferable">
            <div className="skills-group-title">
              <Award size={14} />
              <span>Transferable Skills ({data.skills_analysis?.transferable_skills?.length || 0})</span>
            </div>
            <div className="skills-tag-wrap">
              {data.skills_analysis?.transferable_skills?.length ? (
                data.skills_analysis.transferable_skills.map((s, i) => (
                  <span key={i} className="skill-pill pill-transferable">{s}</span>
                ))
              ) : (
                <span className="skill-pill-empty">None identified</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* (D) Strengths & (E) Skill Gaps Side-by-Side */}
      <div className="fit-two-col-grid">
        <div className="fit-section strengths-card">
          <div className="fit-section-header">
            <CheckCircle2 size={17} className="text-emerald" />
            <h3>Key Strengths</h3>
          </div>
          <ul className="fit-bullet-list">
            {data.strengths && data.strengths.length > 0 ? (
              data.strengths.map((str, idx) => (
                <li key={idx}>
                  <CheckCircle2 size={15} />
                  <span>{str}</span>
                </li>
              ))
            ) : (
              <li className="empty-bullet">No standout strengths identified from the current profile.</li>
            )}
          </ul>
        </div>

        <div className="fit-section gaps-card">
          <div className="fit-section-header">
            <AlertTriangle size={17} className="text-amber" />
            <h3>Actionable Skill Gaps</h3>
          </div>
          <ul className="fit-bullet-list">
            {data.skill_gaps && data.skill_gaps.length > 0 ? (
              data.skill_gaps.map((gap, idx) => (
                <li key={idx}>
                  <AlertTriangle size={15} />
                  <span>{gap}</span>
                </li>
              ))
            ) : (
              <li className="empty-bullet">No critical skill gaps found for this role.</li>
            )}
          </ul>
        </div>
      </div>

      {/* (F) Personalized Recommendations */}
      <div className="fit-section">
        <div className="fit-section-header">
          <BrainCircuit size={17} />
          <h3>Personalized Action Plan</h3>
        </div>

        <div className="recommendations-three-col">
          <div className="rec-card">
            <div className="rec-card-head">
              <span className="rec-step-number">1</span>
              <h4>Preparation Roadmap</h4>
            </div>
            <ul className="rec-list">
              {data.personalized_recommendations?.roadmap?.length ? (
                data.personalized_recommendations.roadmap.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))
              ) : (
                <li>Review the official guidelines and prepare your materials.</li>
              )}
            </ul>
          </div>

          <div className="rec-card">
            <div className="rec-card-head">
              <span className="rec-step-number">2</span>
              <h4>Highlight Projects</h4>
            </div>
            <ul className="rec-list">
              {data.personalized_recommendations?.highlight_projects?.length ? (
                data.personalized_recommendations.highlight_projects.map((proj, idx) => (
                  <li key={idx}>{proj}</li>
                ))
              ) : (
                <li>Showcase work matching the required skill set.</li>
              )}
            </ul>
          </div>

          <div className="rec-card">
            <div className="rec-card-head">
              <span className="rec-step-number">3</span>
              <h4>Application Tips</h4>
            </div>
            <ul className="rec-list">
              {data.personalized_recommendations?.application_tips?.length ? (
                data.personalized_recommendations.application_tips.map((tip, idx) => (
                  <li key={idx}>{tip}</li>
                ))
              ) : (
                <li>Apply before the deadline and tailor your submission statement.</li>
              )}
            </ul>
          </div>
        </div>
      </div>

      {/* (G) Final Recommendation Banner */}
      <div className="final-recommendation-card">
        <div className="final-rec-top">
          <span className="eyebrow">FINAL AI RECOMMENDATION</span>
          <div className={getRecommendationBadgeClass(report.recommendation)}>
            {report.recommendation}
          </div>
        </div>
        <p className="final-rec-rationale">
          {data.final_recommendation_rationale || 'Review all prerequisite details on the official opportunity portal before submitting.'}
        </p>
      </div>
    </section>
  );
}
