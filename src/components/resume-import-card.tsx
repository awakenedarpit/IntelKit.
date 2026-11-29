'use client';

import {
  useCallback,
  useRef,
  useState,
  type DragEvent,
  type ChangeEvent,
} from 'react';
import {
  Upload,
  FileText,
  X,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Plus,
  Trash2,
  Edit3,
  ArrowLeftRight,
  Loader2,
  RefreshCw,
  Eye,
  EyeOff,
  Link,
  Github,
  Linkedin,
  Globe,
  Phone,
  MapPin,
  GraduationCap,
  Briefcase,
  Code2,
  FolderGit2,
  Award,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type {
  ExtractedResumeData,
  ResumeEducationDetail,
  ResumeProject,
  ResumeExperience,
  ResumeSkillsBreakdown,
  ExtendedUserProfile,
  ImportSection,
} from '@/lib/types';

// ─── Constants ────────────────────────────────────────────────────────────────
const MAX_SIZE_MB = 10;
const MAX_SIZE_BYTES = MAX_SIZE_MB * 1024 * 1024;
const ALLOWED_MIME = 'application/pdf';
const ALLOWED_EXT = '.pdf';

type UploadPhase =
  | 'idle'
  | 'validating'
  | 'uploading'
  | 'extracting'
  | 'review'
  | 'conflicts'
  | 'saving'
  | 'done'
  | 'error';

interface ConflictItem {
  field: string;
  label: string;
  existingValue: string;
  extractedValue: string;
  chosen: 'existing' | 'extracted' | 'merged';
  mergedValue?: string;
}

interface ResumeImportCardProps {
  existingProfile: ExtendedUserProfile | null;
  onImportComplete: (updated: Partial<ExtendedUserProfile>) => void;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function validateFile(file: File): string | null {
  if (file.type !== ALLOWED_MIME && !file.name.toLowerCase().endsWith(ALLOWED_EXT)) {
    return 'Please upload a PDF file.';
  }
  if (file.size > MAX_SIZE_BYTES) {
    return `File is too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Maximum size is ${MAX_SIZE_MB} MB.`;
  }
  return null;
}

function allSkills(sb: ResumeSkillsBreakdown): string[] {
  return [
    ...(sb.languages ?? []),
    ...(sb.frameworks ?? []),
    ...(sb.databases ?? []),
    ...(sb.tools ?? []),
    ...(sb.cloud ?? []),
    ...(sb.ai_ml ?? []),
    ...(sb.other ?? []),
  ];
}

// ─── Skill Tag ────────────────────────────────────────────────────────────────
function SkillTag({ label, onRemove }: { label: string; onRemove?: () => void }) {
  return (
    <span className="ri-skill-tag">
      {label}
      {onRemove && (
        <button
          type="button"
          className="ri-skill-tag-remove"
          onClick={onRemove}
          aria-label={`Remove ${label}`}
        >
          <X size={10} />
        </button>
      )}
    </span>
  );
}

// ─── Section Toggle ──────────────────────────────────────────────────────────
function SectionHeader({
  icon,
  label,
  count,
  selected,
  onToggle,
  expanded,
  onExpand,
}: {
  icon: React.ReactNode;
  label: string;
  count: number;
  selected: boolean;
  onToggle: () => void;
  expanded: boolean;
  onExpand: () => void;
}) {
  return (
    <div className="ri-section-header">
      <label className="ri-section-check" htmlFor={`sec-${label}`}>
        <input
          id={`sec-${label}`}
          type="checkbox"
          checked={selected}
          onChange={onToggle}
          aria-label={`Import ${label} section`}
        />
        <div className="ri-section-icon">{icon}</div>
        <span className="ri-section-label">{label}</span>
        {count > 0 && <span className="ri-section-count">{count}</span>}
      </label>
      <button
        type="button"
        className="ri-section-expand"
        onClick={onExpand}
        aria-expanded={expanded}
        aria-label={expanded ? `Collapse ${label}` : `Expand ${label}`}
      >
        {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
      </button>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function ResumeImportCard({
  existingProfile,
  onImportComplete,
}: ResumeImportCardProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Phase
  const [phase, setPhase] = useState<UploadPhase>('idle');
  const [error, setError] = useState<string>('');
  const [successMsg, setSuccessMsg] = useState<string>('');

  // Upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [extractionStep, setExtractionStep] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  // Extracted data
  const [extracted, setExtracted] = useState<ExtractedResumeData | null>(null);

  // Review state – which sections are selected for import
  const [selectedSections, setSelectedSections] = useState<Set<ImportSection>>(
    new Set(['personal_info', 'education_details', 'skills_breakdown', 'projects', 'experience', 'certifications', 'achievements'])
  );
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set(['personal_info']));

  // Edit state for review
  const [editedExtracted, setEditedExtracted] = useState<ExtractedResumeData | null>(null);

  // Conflict resolution
  const [conflicts, setConflicts] = useState<ConflictItem[]>([]);

  // ── File validation & selection ─────────────────────────────────────────────
  const handleFileSelect = useCallback((file: File) => {
    setError('');
    setSuccessMsg('');
    setPhase('validating');
    const validationError = validateFile(file);
    if (validationError) {
      setError(validationError);
      setPhase('error');
      return;
    }
    setSelectedFile(file);
    setPhase('idle');
  }, []);

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFileSelect(file);
    e.target.value = '';
  };

  const handleDrop = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDragging(false);
      const file = e.dataTransfer.files?.[0];
      if (file) handleFileSelect(file);
    },
    [handleFileSelect]
  );

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => setIsDragging(false);

  // ── Upload & extract ────────────────────────────────────────────────────────
  const handleUpload = useCallback(async () => {
    if (!selectedFile) return;

    setError('');
    setUploadProgress(0);
    setPhase('uploading');

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);

      // Simulate progress ticks
      let prog = 0;
      const progressInterval = setInterval(() => {
        prog = Math.min(prog + Math.random() * 15, 85);
        setUploadProgress(Math.round(prog));
      }, 350);

      setPhase('extracting');
      setExtractionStep('Parsing PDF structure…');

      const steps = [
        'Detecting text layers…',
        'Running OCR on scanned pages…',
        'Extracting personal information…',
        'Analysing education & skills…',
        'Parsing projects & experience…',
        'Finalising structured output…',
      ];
      let stepIdx = 0;
      const stepInterval = setInterval(() => {
        if (stepIdx < steps.length) {
          setExtractionStep(steps[stepIdx++]);
        }
      }, 1800);

      const response = await fetch('/api/resume/extract', {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      });

      clearInterval(progressInterval);
      clearInterval(stepInterval);
      setUploadProgress(100);

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data?.error || `Server error ${response.status}`);
      }

      const data = await response.json();
      const result: ExtractedResumeData = data.data;

      setExtracted(result);
      setEditedExtracted(JSON.parse(JSON.stringify(result))); // deep clone

      // Detect conflicts
      const detectedConflicts: ConflictItem[] = [];
      if (existingProfile) {
        if (result.personal_info.name && existingProfile.full_name &&
          result.personal_info.name.trim().toLowerCase() !== existingProfile.full_name.trim().toLowerCase()) {
          detectedConflicts.push({
            field: 'full_name',
            label: 'Full Name',
            existingValue: existingProfile.full_name,
            extractedValue: result.personal_info.name,
            chosen: 'extracted',
          });
        }
        const extractedSkillsStr = allSkills(result.skills_breakdown).join(', ');
        if (extractedSkillsStr && existingProfile.skills && existingProfile.skills !== extractedSkillsStr) {
          detectedConflicts.push({
            field: 'skills',
            label: 'Skills (plain text)',
            existingValue: existingProfile.skills,
            extractedValue: extractedSkillsStr,
            chosen: 'merged',
            mergedValue: Array.from(new Set([
              ...existingProfile.skills.split(',').map(s => s.trim()),
              ...allSkills(result.skills_breakdown),
            ])).filter(Boolean).join(', '),
          });
        }
        if (result.education_details[0]?.institution && existingProfile.education &&
          !existingProfile.education.toLowerCase().includes(result.education_details[0].institution.toLowerCase())) {
          detectedConflicts.push({
            field: 'education',
            label: 'Education (plain text)',
            existingValue: existingProfile.education,
            extractedValue: `${result.education_details[0].degree || ''} at ${result.education_details[0].institution}`.trim(),
            chosen: 'extracted',
          });
        }
      }

      setConflicts(detectedConflicts);

      if (detectedConflicts.length > 0) {
        setPhase('conflicts');
      } else {
        setPhase('review');
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        setPhase('idle');
        setError('Upload cancelled.');
      } else {
        setError(err instanceof Error ? err.message : 'Extraction failed. Please try again.');
        setPhase('error');
      }
    }
  }, [selectedFile, existingProfile]);

  const handleCancel = () => {
    abortRef.current?.abort();
    setPhase('idle');
    setSelectedFile(null);
    setUploadProgress(0);
    setExtractionStep('');
    setError('');
  };

  const handleRetry = () => {
    setPhase('idle');
    setError('');
    setSelectedFile(null);
  };

  // ── Section toggling ────────────────────────────────────────────────────────
  const toggleSection = (section: ImportSection) => {
    setSelectedSections(prev => {
      const next = new Set(prev);
      if (next.has(section)) next.delete(section);
      else next.add(section);
      return next;
    });
  };

  const toggleExpand = (section: string) => {
    setExpandedSections(prev => {
      const next = new Set(prev);
      if (next.has(section)) next.delete(section);
      else next.add(section);
      return next;
    });
  };

  // ── Edit helpers ────────────────────────────────────────────────────────────
  const setPersonalField = (field: keyof ExtractedResumeData['personal_info'], value: string) => {
    setEditedExtracted(prev => prev ? {
      ...prev,
      personal_info: { ...prev.personal_info, [field]: value },
    } : prev);
  };

  const setEducationField = (idx: number, field: keyof ResumeEducationDetail, value: string) => {
    setEditedExtracted(prev => {
      if (!prev) return prev;
      const edu = [...prev.education_details];
      edu[idx] = { ...edu[idx], [field]: value };
      return { ...prev, education_details: edu };
    });
  };

  const removeEducation = (idx: number) => {
    setEditedExtracted(prev => prev ? {
      ...prev,
      education_details: prev.education_details.filter((_, i) => i !== idx),
    } : prev);
  };

  const addEducation = () => {
    setEditedExtracted(prev => prev ? {
      ...prev,
      education_details: [...prev.education_details, { institution: '', degree: '' }],
    } : prev);
  };

  const setProjectField = (idx: number, field: keyof ResumeProject, value: string | string[]) => {
    setEditedExtracted(prev => {
      if (!prev) return prev;
      const projects = [...prev.projects];
      projects[idx] = { ...projects[idx], [field]: value };
      return { ...prev, projects };
    });
  };

  const removeProject = (idx: number) => {
    setEditedExtracted(prev => prev ? {
      ...prev,
      projects: prev.projects.filter((_, i) => i !== idx),
    } : prev);
  };

  const setExperienceField = (idx: number, field: keyof ResumeExperience, value: string | string[]) => {
    setEditedExtracted(prev => {
      if (!prev) return prev;
      const experience = [...prev.experience];
      experience[idx] = { ...experience[idx], [field]: value };
      return { ...prev, experience };
    });
  };

  const removeExperience = (idx: number) => {
    setEditedExtracted(prev => prev ? {
      ...prev,
      experience: prev.experience.filter((_, i) => i !== idx),
    } : prev);
  };

  const removeSkill = (category: keyof ResumeSkillsBreakdown, skill: string) => {
    setEditedExtracted(prev => {
      if (!prev) return prev;
      const sb = { ...prev.skills_breakdown };
      sb[category] = (sb[category] ?? []).filter(s => s !== skill);
      return { ...prev, skills_breakdown: sb };
    });
  };

  const addSkill = (category: keyof ResumeSkillsBreakdown, skill: string) => {
    setEditedExtracted(prev => {
      if (!prev) return prev;
      const sb = { ...prev.skills_breakdown };
      if (!(sb[category] ?? []).includes(skill)) {
        sb[category] = [...(sb[category] ?? []), skill];
      }
      return { ...prev, skills_breakdown: sb };
    });
  };

  const removeListItem = (key: 'certifications' | 'awards' | 'hackathons' | 'extracurriculars' | 'interests', idx: number) => {
    setEditedExtracted(prev => prev ? {
      ...prev,
      [key]: prev[key].filter((_, i) => i !== idx),
    } : prev);
  };

  // ── Conflict resolution helpers ─────────────────────────────────────────────
  const setConflictChoice = (field: string, choice: 'existing' | 'extracted' | 'merged', mergedValue?: string) => {
    setConflicts(prev => prev.map(c => c.field === field ? { ...c, chosen: choice, mergedValue } : c));
  };

  const proceedFromConflicts = () => setPhase('review');

  // ── Save ────────────────────────────────────────────────────────────────────
  const handleSave = async () => {
    if (!editedExtracted) return;
    setPhase('saving');
    setError('');

    try {
      const supabase = createClient();
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) throw new Error('Please sign in again.');

      // Build update payload based on selected sections
      const update: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };

      if (selectedSections.has('personal_info')) {
        const pi = editedExtracted.personal_info;
        if (pi.name) update['full_name'] = pi.name;
        if (pi.headline) update['headline'] = pi.headline;
        if (pi.phone) update['phone'] = pi.phone;
        if (pi.location) update['location'] = pi.location;
        if (pi.linkedin) update['linkedin_url'] = pi.linkedin;
        if (pi.github) update['github_url'] = pi.github;
        if (pi.portfolio) update['portfolio_url'] = pi.portfolio;
      }

      if (selectedSections.has('education_details')) {
        update['education_details'] = editedExtracted.education_details;
        // Update legacy plain text education too
        const firstEdu = editedExtracted.education_details[0];
        if (firstEdu) {
          update['education'] = [firstEdu.degree, firstEdu.institution].filter(Boolean).join(' at ');
        }
      }

      if (selectedSections.has('skills_breakdown')) {
        update['skills_breakdown'] = editedExtracted.skills_breakdown;
        // Apply conflict resolution for skills
        const skillsConflict = conflicts.find(c => c.field === 'skills');
        if (skillsConflict) {
          if (skillsConflict.chosen === 'merged') {
            update['skills'] = skillsConflict.mergedValue;
          } else if (skillsConflict.chosen === 'extracted') {
            update['skills'] = allSkills(editedExtracted.skills_breakdown).join(', ');
          }
          // 'existing' — don't overwrite skills plain text
        } else {
          update['skills'] = allSkills(editedExtracted.skills_breakdown).join(', ');
        }
      }

      if (selectedSections.has('projects')) {
        update['projects'] = editedExtracted.projects;
      }

      if (selectedSections.has('experience')) {
        update['experience'] = editedExtracted.experience;
      }

      if (selectedSections.has('certifications')) {
        update['certifications'] = editedExtracted.certifications;
      }

      if (selectedSections.has('achievements')) {
        update['achievements'] = [
          ...editedExtracted.awards,
          ...editedExtracted.hackathons,
          ...editedExtracted.extracurriculars,
        ];
      }

      // Apply conflict choices for personal fields
      conflicts.forEach(conflict => {
        if (conflict.field === 'full_name' && selectedSections.has('personal_info')) {
          if (conflict.chosen === 'existing') {
            delete update['full_name'];
          } else if (conflict.chosen === 'merged' && conflict.mergedValue) {
            update['full_name'] = conflict.mergedValue;
          }
        }
        if (conflict.field === 'education' && selectedSections.has('education_details')) {
          if (conflict.chosen === 'existing') {
            delete update['education'];
          }
        }
      });

      const { error: upsertError } = await supabase
        .from('profiles')
        .upsert({ id: user.id, ...update }, { onConflict: 'id' });

      if (upsertError) throw upsertError;

      setSuccessMsg('Profile updated successfully from your resume! ✓');
      setPhase('done');
      onImportComplete(update as Partial<ExtendedUserProfile>);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save profile. Please try again.');
      setPhase('error');
    }
  };

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="ri-card">
      <div className="ri-card-header">
        <div className="ri-card-icon">
          <FileText size={20} />
        </div>
        <div>
          <h2 className="ri-card-title">Import Profile from Resume</h2>
          <p className="ri-card-subtitle">
            Upload your PDF resume and we&apos;ll extract your profile details automatically.
          </p>
        </div>
      </div>

      {/* ─── Error banner ─── */}
      {error && (
        <div className="ri-banner ri-banner-error" role="alert" aria-live="assertive">
          <AlertCircle size={15} />
          <span>{error}</span>
          <button type="button" className="ri-banner-close" onClick={() => setError('')} aria-label="Dismiss error">
            <X size={13} />
          </button>
        </div>
      )}

      {/* ─── Success banner ─── */}
      {successMsg && (
        <div className="ri-banner ri-banner-success" role="status" aria-live="polite">
          <CheckCircle2 size={15} />
          <span>{successMsg}</span>
          <button type="button" className="ri-banner-close" onClick={() => setSuccessMsg('')} aria-label="Dismiss">
            <X size={13} />
          </button>
        </div>
      )}

      {/* ═══ PHASE: idle — drop zone ════════════════════════════════════════════ */}
      {(phase === 'idle' || phase === 'validating' || phase === 'error') && (
        <div
          className={`ri-dropzone${isDragging ? ' ri-dropzone-active' : ''}${selectedFile ? ' ri-dropzone-selected' : ''}`}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onClick={() => !selectedFile && fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          aria-label="Drop PDF here or click to select"
          onKeyDown={e => e.key === 'Enter' && fileInputRef.current?.click()}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={ALLOWED_EXT}
            className="sr-only"
            onChange={handleInputChange}
            aria-label="Select PDF resume file"
          />
          {!selectedFile ? (
            <>
              <div className="ri-dropzone-icon">
                <Upload size={28} />
              </div>
              <p className="ri-dropzone-label">
                {isDragging ? 'Drop your PDF here' : 'Drag & drop your resume here'}
              </p>
              <p className="ri-dropzone-hint">PDF only · Max {MAX_SIZE_MB} MB</p>
              <button
                type="button"
                className="button button-secondary ri-browse-btn"
                onClick={e => { e.stopPropagation(); fileInputRef.current?.click(); }}
              >
                Browse files
              </button>
            </>
          ) : (
            <div className="ri-file-selected">
              <div className="ri-file-icon">
                <FileText size={22} />
              </div>
              <div className="ri-file-info">
                <span className="ri-file-name">{selectedFile.name}</span>
                <span className="ri-file-size">{(selectedFile.size / 1024).toFixed(0)} KB</span>
              </div>
              <div className="ri-file-actions">
                <button
                  type="button"
                  className="button button-primary"
                  onClick={e => { e.stopPropagation(); void handleUpload(); }}
                >
                  <Upload size={14} /> Extract profile
                </button>
                <button
                  type="button"
                  className="ri-remove-file"
                  onClick={e => { e.stopPropagation(); setSelectedFile(null); setError(''); }}
                  aria-label="Remove file"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ═══ PHASE: uploading / extracting ══════════════════════════════════════ */}
      {(phase === 'uploading' || phase === 'extracting') && (
        <div className="ri-progress-panel">
          <div className="ri-progress-icon">
            <Loader2 size={30} className="ri-spin" />
          </div>
          <p className="ri-progress-title">
            {phase === 'uploading' ? 'Uploading resume…' : 'Extracting profile data…'}
          </p>
          <p className="ri-progress-step">{extractionStep || 'Preparing…'}</p>
          <div className="ri-progress-bar-wrap">
            <div className="ri-progress-bar" style={{ width: `${uploadProgress}%` }} />
          </div>
          <p className="ri-progress-pct">{uploadProgress}%</p>
          <button type="button" className="button button-secondary ri-cancel-btn" onClick={handleCancel}>
            <X size={13} /> Cancel
          </button>
        </div>
      )}

      {/* ═══ PHASE: conflicts ════════════════════════════════════════════════════ */}
      {phase === 'conflicts' && conflicts.length > 0 && (
        <div className="ri-conflict-panel">
          <div className="ri-conflict-header">
            <ArrowLeftRight size={18} />
            <div>
              <h3 className="ri-conflict-title">Conflict Resolution</h3>
              <p className="ri-conflict-subtitle">
                We found {conflicts.length} field{conflicts.length > 1 ? 's' : ''} that differ from your existing profile. Choose which value to keep.
              </p>
            </div>
          </div>

          {conflicts.map(conflict => (
            <div key={conflict.field} className="ri-conflict-item">
              <div className="ri-conflict-field-label">{conflict.label}</div>
              <div className="ri-conflict-options">
                {/* Existing */}
                <button
                  type="button"
                  className={`ri-conflict-option${conflict.chosen === 'existing' ? ' ri-conflict-option-selected' : ''}`}
                  onClick={() => setConflictChoice(conflict.field, 'existing')}
                >
                  <div className="ri-conflict-option-label">
                    <Eye size={12} /> Current value
                    {conflict.chosen === 'existing' && <CheckCircle2 size={12} className="ri-conflict-check" />}
                  </div>
                  <div className="ri-conflict-value">{conflict.existingValue || <em>empty</em>}</div>
                </button>
                {/* Extracted */}
                <button
                  type="button"
                  className={`ri-conflict-option${conflict.chosen === 'extracted' ? ' ri-conflict-option-selected' : ''}`}
                  onClick={() => setConflictChoice(conflict.field, 'extracted')}
                >
                  <div className="ri-conflict-option-label">
                    <FileText size={12} /> From resume
                    {conflict.chosen === 'extracted' && <CheckCircle2 size={12} className="ri-conflict-check" />}
                  </div>
                  <div className="ri-conflict-value ri-conflict-value-new">{conflict.extractedValue}</div>
                </button>
                {/* Merged (if applicable) */}
                {conflict.mergedValue && (
                  <button
                    type="button"
                    className={`ri-conflict-option${conflict.chosen === 'merged' ? ' ri-conflict-option-selected' : ''}`}
                    onClick={() => setConflictChoice(conflict.field, 'merged')}
                  >
                    <div className="ri-conflict-option-label">
                      <EyeOff size={12} /> Merge both
                      {conflict.chosen === 'merged' && <CheckCircle2 size={12} className="ri-conflict-check" />}
                    </div>
                    <div className="ri-conflict-value ri-conflict-value-merged">{conflict.mergedValue}</div>
                  </button>
                )}
              </div>
            </div>
          ))}

          <button type="button" className="button button-primary ri-conflict-proceed-btn" onClick={proceedFromConflicts}>
            Continue to Review
          </button>
        </div>
      )}

      {/* ═══ PHASE: review ═══════════════════════════════════════════════════════ */}
      {phase === 'review' && editedExtracted && (
        <div className="ri-review-panel">
          <div className="ri-review-header">
            <h3 className="ri-review-title">Review Extracted Profile</h3>
            <p className="ri-review-subtitle">
              Select the sections to import, review and edit the extracted data, then save.
            </p>
          </div>

          {/* ── Personal Info ── */}
          <div className="ri-section">
            <SectionHeader
              icon={<Edit3 size={15} />}
              label="Personal Information"
              count={Object.values(editedExtracted.personal_info).filter(Boolean).length}
              selected={selectedSections.has('personal_info')}
              onToggle={() => toggleSection('personal_info')}
              expanded={expandedSections.has('personal_info')}
              onExpand={() => toggleExpand('personal_info')}
            />
            {expandedSections.has('personal_info') && (
              <div className="ri-section-body">
                <div className="ri-fields-grid">
                  {([
                    ['name', 'Full Name', 'text'],
                    ['headline', 'Headline / Title', 'text'],
                    ['email', 'Email', 'email'],
                    ['phone', 'Phone', 'tel'],
                    ['location', 'Location', 'text'],
                    ['linkedin', 'LinkedIn URL', 'url'],
                    ['github', 'GitHub URL', 'url'],
                    ['portfolio', 'Portfolio URL', 'url'],
                  ] as [keyof ExtractedResumeData['personal_info'], string, string][]).map(([field, label, type]) => (
                    <label key={field} className="ri-field-label">
                      {label}
                      <input
                        type={type}
                        className="ri-field-input"
                        value={(editedExtracted.personal_info[field] as string) ?? ''}
                        onChange={e => setPersonalField(field, e.target.value)}
                        placeholder={`Enter ${label.toLowerCase()}`}
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* ── Education ── */}
          <div className="ri-section">
            <SectionHeader
              icon={<GraduationCap size={15} />}
              label="Education"
              count={editedExtracted.education_details.length}
              selected={selectedSections.has('education_details')}
              onToggle={() => toggleSection('education_details')}
              expanded={expandedSections.has('education_details')}
              onExpand={() => toggleExpand('education_details')}
            />
            {expandedSections.has('education_details') && (
              <div className="ri-section-body">
                {editedExtracted.education_details.map((edu, idx) => (
                  <div key={idx} className="ri-edu-item">
                    <button type="button" className="ri-item-remove" onClick={() => removeEducation(idx)} aria-label="Remove">
                      <Trash2 size={13} />
                    </button>
                    <div className="ri-fields-grid">
                      {([
                        ['institution', 'Institution'],
                        ['degree', 'Degree'],
                        ['branch', 'Branch / Major'],
                        ['start_year', 'Start Year'],
                        ['grad_year', 'Graduation Year'],
                        ['cgpa', 'CGPA / Grade'],
                      ] as [keyof ResumeEducationDetail, string][]).map(([f, l]) => (
                        <label key={f} className="ri-field-label">
                          {l}
                          <input
                            type="text"
                            className="ri-field-input"
                            value={(edu[f] as string | null | undefined) ?? ''}
                            onChange={e => setEducationField(idx, f, e.target.value)}
                            placeholder={l}
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
                <button type="button" className="ri-add-btn" onClick={addEducation}>
                  <Plus size={13} /> Add education
                </button>
              </div>
            )}
          </div>

          {/* ── Skills ── */}
          <div className="ri-section">
            <SectionHeader
              icon={<Code2 size={15} />}
              label="Technical Skills"
              count={allSkills(editedExtracted.skills_breakdown).length}
              selected={selectedSections.has('skills_breakdown')}
              onToggle={() => toggleSection('skills_breakdown')}
              expanded={expandedSections.has('skills_breakdown')}
              onExpand={() => toggleExpand('skills_breakdown')}
            />
            {expandedSections.has('skills_breakdown') && (
              <div className="ri-section-body">
                {(Object.entries(editedExtracted.skills_breakdown) as [keyof ResumeSkillsBreakdown, string[]][]).map(([cat, skills]) => (
                  skills && skills.length > 0 ? (
                    <div key={cat} className="ri-skill-category">
                      <span className="ri-skill-cat-label">{cat}</span>
                      <div className="ri-skill-tags">
                        {skills.map(s => (
                          <SkillTag key={s} label={s} onRemove={() => removeSkill(cat, s)} />
                        ))}
                        <AddSkillInline onAdd={skill => addSkill(cat, skill)} />
                      </div>
                    </div>
                  ) : null
                ))}
              </div>
            )}
          </div>

          {/* ── Projects ── */}
          <div className="ri-section">
            <SectionHeader
              icon={<FolderGit2 size={15} />}
              label="Projects"
              count={editedExtracted.projects.length}
              selected={selectedSections.has('projects')}
              onToggle={() => toggleSection('projects')}
              expanded={expandedSections.has('projects')}
              onExpand={() => toggleExpand('projects')}
            />
            {expandedSections.has('projects') && (
              <div className="ri-section-body">
                {editedExtracted.projects.map((proj, idx) => (
                  <div key={idx} className="ri-project-item">
                    <div className="ri-item-header">
                      <span className="ri-item-title">{proj.title || `Project ${idx + 1}`}</span>
                      <button type="button" className="ri-item-remove" onClick={() => removeProject(idx)} aria-label="Remove project">
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <div className="ri-fields-grid">
                      <label className="ri-field-label ri-field-full">
                        Title
                        <input type="text" className="ri-field-input" value={proj.title ?? ''} onChange={e => setProjectField(idx, 'title', e.target.value)} placeholder="Project title" />
                      </label>
                      <label className="ri-field-label ri-field-full">
                        Description
                        <textarea className="ri-field-input ri-field-textarea" value={proj.desc ?? ''} onChange={e => setProjectField(idx, 'desc', e.target.value)} placeholder="Project description" rows={2} />
                      </label>
                      <label className="ri-field-label">
                        GitHub URL
                        <input type="url" className="ri-field-input" value={proj.github ?? ''} onChange={e => setProjectField(idx, 'github', e.target.value)} placeholder="https://github.com/…" />
                      </label>
                      <label className="ri-field-label">
                        Live URL
                        <input type="url" className="ri-field-input" value={proj.live_url ?? ''} onChange={e => setProjectField(idx, 'live_url', e.target.value)} placeholder="https://…" />
                      </label>
                    </div>
                    {proj.tech && proj.tech.length > 0 && (
                      <div className="ri-skill-tags ri-proj-tech">
                        {proj.tech.map(t => <SkillTag key={t} label={t} />)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* ── Experience ── */}
          <div className="ri-section">
            <SectionHeader
              icon={<Briefcase size={15} />}
              label="Experience"
              count={editedExtracted.experience.length}
              selected={selectedSections.has('experience')}
              onToggle={() => toggleSection('experience')}
              expanded={expandedSections.has('experience')}
              onExpand={() => toggleExpand('experience')}
            />
            {expandedSections.has('experience') && (
              <div className="ri-section-body">
                {editedExtracted.experience.map((exp, idx) => (
                  <div key={idx} className="ri-exp-item">
                    <div className="ri-item-header">
                      <span className="ri-item-title">{exp.role || `Experience ${idx + 1}`} {exp.org ? `@ ${exp.org}` : ''}</span>
                      <button type="button" className="ri-item-remove" onClick={() => removeExperience(idx)} aria-label="Remove experience">
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <div className="ri-fields-grid">
                      <label className="ri-field-label">
                        Organisation
                        <input type="text" className="ri-field-input" value={exp.org ?? ''} onChange={e => setExperienceField(idx, 'org', e.target.value)} placeholder="Company / org" />
                      </label>
                      <label className="ri-field-label">
                        Role
                        <input type="text" className="ri-field-input" value={exp.role ?? ''} onChange={e => setExperienceField(idx, 'role', e.target.value)} placeholder="Job title" />
                      </label>
                      <label className="ri-field-label">
                        Type
                        <input type="text" className="ri-field-input" value={exp.type ?? ''} onChange={e => setExperienceField(idx, 'type', e.target.value)} placeholder="Internship / Full-time…" />
                      </label>
                      <label className="ri-field-label">
                        Dates
                        <input type="text" className="ri-field-input" value={exp.dates ?? ''} onChange={e => setExperienceField(idx, 'dates', e.target.value)} placeholder="Jan 2024 – May 2024" />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* ── Certifications & Achievements ── */}
          <div className="ri-section">
            <SectionHeader
              icon={<Award size={15} />}
              label="Certifications & Achievements"
              count={editedExtracted.certifications.length + editedExtracted.awards.length + editedExtracted.hackathons.length}
              selected={selectedSections.has('certifications')}
              onToggle={() => toggleSection('certifications')}
              expanded={expandedSections.has('certifications')}
              onExpand={() => toggleExpand('certifications')}
            />
            {expandedSections.has('certifications') && (
              <div className="ri-section-body">
                {editedExtracted.certifications.length > 0 && (
                  <div className="ri-list-group">
                    <span className="ri-skill-cat-label">Certifications</span>
                    {editedExtracted.certifications.map((c, i) => (
                      <div key={i} className="ri-list-item">
                        <span>{c}</span>
                        <button type="button" className="ri-item-remove" onClick={() => removeListItem('certifications', i)}>
                          <Trash2 size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {editedExtracted.awards.length > 0 && (
                  <div className="ri-list-group">
                    <span className="ri-skill-cat-label">Awards</span>
                    {editedExtracted.awards.map((a, i) => (
                      <div key={i} className="ri-list-item">
                        <span>{a}</span>
                        <button type="button" className="ri-item-remove" onClick={() => removeListItem('awards', i)}>
                          <Trash2 size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {editedExtracted.hackathons.length > 0 && (
                  <div className="ri-list-group">
                    <span className="ri-skill-cat-label">Hackathons</span>
                    {editedExtracted.hackathons.map((h, i) => (
                      <div key={i} className="ri-list-item">
                        <span>{h}</span>
                        <button type="button" className="ri-item-remove" onClick={() => removeListItem('hackathons', i)}>
                          <Trash2 size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ── Action bar ── */}
          <div className="ri-action-bar">
            <div className="ri-action-info">
              <span>
                {selectedSections.size} of 7 sections selected
              </span>
            </div>
            <div className="ri-action-buttons">
              <button type="button" className="button button-secondary" onClick={handleCancel}>
                Cancel
              </button>
              <button type="button" className="button button-primary" onClick={() => void handleSave()} disabled={selectedSections.size === 0}>
                <CheckCircle2 size={14} />
                Save selected sections
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══ PHASE: saving ═══════════════════════════════════════════════════════ */}
      {phase === 'saving' && (
        <div className="ri-progress-panel">
          <div className="ri-progress-icon">
            <Loader2 size={30} className="ri-spin" />
          </div>
          <p className="ri-progress-title">Saving profile…</p>
        </div>
      )}

      {/* ═══ PHASE: done ═════════════════════════════════════════════════════════ */}
      {phase === 'done' && (
        <div className="ri-done-panel">
          <div className="ri-done-icon">
            <CheckCircle2 size={32} />
          </div>
          <h3 className="ri-done-title">Profile imported!</h3>
          <p className="ri-done-subtitle">{successMsg}</p>
          <button type="button" className="button button-secondary" onClick={handleRetry}>
            <RefreshCw size={13} /> Import another resume
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Inline skill adder ───────────────────────────────────────────────────────
function AddSkillInline({ onAdd }: { onAdd: (s: string) => void }) {
  const [val, setVal] = useState('');
  const submit = () => {
    const trimmed = val.trim();
    if (trimmed) { onAdd(trimmed); setVal(''); }
  };
  return (
    <span className="ri-add-skill-inline">
      <input
        type="text"
        className="ri-add-skill-input"
        value={val}
        onChange={e => setVal(e.target.value)}
        onKeyDown={e => e.key === 'Enter' && submit()}
        placeholder="+ Add"
        aria-label="Add skill"
      />
      {val && (
        <button type="button" className="ri-add-skill-btn" onClick={submit}>
          <Plus size={11} />
        </button>
      )}
    </span>
  );
}

// ─── Rich Profile Sections display ───────────────────────────────────────────
export function ProfileRichSections({ profile }: { profile: ExtendedUserProfile }) {
  const hasLinks = profile.linkedin_url || profile.github_url || profile.portfolio_url;
  const hasProjects = profile.projects && profile.projects.length > 0;
  const hasExperience = profile.experience && profile.experience.length > 0;
  const hasSkillsBreakdown = profile.skills_breakdown && Object.values(profile.skills_breakdown).some(a => a && a.length > 0);
  const hasCerts = profile.certifications && profile.certifications.length > 0;

  if (!hasLinks && !hasProjects && !hasExperience && !hasSkillsBreakdown && !hasCerts) return null;

  return (
    <div className="ri-rich-sections">
      {/* Links */}
      {hasLinks && (
        <div className="ri-rich-panel">
          <h3 className="ri-rich-heading">
            <Link size={14} /> Links
          </h3>
          <div className="ri-links-row">
            {profile.linkedin_url && (
              <a href={profile.linkedin_url} target="_blank" rel="noopener noreferrer" className="ri-link-pill">
                <Linkedin size={13} /> LinkedIn
              </a>
            )}
            {profile.github_url && (
              <a href={profile.github_url} target="_blank" rel="noopener noreferrer" className="ri-link-pill">
                <Github size={13} /> GitHub
              </a>
            )}
            {profile.portfolio_url && (
              <a href={profile.portfolio_url} target="_blank" rel="noopener noreferrer" className="ri-link-pill">
                <Globe size={13} /> Portfolio
              </a>
            )}
            {profile.location && (
              <span className="ri-link-pill ri-link-pill-muted">
                <MapPin size={13} /> {profile.location}
              </span>
            )}
            {profile.phone && (
              <span className="ri-link-pill ri-link-pill-muted">
                <Phone size={13} /> {profile.phone}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Skills Breakdown */}
      {hasSkillsBreakdown && (
        <div className="ri-rich-panel">
          <h3 className="ri-rich-heading">
            <Code2 size={14} /> Technical Skills
          </h3>
          {(Object.entries(profile.skills_breakdown!) as [string, string[]][]).map(([cat, skills]) =>
            skills && skills.length > 0 ? (
              <div key={cat} className="ri-skill-category">
                <span className="ri-skill-cat-label">{cat}</span>
                <div className="ri-skill-tags">
                  {skills.map(s => <SkillTag key={s} label={s} />)}
                </div>
              </div>
            ) : null
          )}
        </div>
      )}

      {/* Projects */}
      {hasProjects && (
        <div className="ri-rich-panel">
          <h3 className="ri-rich-heading">
            <FolderGit2 size={14} /> Projects
          </h3>
          <div className="ri-projects-grid">
            {profile.projects!.map((p, i) => (
              <div key={i} className="ri-project-card">
                <div className="ri-project-card-header">
                  <span className="ri-project-card-title">{p.title}</span>
                  <div className="ri-project-card-links">
                    {p.github && <a href={p.github} target="_blank" rel="noopener noreferrer" aria-label="GitHub"><Github size={13} /></a>}
                    {p.live_url && <a href={p.live_url} target="_blank" rel="noopener noreferrer" aria-label="Live URL"><Globe size={13} /></a>}
                  </div>
                </div>
                {p.desc && <p className="ri-project-card-desc">{p.desc}</p>}
                {p.tech && p.tech.length > 0 && (
                  <div className="ri-skill-tags">
                    {p.tech.map(t => <SkillTag key={t} label={t} />)}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Experience */}
      {hasExperience && (
        <div className="ri-rich-panel">
          <h3 className="ri-rich-heading">
            <Briefcase size={14} /> Experience
          </h3>
          {profile.experience!.map((e, i) => (
            <div key={i} className="ri-exp-card">
              <div className="ri-exp-card-header">
                <div>
                  <span className="ri-exp-card-role">{e.role}</span>
                  {e.org && <span className="ri-exp-card-org"> @ {e.org}</span>}
                </div>
                <div className="ri-exp-card-meta">
                  {e.type && <span className="ri-exp-type-badge">{e.type}</span>}
                  {e.dates && <span className="ri-exp-dates">{e.dates}</span>}
                </div>
              </div>
              {e.responsibilities && e.responsibilities.length > 0 && (
                <ul className="ri-exp-list">
                  {e.responsibilities.slice(0, 3).map((r, j) => <li key={j}>{r}</li>)}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Certifications */}
      {hasCerts && (
        <div className="ri-rich-panel">
          <h3 className="ri-rich-heading">
            <Award size={14} /> Certifications
          </h3>
          <div className="ri-certs-list">
            {profile.certifications!.map((c, i) => (
              <div key={i} className="ri-cert-item">
                <CheckCircle2 size={13} />
                <span>{c}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
