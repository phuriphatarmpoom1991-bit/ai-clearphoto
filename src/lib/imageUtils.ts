import type { DuplicateGroup, MediaType, PhotoRecord } from '../types/gallery';

export interface PreparedMedia {
  mediaType: MediaType;
  folderName: string;
  fileCreatedAt: number;
  imageDataUrl: string;
  thumbnailDataUrl: string;
  videoDataUrl?: string;
  aiUploadBase64?: string;
  extractedRawText?: string;
  mimeType: string;
  width: number;
  height: number;
  durationSec?: number;
  dHash?: string;
  sizeBytes: number;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    img.src = src;
  });
}

function renderResizedDataUrl(
  source: HTMLImageElement | HTMLVideoElement,
  naturalW: number,
  naturalH: number,
  maxDimension: number,
  quality: number,
): { dataUrl: string; width: number; height: number } {
  const safeW = naturalW || 800;
  const safeH = naturalH || 800;
  const ratio = Math.min(1, maxDimension / Math.max(safeW, safeH));
  const width = Math.max(1, Math.round(safeW * ratio));
  const height = Math.max(1, Math.round(safeH * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('เบราว์เซอร์ไม่รองรับ Canvas 2D');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);

  return {
    dataUrl: canvas.toDataURL('image/jpeg', quality),
    width,
    height,
  };
}

/**
 * Computes a 64-bit perceptual difference hash (dHash) from an image or video frame.
 * Two visually identical or near-duplicate photos (even resized/recompressed) share a very low Hamming distance.
 */
export function computePerceptualDHash(
  source: HTMLImageElement | HTMLVideoElement,
): string {
  const canvas = document.createElement('canvas');
  canvas.width = 9;
  canvas.height = 8;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.drawImage(source, 0, 0, 9, 8);
  const { data } = ctx.getImageData(0, 0, 9, 8);

  const gray: number[] = [];
  for (let i = 0; i < data.length; i += 4) {
    gray.push(data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114);
  }

  let bits = '';
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const left = gray[y * 9 + x];
      const right = gray[y * 9 + x + 1];
      bits += left > right ? '1' : '0';
    }
  }

  let hex = '';
  for (let i = 0; i < 64; i += 4) {
    hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  }
  return hex;
}

export function hammingDistanceHex(hashA: string, hashB: string): number {
  if (!hashA || !hashB || hashA.length !== hashB.length) return 64;
  let dist = 0;
  for (let i = 0; i < hashA.length; i++) {
    let xor = parseInt(hashA[i], 16) ^ parseInt(hashB[i], 16);
    while (xor > 0) {
      dist += xor & 1;
      xor >>= 1;
    }
  }
  return dist;
}

export function findDuplicateGroups(photos: PhotoRecord[]): DuplicateGroup[] {
  const visited = new Set<string>();
  const groups: DuplicateGroup[] = [];

  for (let i = 0; i < photos.length; i++) {
    const base = photos[i];
    if (visited.has(base.id)) continue;

    const cluster: PhotoRecord[] = [base];
    let exactMatch = true;

    for (let j = i + 1; j < photos.length; j++) {
      const candidate = photos[j];
      if (visited.has(candidate.id)) continue;
      if (base.mediaType !== candidate.mediaType) continue;

      let isDup = false;
      let isExact = false;

      if (base.dHash && candidate.dHash) {
        const dist = hammingDistanceHex(base.dHash, candidate.dHash);
        if (dist === 0) {
          isDup = true;
          isExact = true;
        } else if (dist <= 6) {
          isDup = true;
          isExact = false;
        }
      } else if (
        base.sizeBytes > 0 &&
        base.sizeBytes === candidate.sizeBytes &&
        base.fileName.toLowerCase() === candidate.fileName.toLowerCase()
      ) {
        isDup = true;
        isExact = true;
      }

      if (isDup) {
        cluster.push(candidate);
        visited.add(candidate.id);
        if (!isExact) exactMatch = false;
      }
    }

    if (cluster.length > 1) {
      visited.add(base.id);
      // Sort oldest/largest first so index 0 is the original to keep
      cluster.sort((a, b) => a.fileCreatedAt - b.fileCreatedAt || b.sizeBytes - a.sizeBytes);
      groups.push({
        id: `dup-${base.id}`,
        similarityLabel: exactMatch ? 'ภาพซ้ำเหมือนกัน 100%' : 'ภาพคล้ายกันมาก (ถ่ายซ้ำ)',
        items: cluster,
      });
    }
  }

  return groups;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ได้'));
    reader.readAsDataURL(file);
  });
}

