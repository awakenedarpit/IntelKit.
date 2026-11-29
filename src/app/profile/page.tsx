'use client';

import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Save,
  UserRound,
  FileText,
  Linkedin,
  Github,
  Globe,
  MapPin,
  Phone,
  Briefcase,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import ResumeImportCard, { ProfileRichSections } from '@/components/resume-import-card';
import type { ExtendedUserProfile } from '@/lib/types';

export default function Profile() {
  const [name, setName] = useState('');
  const [education, setEducation] = useState('');
  const [skills, setSkills] = useState('');
  const [interests, setInterests] = useState('');
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saveError, setSaveError] = useState('');

  // Extended profile fields
  const [extProfile, setExtProfile] = useState<ExtendedUserProfile | null>(null);
  const [showImport, setShowImport] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadProfile() {
      try {
        const supabase = createClient();
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!user) throw new Error('Please sign in again.');
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .maybeSingle();
        if (error) throw error;
        if (!active) return;
        const fullName =
          data?.full_name ||
          user.user_metadata?.full_name ||
          user.user_metadata?.name ||
          '';
        setName(fullName);
        setEducation(data?.education || '');
        setSkills(data?.skills || '');
        setInterests(data?.interests || '');

        if (data) {
          setExtProfile({
            id: user.id,
            full_name: fullName,
            education: data.education || '',
            skills: data.skills || '',
            interests: data.interests || '',
            headline: data.headline || '',
            phone: data.phone || '',
            location: data.location || '',
            linkedin_url: data.linkedin_url || '',
            github_url: data.github_url || '',
            portfolio_url: data.portfolio_url || '',
            education_details: Array.isArray(data.education_details) ? data.education_details : [],
            skills_breakdown: data.skills_breakdown || {},
            projects: Array.isArray(data.projects) ? data.projects : [],
            experience: Array.isArray(data.experience) ? data.experience : [],
            certifications: Array.isArray(data.certifications) ? data.certifications : [],
            achievements: Array.isArray(data.achievements) ? data.achievements : [],
          });
        }
      } catch (error) {
        if (active)
          setSaveError(
            error instanceof Error
              ? error.message
              : 'Could not load profile. Run the Supabase migration first.'
          );
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadProfile();
    return () => {
      active = false;
    };
  }, []);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaveError('');
    setSaved(false);
    try {
      const supabase = createClient();
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error('Please sign in again.');
      const cleanName = name.trim();
      const { error: profileError } = await supabase
        .from('profiles')
        .upsert(
          {
            id: user.id,
            full_name: cleanName,
            education: education.trim(),
            skills: skills.trim(),
            interests: interests.trim(),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        );
      if (profileError) throw profileError;
      const { error: authUpdateError } = await supabase.auth.updateUser({
        data: { full_name: cleanName },
      });
      if (authUpdateError) throw authUpdateError;
      setSaved(true);
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : 'Could not save your profile. Check the Supabase migration and try again.'
      );
    }
  }

  function handleImportComplete(updated: Partial<ExtendedUserProfile>) {
    // Refresh the form fields with imported data
    if (updated.full_name) setName(updated.full_name as string);
    if (updated.education) setEducation(updated.education as string);
    if (updated.skills) setSkills(updated.skills as string);
    setExtProfile(prev =>
      prev ? { ...prev, ...(updated as ExtendedUserProfile) } : (updated as ExtendedUserProfile)
    );
    setShowImport(false);
    setSaved(false);
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">YOUR STORY, YOUR NEXT STEP</div>
          <h1>Student profile</h1>
          <p>Your profile is saved securely to your account and available across devices.</p>
        </div>

        {/* Import from Resume CTA in page heading */}
        <button
          type="button"
          className="button button-secondary profile-import-btn"
          onClick={() => setShowImport(v => !v)}
          aria-expanded={showImport}
        >
          <FileText size={15} />
          {showImport ? 'Hide import' : 'Import from Resume'}
        </button>
      </div>

      {/* Resume Import Card */}
      {showImport && (
        <div className="profile-import-section">
          <ResumeImportCard
            existingProfile={extProfile}
            onImportComplete={handleImportComplete}
          />
        </div>
      )}

      <div className="profile-layout">
        <div>
          {/* ── Basic Info Form ── */}
          <section className="panel profile-form">
            <div className="panel-title">
              <div className="profile-avatar">
                <UserRound />
              </div>
              <div>
                <h2>Your profile</h2>
                <p>Basic information and career interests</p>
              </div>
            </div>

            {/* Contact / social links quick-view if available */}
            {extProfile && (extProfile.headline || extProfile.phone || extProfile.location) && (
              <div className="profile-quick-info">
                {extProfile.headline && (
                  <span className="profile-quick-pill">
                    <Briefcase size={12} /> {extProfile.headline}
                  </span>
                )}
                {extProfile.location && (
                  <span className="profile-quick-pill">
                    <MapPin size={12} /> {extProfile.location}
                  </span>
                )}
                {extProfile.phone && (
                  <span className="profile-quick-pill">
                    <Phone size={12} /> {extProfile.phone}
                  </span>
                )}
                {extProfile.linkedin_url && (
                  <a
                    href={extProfile.linkedin_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="profile-quick-pill profile-quick-link"
                  >
                    <Linkedin size={12} /> LinkedIn
                  </a>
                )}
                {extProfile.github_url && (
                  <a
                    href={extProfile.github_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="profile-quick-pill profile-quick-link"
                  >
                    <Github size={12} /> GitHub
                  </a>
                )}
                {extProfile.portfolio_url && (
                  <a
                    href={extProfile.portfolio_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="profile-quick-pill profile-quick-link"
                  >
                    <Globe size={12} /> Portfolio
                  </a>
                )}
              </div>
            )}

            <form onSubmit={saveProfile}>
              <label>
                Display name
                <input
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="Your name"
                  disabled={loading}
                />
              </label>
              <label>
                Education / current stage
                <input
                  value={education}
                  onChange={e => setEducation(e.target.value)}
                  placeholder="e.g. B.Tech Computer Science, 2nd year"
                  disabled={loading}
                />
              </label>
              <label>
                Skills <span>Separate with commas</span>
                <textarea
                  value={skills}
                  onChange={e => setSkills(e.target.value)}
                  placeholder="Python, React, UI design, public speaking"
                  rows={3}
                  disabled={loading}
                />
              </label>
              <label>
                Interests and goals
                <textarea
                  value={interests}
                  onChange={e => setInterests(e.target.value)}
                  placeholder="Hackathons, AI research, open source, internships…"
                  rows={3}
                  disabled={loading}
                />
              </label>
              <button className="button button-primary" type="submit" disabled={loading}>
                <Save size={16} /> Save profile
              </button>
              {saved && (
                <p className="success-note">
                  <CheckCircle2 size={15} /> Profile saved to your account.
                </p>
              )}
              {saveError && (
                <p className="error-note" role="alert">
                  {saveError}
                </p>
              )}
            </form>
          </section>

          {/* ── Rich Profile Sections (populated after resume import) ── */}
          {extProfile && <ProfileRichSections profile={extProfile} />}
        </div>

        <aside className="panel profile-aside">
          <div className="eyebrow">PROFILE CHECKLIST</div>
          <h3>Build a profile that works for you</h3>
          <p>More context helps you reflect on your goals and evaluate opportunities.</p>
          <ul>
            <li>
              <CheckCircle2 size={16} /> Add your education
            </li>
            <li>
              <CheckCircle2 size={16} /> List your strongest skills
            </li>
            <li>
              <CheckCircle2 size={16} /> Share your interests
            </li>
            <li>
              <CheckCircle2 size={16} /> Keep your resume up to date
            </li>
            <li style={{ color: extProfile?.projects?.length ? 'var(--violet)' : undefined }}>
              <CheckCircle2 size={16} /> Add projects from resume
            </li>
            <li style={{ color: extProfile?.experience?.length ? 'var(--violet)' : undefined }}>
              <CheckCircle2 size={16} /> Import experience history
            </li>
          </ul>

          <div className="profile-aside-import-cta">
            <p className="profile-aside-import-label">Speed up your profile with AI</p>
            <button
              type="button"
              className="button button-secondary button-full"
              onClick={() => { setShowImport(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
            >
              <FileText size={14} /> Import from Resume
            </button>
          </div>
        </aside>
      </div>
    </>
  );
}
