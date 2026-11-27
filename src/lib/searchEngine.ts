import {
  MEDIA_TYPE_LABELS,
  type PhotoAnalysis,
  type PhotoRecord,
  type SearchMatch,
} from '../types/gallery';
import { formatThaiDate } from './imageUtils';

const SYNONYM_GROUPS: string[][] = [
  ['qr', 'qr code', 'qrcode', 'คิวอาร์', 'คิวอาร์โค้ด', 'สแกนจ่าย', 'promptpay', 'พร้อมเพย์'],
  ['สลิป', 'สลิปโอนเงิน', 'โอนเงิน', 'slip', 'transfer', 'promptpay', 'พร้อมเพย์', 'ใบเสร็จโอน'],
  ['สมุดบัญชี', 'บัญชีธนาคาร', 'เลขบัญชี', 'passbook', 'bank', 'ธนาคาร', 'a/c', 'account'],
  ['เอกสาร', 'ใบแจ้งหนี้', 'ใบเสร็จ', 'บิล', 'invoice', 'receipt', 'document', 'บัตรประชาชน', 'pdf'],
  ['รหัสผ่าน', 'รหัส', 'password', 'passcode', 'wifi', 'wi-fi', 'otp', 'pin'],
  ['ใบหน้า', 'หน้าคน', 'บุคคล', 'คน', 'ผู้ชาย', 'ผู้หญิง', 'เพื่อน', 'ครอบครัว', 'face', 'person', 'people', 'portrait'],
  ['แคปหน้าจอ', 'แชท', 'screenshot', 'chat', 'line', 'ข้อความ'],
  ['เสื้อสีแดง', 'เสื้อแดง', 'สีแดง', 'red shirt', 'red'],
  ['กาแฟ', 'คาเฟ่', 'ลาเต้', 'coffee', 'cafe', 'latte', 'อเมซอน'],
  ['วิดีโอ', 'วีดีโอ', 'คลิป', 'video', 'mp4', 'mov'],
  ['ไฟล์', 'file', 'เอกสาร', 'pdf', 'txt'],
];

function stripPunctuationForDigits(value: string): string {
  return value.replace(/[\s\-_.,/()]+/g, '').toLowerCase();
}

function tokenizeQuery(query: string): string[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [];

  const rawTokens = normalized
    .split(/[\s,./\-_+|]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 1);

  const expanded = new Set<string>([normalized, ...rawTokens]);

  const stripped = normalized
    .replace(/^(รูปที่มี|รูปของ|รูปที่|ภาพที่มี|ภาพของ|หา|ค้นหา|รูป|ภาพ|สลิปของ|เลขบัญชี)/g, '')
    .trim();
  if (stripped && stripped.length >= 2) {
    expanded.add(stripped);
  }

  for (const group of SYNONYM_GROUPS) {
    const hit = group.some(
      (term) =>
        normalized.includes(term) ||
        rawTokens.some((tok) => tok.length >= 2 && (term.includes(tok) || tok.includes(term))),
    );
    if (hit) {
      for (const term of group) {
        expanded.add(term);
      }
    }
  }

  return Array.from(expanded).filter((t) => t.length >= 2);
}

function extractSnippet(text: string, term: string, maxLen = 115): string {
  if (!text) return '';
  const lower = text.toLowerCase();
  const idx = lower.indexOf(term.toLowerCase());
  if (idx === -1) {
    return text.length > maxLen ? `${text.slice(0, maxLen).trim()}…` : text;
  }
  const start = Math.max(0, idx - 32);
  const end = Math.min(text.length, idx + term.length + 62);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < text.length ? '…' : '';
  return `${prefix}${text.slice(start, end).replace(/\s+/g, ' ').trim()}${suffix}`;
}