function extractFolderName(file: File, mediaType: MediaType): string {
  const relPath = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
  if (relPath && relPath.includes('/')) {
    const segments = relPath.split('/').filter(Boolean);
    segments.pop(); // remove file name
    if (segments.length > 0) {
      return segments.join(' / ');
    }
  }

  const lower = file.name.toLowerCase();
  if (lower.includes('screenshot') || lower.includes('screen_shot') || lower.includes('img_')) {
    if (lower.includes('screen')) return 'Screenshots';
  }
  if (lower.includes('line_') || lower.includes('slip') || lower.includes('kplus') || lower.includes('scb')) {
    return 'LINE / สลิปโอนเงิน';
  }
  if (mediaType === 'video') return 'DCIM / วิดีโอ';
  if (mediaType === 'file') return 'Documents / ไฟล์';
  return 'DCIM / Camera';
}

function detectMediaType(file: File): MediaType {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('video/')) return 'video';
  return 'file';
}

function extractVideoFrame(file: File): Promise<{
  imageDataUrl: string;
  thumbnailDataUrl: string;
  aiUploadBase64: string;
  width: number;
  height: number;
  durationSec: number;
  dHash: string;
}> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    const cleanup = () => {
      URL.revokeObjectURL(url);
    };

    video.onloadeddata = () => {
      const seekTime = Math.min(1, Number.isFinite(video.duration) ? video.duration * 0.2 : 0);
      if (seekTime > 0.05) {
        video.currentTime = seekTime;
      } else {
        capture();
      }
    };

    const capture = () => {
      try {
        const w = video.videoWidth || 720;
        const h = video.videoHeight || 1280;
        const display = renderResizedDataUrl(video, w, h, 1280, 0.85);
        const thumb = renderResizedDataUrl(video, w, h, 480, 0.78);
        const dHash = computePerceptualDHash(video);
        const durationSec = Number.isFinite(video.duration) ? Math.round(video.duration) : 0;
        cleanup();
        resolve({
          imageDataUrl: display.dataUrl,
          thumbnailDataUrl: thumb.dataUrl,
          aiUploadBase64: display.dataUrl,
          width: w,
          height: h,
          durationSec,
          dHash,
        });
      } catch (err) {
        cleanup();
        reject(err);
      }
    };

    video.onseeked = capture;
    video.onerror = () => {
      cleanup();
      reject(new Error('ไม่สามารถอ่านเฟรมตัวอย่างของวิดีโอได้'));
    };

    video.src = url;
  });
}

