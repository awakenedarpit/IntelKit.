'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  X,
  Upload,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Globe,
  Tag,
  FileText,
  ArrowRight,
  Loader2,
  Check
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { Opportunity } from '@/lib/types';

interface SubmitOpportunityModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmitted?: (opportunity?: Opportunity) => void;
}

const CATEGORIES = [
  'Internship',
  'Hackathon',
  'Open Source',
  'Fellowship',
  'Research',
  'Scholarship',
  'Competition',
  'Full-time'
];

type ProgressStage = 'idle' | 'fetching' | 'extracting' | 'validating' | 'done' | 'error';

export function SubmitOpportunityModal({ isOpen, onClose, onSubmitted }: SubmitOpportunityModalProps) {
  const [url, setUrl] = useState('');
  const [category, setCategory] = useState('Internship');
  const [notes, setNotes] = useState('');
  const [stage, setStage] = useState<ProgressStage>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [createdOpportunity, setCreatedOpportunity] = useState<Opportunity | null>(null);
  const [user, setUser] = useState<{ id: string } | null>(null);

  // Check auth
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    async function checkUser() {
      try {
        const supabase = createClient();
        const { data: { user: u } } = await supabase.auth.getUser();
        if (active) setUser(u ? { id: u.id } : null);
      } catch {
        if (active) setUser(null);
      }
    }
    void checkUser();
    return () => { active = false; };
  }, [isOpen]);

  // Handle escape key
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && stage !== 'fetching' && stage !== 'extracting' && stage !== 'validating') {
        onClose();
      }
    }
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, stage, onClose]);

  if (!isOpen) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);

    const cleanUrl = url.trim();
    if (!cleanUrl) {
      setErrorMessage('Please enter a valid opportunity URL.');
      return;
    }

    try {
      new URL(cleanUrl);
    } catch {
      setErrorMessage('Please enter a valid URL including http:// or https://');
      return;
    }

    if (!user) {
      setErrorMessage('Please sign in to submit an opportunity to the community pool.');
      return;
    }

    // Begin multi-stage progress
    setStage('fetching');

    const timer1 = setTimeout(() => {
      setStage('extracting');
    }, 1200);

    const timer2 = setTimeout(() => {
      setStage('validating');
    }, 2500);

    try {
      const res = await fetch('/api/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: cleanUrl,
          category,
          notes: notes.trim()
        })
      });

      clearTimeout(timer1);
      clearTimeout(timer2);

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || data.error || 'Failed to process opportunity submission.');
      }

      const result = await res.json();
      setStage('done');
      if (result.opportunity) {
        setCreatedOpportunity(result.opportunity);
      }

      if (onSubmitted) {
        onSubmitted(result.opportunity);
      }
    } catch (err) {
      clearTimeout(timer1);
      clearTimeout(timer2);
      setStage('error');
      setErrorMessage(err instanceof Error ? err.message : 'Error processing submission.');
    }
  }

  function handleReset() {
    setUrl('');
    setCategory('Internship');
    setNotes('');
    setStage('idle');
    setErrorMessage(null);
    setCreatedOpportunity(null);
  }

  return (
    <div className="modal-backdrop" onClick={stage === 'fetching' || stage === 'extracting' || stage === 'validating' ? undefined : onClose}>
      <div className="modal-card" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal-head">
          <div className="modal-title-wrap">
            <div className="modal-icon-badge">
              <Upload size={18} />
            </div>
            <div>
              <span className="eyebrow">COMMUNITY POOL</span>
              <h2 id="modal-title">Submit an Opportunity</h2>
            </div>
          </div>
          {stage !== 'fetching' && stage !== 'extracting' && stage !== 'validating' && (
            <button className="modal-close-btn" onClick={onClose} aria-label="Close modal">
              <X size={18} />
            </button>
          )}
        </div>

        {stage === 'done' ? (
          <div className="modal-success-view">
            <div className="success-icon-badge">
              <CheckCircle2 size={36} />
            </div>
            <h3>Opportunity Added to Community Pool!</h3>
            <p>
              IntelKit has extracted and verified the listing details. It is now live in the
              public community pool for fellow builders and students.
            </p>

            {createdOpportunity && (
              <div className="modal-opp-preview">
                <span className="soft-tag">{createdOpportunity.category}</span>
                <b>{createdOpportunity.title}</b>
                <small>{createdOpportunity.organization}</small>
              </div>
            )}

            <div className="modal-success-actions">
              {createdOpportunity ? (
                <Link
                  href={`/opportunities/${encodeURIComponent(createdOpportunity.id)}`}
                  className="button button-primary"
                  onClick={onClose}
                >
                  View listing & fit report <ArrowRight size={15} />
                </Link>
              ) : (
                <button className="button button-primary" onClick={onClose}>
                  Done
                </button>
              )}
              <button className="button button-secondary" onClick={handleReset}>
                Submit another
              </button>
            </div>
          </div>
        ) : stage === 'fetching' || stage === 'extracting' || stage === 'validating' ? (
          <div className="modal-progress-view">
            <div className="progress-spinner-wrap">
              <Sparkles size={32} className="spin-slow text-mint" />
            </div>
            <h3>IntelKit Agent at Work</h3>
            <p>Our extraction pipeline is reading the page and generating structured criteria.</p>

            <div className="extraction-steps-list">
              <div className={`step-item ${stage === 'fetching' ? 'active' : 'completed'}`}>
                <div className="step-indicator">
                  {stage === 'fetching' ? <Loader2 size={13} className="spin" /> : <Check size={13} />}
                </div>
                <span>Fetching webpage content & metadata</span>
              </div>

              <div className={`step-item ${stage === 'extracting' ? 'active' : stage === 'validating' ? 'completed' : 'pending'}`}>
                <div className="step-indicator">
                  {stage === 'extracting' ? <Loader2 size={13} className="spin" /> : stage === 'validating' ? <Check size={13} /> : '2'}
                </div>
                <span>AI extracting opportunity details & eligibility</span>
              </div>

              <div className={`step-item ${stage === 'validating' ? 'active' : 'pending'}`}>
                <div className="step-indicator">
                  {stage === 'validating' ? <Loader2 size={13} className="spin" /> : '3'}
                </div>
                <span>Validating requirements and publishing to community pool</span>
              </div>
            </div>

            <small className="progress-note">
              Please keep this window open while the listing is verified.
            </small>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="modal-form">
            <p className="modal-intro-text">
              Share a high-quality internship, hackathon, or open-source program. IntelKit will
              crawl the URL and parse requirements automatically.
            </p>

            {errorMessage && (
              <div className="fit-error-alert" role="alert">
                <AlertTriangle size={16} />
                <span>{errorMessage}</span>
              </div>
            )}

            {!user && (
              <div className="fit-auth-callout" style={{ margin: '10px 0' }}>
                <p>You must be signed in to submit an opportunity.</p>
                <Link href="/login" className="button button-secondary" style={{ marginTop: 8 }}>
                  Sign In <ArrowRight size={14} />
                </Link>
              </div>
            )}

            <div className="form-field">
              <label htmlFor="opp-url">
                <Globe size={14} />
                <span>Opportunity URL *</span>
              </label>
              <input
                id="opp-url"
                type="url"
                required
                placeholder="https://company.com/careers/internship-2027"
                value={url}
                onChange={e => setUrl(e.target.value)}
                disabled={!user}
              />
              <span className="field-hint">Direct link to official posting, application page, or announcement</span>
            </div>

            <div className="form-field">
              <label htmlFor="opp-category">
                <Tag size={14} />
                <span>Category *</span>
              </label>
              <select
                id="opp-category"
                value={category}
                onChange={e => setCategory(e.target.value)}
                disabled={!user}
              >
                {CATEGORIES.map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="opp-notes">
                <FileText size={14} />
                <span>Notes & Context (Optional)</span>
              </label>
              <textarea
                id="opp-notes"
                rows={3}
                placeholder="e.g. Requires React & Python, stipend ₹40,000/mo, deadline in 2 weeks"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                disabled={!user}
              />
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="button button-light"
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="button button-primary"
                disabled={!user || !url.trim()}
              >
                <Sparkles size={16} />
                Extract & Publish
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
