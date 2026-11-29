import { NextRequest, NextResponse } from 'next/server';
import { getAuthUserId } from '@/lib/auth-helper';
import { parsePdf, isValidPdfBuffer } from '@/lib/pdf-parser';
import { extractResume } from '@/lib/ai/resume-extractor';
import { getAdminSupabase } from '@/lib/supabase';

// Max file size: 10MB (10 * 1024 * 1024 bytes)
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10,485,760 bytes

export async function POST(req: NextRequest) {
  // 1. Authenticate user
  const userId = await getAuthUserId(req);
  if (!userId) {
    return NextResponse.json(
      { error: 'Unauthorized. Please sign in to extract your resume.' },
      { status: 401 },
    );
  }

  // 2. Parse FormData
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { error: 'Invalid form data. Please upload a PDF file via multipart/form-data.' },
      { status: 400 },
    );
  }

  const file = (formData.get('file') || formData.get('resume')) as File | null;
  const saveToProfile = formData.get('save_to_profile') === 'true';

  if (!file || typeof file !== 'object' || !('arrayBuffer' in file)) {
    return NextResponse.json(
      { error: 'No resume file provided. Please attach a PDF file with the field name "file".' },
      { status: 400 },
    );
  }

  // 3. Validate File Size (10MB limit)
  if (file.size > MAX_FILE_SIZE) {
    return NextResponse.json(
      { error: `File size exceeds the 10MB limit (uploaded: ${(file.size / (1024 * 1024)).toFixed(2)} MB).` },
      { status: 413 },
    );
  }

  // 4. Validate MIME Type & PDF Header
  const fileName = file.name || 'resume.pdf';
  const mimeType = file.type || '';
  const isPdfMime = mimeType === 'application/pdf' || mimeType === 'application/x-pdf';
  const hasPdfExtension = fileName.toLowerCase().endsWith('.pdf');

  if (!isPdfMime && !hasPdfExtension) {
    return NextResponse.json(
      { error: 'Invalid file type. Only PDF documents are supported (MIME: application/pdf).' },
      { status: 400 },
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  if (buffer.length === 0) {
    return NextResponse.json(
      { error: 'Uploaded file is empty (0 bytes).' },
      { status: 400 },
    );
  }

  if (!isValidPdfBuffer(buffer)) {
    return NextResponse.json(
      { error: 'Corrupted or invalid PDF format. The file does not have a valid %PDF header.' },
      { status: 400 },
    );
  }

  // 5. Parse PDF structure and extract text
  let parsedPdf;
  try {
    parsedPdf = await parsePdf(buffer);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to parse PDF document';
    return NextResponse.json(
      { error: `PDF parsing error: ${message}` },
      { status: 422 },
    );
  }

  // 6. Run AI extraction with Fallback Chain
  try {
    const extractionResult = await extractResume({
      parsedPdf,
      pdfBuffer: buffer,
    });

    // 7. Optional client-requested profile upsert
    let profileUpdated = false;
    if (saveToProfile) {
      const db = getAdminSupabase();
      if (db) {
        const { personal_info, education, skills, projects, experience, additional } = extractionResult.extracted;
        const skillsArray = [
          ...skills.languages,
          ...skills.frameworks,
          ...skills.databases,
          ...skills.tools,
          ...skills.cloud,
          ...skills.ai_ml,
          ...skills.other,
        ];

        const { error: dbError } = await db.from('profiles').upsert(
          {
            id: userId,
            full_name: personal_info.name || '',
            headline: personal_info.headline || '',
            phone: personal_info.phone || '',
            location: personal_info.location || '',
            linkedin_url: personal_info.linkedin || '',
            github_url: personal_info.github || '',
            portfolio_url: personal_info.portfolio || '',
            education: education[0]?.degree ? `${education[0].degree} at ${education[0].institution || ''}`.trim() : '',
            education_details: education,
            skills: skillsArray.join(', '),
            skills_breakdown: skills,
            projects: projects,
            experience: experience,
            certifications: additional.certifications,
            achievements: additional.awards,
            interests: additional.interests.join(', '),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' },
        );
        if (!dbError) {
          profileUpdated = true;
        }
      }
    }

    // 8. Return extracted data for client-side review and conflict resolution
    return NextResponse.json({
      success: true,
      extracted: extractionResult.extracted,
      profile: extractionResult.extracted, // Backward-compatible alias
      metadata: {
        pageCount: extractionResult.pageCount,
        isScanned: extractionResult.isScanned,
        sectionsCount: extractionResult.sectionsCount,
        provider: extractionResult.provider,
        model: extractionResult.model,
      },
      scanned_fallback: extractionResult.isScanned,
      profile_updated: profileUpdated,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error during extraction';
    return NextResponse.json(
      { error: `Extraction engine error: ${message}` },
      { status: 500 },
    );
  }
}
