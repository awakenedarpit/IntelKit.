import { PDFParse } from 'pdf-parse';

export interface ExtractedPdfSection {
  title: string;
  content: string;
  pageNumber?: number;
}

export interface PdfParseResult {
  text: string;
  pageCount: number;
  pages: { pageNumber: number; text: string }[];
  isScanned: boolean;
  sections: ExtractedPdfSection[];
  characterCount: number;
  metadata?: {
    title?: string;
    author?: string;
    creator?: string;
  };
}

const COMMON_SECTION_HEADERS = [
  { key: 'education', regex: /(?:^|\n)\s*(?:[0-9IVX]+\.?\s*)?(?:education|academic background|academics|qualifications)\b/i },
  { key: 'skills', regex: /(?:^|\n)\s*(?:[0-9IVX]+\.?\s*)?(?:technical skills|skills & proficiencies|skills & tools|core competencies|technologies|skills)\b/i },
  { key: 'experience', regex: /(?:^|\n)\s*(?:[0-9IVX]+\.?\s*)?(?:work experience|professional experience|experience|employment history|internships)\b/i },
  { key: 'projects', regex: /(?:^|\n)\s*(?:[0-9IVX]+\.?\s*)?(?:projects|academic projects|technical projects|key projects|personal projects)\b/i },
  { key: 'certifications', regex: /(?:^|\n)\s*(?:[0-9IVX]+\.?\s*)?(?:certifications|certificates|licenses & certifications|courses & certifications)\b/i },
  { key: 'achievements', regex: /(?:^|\n)\s*(?:[0-9IVX]+\.?\s*)?(?:achievements|awards|honors & awards|accomplishments|hackathons|competitions)\b/i },
  { key: 'extracurriculars', regex: /(?:^|\n)\s*(?:[0-9IVX]+\.?\s*)?(?:extracurricular activities|extracurriculars|leadership|volunteering|activities)\b/i },
  { key: 'summary', regex: /(?:^|\n)\s*(?:[0-9IVX]+\.?\s*)?(?:summary|professional summary|profile|about me|objective|career objective)\b/i },
];

/**
 * Validates that binary data starts with the PDF magic header (%PDF-)
 */
export function isValidPdfBuffer(data: Buffer | ArrayBuffer | Uint8Array): boolean {
  if (data instanceof ArrayBuffer) {
    const view = new DataView(data);
    if (view.byteLength < 5) return false;
    return (
      view.getUint8(0) === 0x25 &&
      view.getUint8(1) === 0x50 &&
      view.getUint8(2) === 0x44 &&
      view.getUint8(3) === 0x46 &&
      view.getUint8(4) === 0x2D
    );
  }

  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (bytes.length < 5) return false;
  return (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2D
  );
}

/**
 * Detects common resume sections from plain text.
 */
export function detectSections(fullText: string): ExtractedPdfSection[] {
  if (!fullText || fullText.trim().length === 0) return [];

  const foundHeaders: { key: string; index: number; headerText: string }[] = [];

  for (const item of COMMON_SECTION_HEADERS) {
    const match = item.regex.exec(fullText);
    if (match && match.index !== undefined) {
      foundHeaders.push({
        key: item.key,
        index: match.index,
        headerText: match[0].trim(),
      });
    }
  }

  // Sort detected headers by occurrence in the document
  foundHeaders.sort((a, b) => a.index - b.index);

  if (foundHeaders.length === 0) {
    return [{ title: 'Full Document', content: fullText.trim() }];
  }

  const sections: ExtractedPdfSection[] = [];

  // Preamble (header / personal info before first major section)
  if (foundHeaders[0].index > 0) {
    const preamble = fullText.slice(0, foundHeaders[0].index).trim();
    if (preamble.length > 0) {
      sections.push({
        title: 'Header / Personal Info',
        content: preamble,
      });
    }
  }

  for (let i = 0; i < foundHeaders.length; i++) {
    const current = foundHeaders[i];
    const startIndex = current.index;
    const endIndex = i + 1 < foundHeaders.length ? foundHeaders[i + 1].index : fullText.length;
    const content = fullText.slice(startIndex, endIndex).trim();

    sections.push({
      title: current.headerText,
      content,
    });
  }

  return sections;
}

/**
 * Parses a PDF buffer or ArrayBuffer and returns structured text, page count,
 * section breakdown, and scanned-document flag.
 */
export async function parsePdf(
  input: Buffer | ArrayBuffer | Uint8Array,
): Promise<PdfParseResult> {
  const buffer = Buffer.isBuffer(input)
    ? input
    : input instanceof ArrayBuffer
      ? Buffer.from(input)
      : Buffer.from(input.buffer, input.byteOffset, input.byteLength);

  if (!buffer || buffer.length === 0) {
    throw new Error('PDF file is empty (0 bytes).');
  }

  if (!isValidPdfBuffer(buffer)) {
    throw new Error('Invalid file format: file does not have a valid PDF header.');
  }

  let parser: PDFParse | null = null;
  try {
    parser = new PDFParse({ data: buffer });
    const textResult = await parser.getText();
    const infoResult = await parser.getInfo().catch(() => null);

    const rawText = (textResult.text || '').trim();
    // Strip default pdf-parse page footers like "-- 1 of 2 --"
    const cleanedText = rawText.replace(/(?:^|\n)--\s*\d+\s*of\s*\d+\s*--\s*(?:\n|$)/gi, '\n').trim();
    const pageCount = textResult.total || (textResult.pages ? textResult.pages.length : 1);
    const pages = (textResult.pages || []).map((p, idx) => ({
      pageNumber: p.num || idx + 1,
      text: (p.text || '').replace(/(?:^|\n)--\s*\d+\s*of\s*\d+\s*--\s*(?:\n|$)/gi, '\n').trim(),
    }));

    // If total text is empty or very low (< 40 characters total or < 20 per page),
    // document is likely a scanned image / OCR candidate.
    const isScanned = cleanedText.length < 40 || (pageCount > 0 && cleanedText.length / pageCount < 20);

    const sections = detectSections(cleanedText);

    return {
      text: cleanedText,
      pageCount,
      pages,
      isScanned,
      sections,
      characterCount: cleanedText.length,
      metadata: infoResult?.info ? {
        title: typeof infoResult.info.Title === 'string' ? infoResult.info.Title : undefined,
        author: typeof infoResult.info.Author === 'string' ? infoResult.info.Author : undefined,
        creator: typeof infoResult.info.Creator === 'string' ? infoResult.info.Creator : undefined,
      } : undefined,
    };
  } catch (error) {
    // If standard parsing fails (e.g. encrypted or complex compression), throw informative error
    const msg = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to parse PDF: ${msg}`);
  } finally {
    if (parser) {
      await parser.destroy().catch(() => {});
    }
  }
}