export function runLocalSearch(photos: PhotoRecord[], query: string): SearchMatch[] {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const rawLower = trimmed.toLowerCase();
  const queryDigits = stripPunctuationForDigits(trimmed);
  const hasMeaningfulDigits = /\d{3,}/.test(queryDigits);

  const directTokens = rawLower
    .split(/[\s,./\-_+|]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  const expandedTerms = tokenizeQuery(trimmed);

  const matches: SearchMatch[] = [];

  for (const photo of photos) {
    const analysis = photo.analysis;
    const folderLower = photo.folderName.toLowerCase();
    const fileNameLower = photo.fileName.toLowerCase();
    const formattedDate = formatThaiDate(photo.fileCreatedAt).toLowerCase();
    const mediaLabel = MEDIA_TYPE_LABELS[photo.mediaType].toLowerCase();

    const ocrText = analysis?.ocrText || photo.extractedRawText || '';
    const ocrLower = ocrText.toLowerCase();
    const ocrDigits = stripPunctuationForDigits(ocrText);
    const titleLower = (analysis?.shortTitle || photo.fileName).toLowerCase();
    const sceneLower = (analysis?.sceneDescription || '').toLowerCase();
    const objectsLower = (analysis?.detectedObjects || []).map((o) => o.toLowerCase());
    const facesJoined = (analysis?.faceDescriptions || []).join(' ').toLowerCase();
    const accountNumbers = analysis?.accountNumbers || [];
    const accountNames = analysis?.accountNames || [];
    const bankNames = analysis?.bankNames || [];
    const entitiesJoined = (analysis?.keyEntities || [])
      .map((e) => `${e.label} ${e.value}`)
      .join(' ')
      .toLowerCase();

    let score = 0;
    const hitTerms = new Set<string>();
    let bestField: SearchMatch['matchField'] = 'scene';
    let bestReason = '';
    let bestSnippet = '';

    // 1. Account number & account name priority matching (even with/without dashes!)
    if (hasMeaningfulDigits) {
      const matchedAcctNum = accountNumbers.find((num) =>
        stripPunctuationForDigits(num).includes(queryDigits),
      );
      if (matchedAcctNum) {
        score += 100;
        hitTerms.add(matchedAcctNum);
        hitTerms.add(trimmed);
        bestField = 'account';
        bestReason = `พบเลขบัญชี/อ้างอิง ${matchedAcctNum}`;
        bestSnippet = extractSnippet(ocrText || matchedAcctNum, matchedAcctNum);
      } else if (ocrDigits.includes(queryDigits)) {
        score += 96;
        hitTerms.add(trimmed);
        bestField = 'account';
        bestReason = `พบตัวเลข/เลขบัญชีที่ตรงกันในภาพ`;
        bestSnippet = extractSnippet(ocrText, trimmed);
      }
    }

    const matchedAcctName = accountNames.find((name) =>
      name.toLowerCase().includes(rawLower),
    );
    if (matchedAcctName && score < 95) {
      score += 96;
      hitTerms.add(trimmed);
      hitTerms.add(matchedAcctName);
      bestField = 'account';
      bestReason = `พบชื่อบัญชี/ผู้รับ “${matchedAcctName}”`;
      bestSnippet = extractSnippet(ocrText || matchedAcctName, matchedAcctName);
    }

    const matchedBank = bankNames.find((bank) => bank.toLowerCase().includes(rawLower));
    if (matchedBank && score < 90) {
      score += 90;
      hitTerms.add(trimmed);
      hitTerms.add(matchedBank);
      bestField = 'account';
      bestReason = `พบข้อมูลธนาคาร “${matchedBank}”`;
      bestSnippet = extractSnippet(ocrText || analysis?.sceneDescription || '', matchedBank);
    }

    // 2. Folder, File Name, Date, and Media Type direct hits
    if (folderLower.includes(rawLower)) {
      score += 88;
      hitTerms.add(trimmed);
      if (!bestSnippet) {
        bestField = 'folder';
        bestReason = `อยู่ในโฟลเดอร์ ${photo.folderName}`;
        bestSnippet = analysis?.sceneDescription || photo.fileName;
      }
    }
    if (formattedDate.includes(rawLower)) {
      score += 82;
      hitTerms.add(trimmed);
      if (!bestSnippet) {
        bestField = 'date';
        bestReason = `สร้างเมื่อ ${formatThaiDate(photo.fileCreatedAt)}`;
        bestSnippet = analysis?.shortTitle || photo.fileName;
      }
    }
    if (fileNameLower.includes(rawLower)) {
      score += 80;
      hitTerms.add(trimmed);
      if (!bestSnippet) {
        bestField = 'combined';
        bestReason = `ตรงกับชื่อไฟล์ ${photo.fileName}`;
        bestSnippet = analysis?.sceneDescription || photo.fileName;
      }
    }
    if (mediaLabel.includes(rawLower) || photo.mediaType === rawLower) {
      score += 75;
      hitTerms.add(trimmed);
      if (!bestSnippet) {
        bestField = 'combined';
        bestReason = `ประเภท${MEDIA_TYPE_LABELS[photo.mediaType]} ในโฟลเดอร์ ${photo.folderName}`;
        bestSnippet = analysis?.sceneDescription || photo.fileName;
      }
    }

    // 3. Face & visual person description hit
    if ((analysis?.faceCount ?? 0) > 0 && (facesJoined.includes(rawLower) || rawLower.includes('ใบหน้า') || rawLower.includes('หน้าคน'))) {
      score += 90;
      hitTerms.add(trimmed);
      if (!bestSnippet) {
        bestField = 'face';
        bestReason = `วิเคราะห์พบ ${analysis!.faceCount} ใบหน้าในภาพ`;
        bestSnippet = analysis!.faceDescriptions.join(' · ') || analysis!.sceneDescription;
      }
    }

    // 4. Direct OCR, Title, Object, and Scene hits
    if (ocrLower.includes(rawLower) || entitiesJoined.includes(rawLower)) {
      score += 92;
      hitTerms.add(trimmed);
      if (!bestSnippet) {
        bestField = 'ocr';
        bestReason = `พบข้อความตรงกันในภาพ (OCR)`;
        bestSnippet = extractSnippet(ocrText, trimmed);
      }
    } else if (titleLower.includes(rawLower)) {
      score += 86;
      hitTerms.add(trimmed);
      if (!bestSnippet) {
        bestField = 'combined';
        bestReason = `ตรงกับหัวข้อภาพ`;
        bestSnippet = analysis?.shortTitle || photo.fileName;
      }
    } else if (objectsLower.some((obj) => obj.includes(rawLower))) {
      score += 84;
      hitTerms.add(trimmed);
      if (!bestSnippet) {
        bestField = 'object';
        const matchedObj = analysis?.detectedObjects.find((obj) =>
          obj.toLowerCase().includes(rawLower),
        );
        bestReason = `ตรวจพบ “${matchedObj ?? trimmed}” ในภาพ`;
        bestSnippet = analysis?.sceneDescription || '';
      }
    } else if (sceneLower.includes(rawLower)) {
      score += 80;
      hitTerms.add(trimmed);
      if (!bestSnippet) {
        bestField = 'scene';
        bestReason = `พบรายละเอียดตรงในคำอธิบายภาพ`;
        bestSnippet = extractSnippet(analysis?.sceneDescription || '', trimmed);
      }
    }

    // 5. Multi-token hits (e.g. "สลิป คาเฟ่ 145" or "สมุดบัญชี 1045009871")
    let tokenHits = 0;
    for (const token of directTokens) {
      const tokenDigits = stripPunctuationForDigits(token);
      let matchedThisToken = false;

      if (
        (/\d{3,}/.test(tokenDigits) && ocrDigits.includes(tokenDigits)) ||
        accountNumbers.some((n) => stripPunctuationForDigits(n).includes(tokenDigits)) ||
        accountNames.some((n) => n.toLowerCase().includes(token))
      ) {
        score += 42;
        hitTerms.add(token);
        matchedThisToken = true;
        if (!bestSnippet) {
          bestField = 'account';
          bestReason = `พบข้อมูลบัญชี/สลิปตรงกับ “${token}”`;
          bestSnippet = extractSnippet(ocrText, token);
        }
      }
      if (ocrLower.includes(token) || entitiesJoined.includes(token)) {
        score += 36;
        hitTerms.add(token);
        matchedThisToken = true;
        if (!bestSnippet) {
          bestField = 'ocr';
          bestReason = `พบคำว่า “${token}” ในข้อความ OCR`;
          bestSnippet = extractSnippet(ocrText, token);
        }
      }
      if (facesJoined.includes(token)) {
        score += 34;
        hitTerms.add(token);
        matchedThisToken = true;
        if (!bestSnippet) {
          bestField = 'face';
          bestReason = `ตรงกับลักษณะบุคคล/ใบหน้า “${token}”`;
          bestSnippet = analysis?.faceDescriptions.join(' · ') || analysis?.sceneDescription || '';
        }
      }
      if (folderLower.includes(token) || fileNameLower.includes(token)) {
        score += 30;
        hitTerms.add(token);
        matchedThisToken = true;
        if (!bestSnippet) {
          bestField = 'folder';
          bestReason = `อยู่ในโฟลเดอร์ ${photo.folderName}`;
          bestSnippet = analysis?.sceneDescription || photo.fileName;
        }
      }
      if (objectsLower.some((obj) => obj.includes(token))) {
        score += 30;
        hitTerms.add(token);
        matchedThisToken = true;
        if (!bestSnippet) {
          bestField = 'object';
          bestReason = `ตรงกับสิ่งที่เห็นในภาพ “${token}”`;
          bestSnippet = analysis?.sceneDescription || '';
        }
      }
      if (sceneLower.includes(token) || titleLower.includes(token)) {
        score += 26;
        hitTerms.add(token);
        matchedThisToken = true;
        if (!bestSnippet) {
          bestField = 'scene';
          bestReason = `พบคำว่า “${token}” ในคำอธิบายภาพ`;
          bestSnippet = extractSnippet(analysis?.sceneDescription || titleLower, token);
        }
      }
      if (matchedThisToken) tokenHits++;
    }

    if (directTokens.length > 1 && tokenHits === directTokens.length) {
      score += 32;
    }

    // 6. Synonym expansion
    for (const term of expandedTerms) {
      if (hitTerms.has(term)) continue;
      if (ocrLower.includes(term)) {
        score += 20;
        hitTerms.add(term);
        if (!bestSnippet) {
          bestField = 'ocr';
          bestReason = `พบข้อความที่เกี่ยวข้อง “${term}”`;
          bestSnippet = extractSnippet(ocrText, term);
        }
      } else if (objectsLower.some((obj) => obj.includes(term))) {
        score += 18;
        hitTerms.add(term);
        if (!bestSnippet) {
          bestField = 'object';
          const matchedObj = analysis?.detectedObjects.find((obj) =>
            obj.toLowerCase().includes(term),
          );
          bestReason = `ตรงกับประเภท/วัตถุ “${matchedObj ?? term}”`;
          bestSnippet = analysis?.sceneDescription || '';
        }
      } else if (sceneLower.includes(term) || facesJoined.includes(term)) {
        score += 15;
        hitTerms.add(term);
        if (!bestSnippet) {
          bestField = 'scene';
          bestReason = `ตรงกับบริบทในคำอธิบายภาพ`;
          bestSnippet = extractSnippet(analysis?.sceneDescription || '', term);
        }
      } else if (mediaLabel.includes(term)) {
        score += 18;
        hitTerms.add(term);
        if (!bestSnippet) {
          bestField = 'combined';
          bestReason = `ประเภท${MEDIA_TYPE_LABELS[photo.mediaType]}`;
          bestSnippet = analysis?.sceneDescription || photo.fileName;
        }
      }
    }

    if (score >= 15) {
      matches.push({
        photoId: photo.id,
        score: Math.min(100, score),
        matchField: bestField,
        matchReason: bestReason || 'ตรงกับข้อมูลที่ AI วิเคราะห์ไว้',
        matchedSnippet:
          bestSnippet ||
          ocrText.slice(0, 100) ||
          analysis?.sceneDescription.slice(0, 110) ||
          photo.fileName,
        highlightTerms: Array.from(hitTerms),
        source: 'local',
      });
    }
  }

  return matches.sort((a, b) => b.score - a.score);
}

export async function analyzeMediaViaApi(params: {
  imageBase64?: string;
  mimeType: string;
  fileName: string;
  mediaType: string;
  rawText?: string;
  folderName: string;
}): Promise<PhotoAnalysis> {
  const response = await fetch('/api/analyze-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  const payload = (await response.json().catch(() => ({}))) as Partial<PhotoAnalysis> & {
    error?: string;
  };

  if (!response.ok) {
    throw new Error(payload.error || `เกิดข้อผิดพลาดจากเซิร์ฟเวอร์ (${response.status})`);
  }

  return {
    shortTitle: payload.shortTitle || params.fileName,
    category: payload.category || 'other',
    ocrText: payload.ocrText || '',
    keyEntities: payload.keyEntities || [],
    detectedObjects: payload.detectedObjects || [],
    sceneDescription: payload.sceneDescription || '',
    faceCount: payload.faceCount ?? 0,
    faceDescriptions: payload.faceDescriptions || [],
    accountNumbers: payload.accountNumbers || [],
    accountNames: payload.accountNames || [],
    bankNames: payload.bankNames || [],
    analyzedAt: payload.analyzedAt || Date.now(),
  };
}

export async function semanticSearchViaApi(
  query: string,
  photos: PhotoRecord[],
): Promise<SearchMatch[]> {
  const indexedPhotos = photos.filter((p) => p.analysis);
  if (indexedPhotos.length === 0) return [];

  const response = await fetch('/api/semantic-search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query,
      items: indexedPhotos.map((p) => ({
        id: p.id,
        shortTitle: p.analysis!.shortTitle,
        category: p.analysis!.category,
        mediaType: MEDIA_TYPE_LABELS[p.mediaType],
        folderName: p.folderName,
        fileCreatedDate: formatThaiDate(p.fileCreatedAt),
        ocrText: p.analysis!.ocrText,
        detectedObjects: p.analysis!.detectedObjects,
        sceneDescription: p.analysis!.sceneDescription,
        faceCount: p.analysis!.faceCount ?? 0,
        faceDescriptions: p.analysis!.faceDescriptions ?? [],
        accountNumbers: p.analysis!.accountNumbers ?? [],
        accountNames: p.analysis!.accountNames ?? [],
        bankNames: p.analysis!.bankNames ?? [],
      })),
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    matches?: Array<{
      id: string;
      relevanceScore: number;
      matchField: SearchMatch['matchField'];
      matchReason: string;
      matchedSnippet: string;
    }>;
    error?: string;
  };

  if (!response.ok) {
    throw new Error(payload.error || `ไม่สามารถค้นหาด้วย AI ได้ (${response.status})`);
  }

  const queryTerms = query
    .trim()
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  return (payload.matches ?? []).map((m) => ({
    photoId: m.id,
    score: m.relevanceScore,
    matchField: m.matchField || 'combined',
    matchReason: m.matchReason,
    matchedSnippet: m.matchedSnippet,
    highlightTerms: queryTerms.length > 0 ? queryTerms : [query.trim()],
    source: 'ai',
  }));
}