function createDocumentThumbnailSvg(fileName: string, ext: string): string {
  const safeExt = (ext || 'FILE').toUpperCase().slice(0, 6);
  const safeName = fileName.slice(0, 22).replace(/[<>&"']/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
    <rect width="400" height="400" fill="#F1F5F9"/>
    <rect x="92" y="64" width="216" height="272" rx="22" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="4"/>
    <rect x="128" y="108" width="94" height="36" rx="10" fill="#2563EB"/>
    <text x="175" y="132" text-anchor="middle" font-family="sans-serif" font-size="18" font-weight="700" fill="#FFFFFF">${safeExt}</text>
    <rect x="128" y="172" width="144" height="12" rx="6" fill="#CBD5E1"/>
    <rect x="128" y="198" width="118" height="12" rx="6" fill="#E2E8F0"/>
    <rect x="128" y="224" width="132" height="12" rx="6" fill="#E2E8F0"/>
    <text x="200" y="294" text-anchor="middle" font-family="sans-serif" font-size="16" font-weight="600" fill="#334155">${safeName}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export async function prepareUploadedMedia(file: File): Promise<PreparedMedia> {
  const mediaType = detectMediaType(file);
  const folderName = extractFolderName(file, mediaType);
  const fileCreatedAt = file.lastModified || Date.now();

  if (mediaType === 'image') {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await loadImageElement(objectUrl);
      const display = renderResizedDataUrl(img, img.naturalWidth, img.naturalHeight, 1920, 0.88);
      const thumb = renderResizedDataUrl(img, img.naturalWidth, img.naturalHeight, 480, 0.78);
      const aiPayload = renderResizedDataUrl(img, img.naturalWidth, img.naturalHeight, 1536, 0.86);
      const dHash = computePerceptualDHash(img);

      return {
        mediaType: 'image',
        folderName,
        fileCreatedAt,
        imageDataUrl: display.dataUrl,
        thumbnailDataUrl: thumb.dataUrl,
        aiUploadBase64: aiPayload.dataUrl,
        mimeType: 'image/jpeg',
        width: img.naturalWidth || display.width,
        height: img.naturalHeight || display.height,
        dHash,
        sizeBytes: file.size,
      };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  if (mediaType === 'video') {
    const frame = await extractVideoFrame(file);
    // Persist playable video in IndexedDB if <= 18MB so browser quota stays healthy
    const videoDataUrl = file.size <= 18 * 1024 * 1024 ? await readFileAsDataUrl(file) : undefined;
    return {
      mediaType: 'video',
      folderName,
      fileCreatedAt,
      imageDataUrl: frame.imageDataUrl,
      thumbnailDataUrl: frame.thumbnailDataUrl,
      videoDataUrl,
      aiUploadBase64: frame.aiUploadBase64,
      mimeType: 'image/jpeg',
      width: frame.width,
      height: frame.height,
      durationSec: frame.durationSec,
      dHash: frame.dHash,
      sizeBytes: file.size,
    };
  }

  // Document / generic file (PDF, TXT, CSV, JSON, DOC, etc.)
  const ext = file.name.split('.').pop() || 'FILE';
  const placeholderThumb = createDocumentThumbnailSvg(file.name, ext);
  const isPdf = file.type === 'application/pdf' || ext.toLowerCase() === 'pdf';
  const isTextLike =
    file.type.startsWith('text/') ||
    ['txt', 'csv', 'json', 'md', 'log', 'xml'].includes(ext.toLowerCase());

  let aiUploadBase64: string | undefined;
  let extractedRawText: string | undefined;

  if (isPdf && file.size <= 12 * 1024 * 1024) {
    aiUploadBase64 = await readFileAsDataUrl(file);
  } else if (isTextLike && file.size <= 2 * 1024 * 1024) {
    extractedRawText = await file.text();
  } else {
    extractedRawText = `ชื่อไฟล์: ${file.name}\nโฟลเดอร์: ${folderName}\nชนิดไฟล์: ${file.type || ext}\nขนาด: ${formatFileSize(file.size)}`;
  }

  return {
    mediaType: 'file',
    folderName,
    fileCreatedAt,
    imageDataUrl: placeholderThumb,
    thumbnailDataUrl: placeholderThumb,
    aiUploadBase64,
    extractedRawText,
    mimeType: isPdf ? 'application/pdf' : file.type || 'application/octet-stream',
    width: 400,
    height: 400,
    sizeBytes: file.size,
  };
}

export async function prepareFromUrl(url: string): Promise<{
  imageDataUrl: string;
  thumbnailDataUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
  dHash: string;
}> {
  const img = await loadImageElement(url);
  const display = renderResizedDataUrl(img, img.naturalWidth, img.naturalHeight, 1600, 0.88);
  const thumb = renderResizedDataUrl(img, img.naturalWidth, img.naturalHeight, 480, 0.8);
  const dHash = computePerceptualDHash(img);
  const approxBytes = Math.round((display.dataUrl.length * 3) / 4);

  return {
    imageDataUrl: display.dataUrl,
    thumbnailDataUrl: thumb.dataUrl,
    width: img.naturalWidth || display.width,
    height: img.naturalHeight || display.height,
    sizeBytes: approxBytes,
    dHash,
  };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatThaiDate(timestamp: number): string {
  return new Intl.DateTimeFormat('th-TH', {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp));
}

export function formatThaiDateOnly(timestamp: number): string {
  return new Intl.DateTimeFormat('th-TH', {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
  }).format(new Date(timestamp));
}

export function toDateKey(timestamp: number): string {
  const d = new Date(timestamp);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function normalizePhotoRecord(raw: Partial<PhotoRecord> & { id: string }): PhotoRecord {
  const createdAt = raw.createdAt || Date.now();
  const fileCreatedAt = raw.fileCreatedAt || createdAt;
  const analysis = raw.analysis
    ? {
        ...raw.analysis,
        faceCount: raw.analysis.faceCount ?? (raw.analysis.category === 'person' ? 1 : 0),
        faceDescriptions: raw.analysis.faceDescriptions ?? [],
        accountNumbers: raw.analysis.accountNumbers ?? [],
        accountNames: raw.analysis.accountNames ?? [],
        bankNames: raw.analysis.bankNames ?? [],
      }
    : undefined;

  return {
    id: raw.id,
    fileName: raw.fileName || 'unknown.jpg',
    mimeType: raw.mimeType || 'image/jpeg',
    mediaType: raw.mediaType || 'image',
    folderName: raw.folderName || 'DCIM / Camera',
    fileCreatedAt,
    sizeBytes: raw.sizeBytes || 0,
    width: raw.width || 0,
    height: raw.height || 0,
    durationSec: raw.durationSec,
    dHash: raw.dHash,
    createdAt,
    imageDataUrl: raw.imageDataUrl || '',
    thumbnailDataUrl: raw.thumbnailDataUrl || raw.imageDataUrl || '',
    videoDataUrl: raw.videoDataUrl,
    extractedRawText: raw.extractedRawText,
    status: raw.status || 'indexed',
    errorMessage: raw.errorMessage,
    isSample: raw.isSample,
    analysis,
  };
}
