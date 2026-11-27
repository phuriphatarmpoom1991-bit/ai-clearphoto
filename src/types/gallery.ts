export type PhotoCategory =
  | 'qr_code'
  | 'slip_bank'
  | 'document'
  | 'person'
  | 'screenshot'
  | 'other';

export type MediaType = 'image' | 'video' | 'file';

export type FilterKey =
  | 'all'
  | 'slip_bank'
  | 'qr_code'
  | 'faces'
  | 'document'
  | 'video'
  | 'file'
  | 'screenshot';

export interface PhotoKeyEntity {
  label: string;
  value: string;
}

export interface PhotoAnalysis {
  shortTitle: string;
  category: PhotoCategory;
  ocrText: string;
  keyEntities: PhotoKeyEntity[];
  detectedObjects: string[];
  sceneDescription: string;
  faceCount: number;
  faceDescriptions: string[];
  accountNumbers: string[];
  accountNames: string[];
  bankNames: string[];
  analyzedAt: number;
}

export type PhotoIndexStatus = 'pending' | 'analyzing' | 'indexed' | 'error';

export interface PhotoRecord {
  id: string;
  fileName: string;
  mimeType: string;
  mediaType: MediaType;
  folderName: string;
  fileCreatedAt: number;
  sizeBytes: number;
  width: number;
  height: number;
  durationSec?: number;
  dHash?: string;
  createdAt: number;
  imageDataUrl: string;
  thumbnailDataUrl: string;
  videoDataUrl?: string;
  extractedRawText?: string;
  status: PhotoIndexStatus;
  errorMessage?: string;
  isSample?: boolean;
  analysis?: PhotoAnalysis;
}

export interface SearchMatch {
  photoId: string;
  score: number;
  matchField: 'ocr' | 'account' | 'face' | 'folder' | 'date' | 'object' | 'scene' | 'combined';
  matchReason: string;
  matchedSnippet: string;
  highlightTerms: string[];
  source: 'local' | 'ai';
}

export interface DuplicateGroup {
  id: string;
  similarityLabel: string;
  items: PhotoRecord[];
}

export interface FilterDefinition {
  key: FilterKey;
  label: string;
}

export const CATEGORY_LABELS: Record<PhotoCategory, string> = {
  qr_code: 'QR Code',
  slip_bank: 'สลิป/สมุดบัญชี',
  document: 'เอกสาร',
  person: 'บุคคล/ใบหน้า',
  screenshot: 'แคปหน้าจอ',
  other: 'อื่นๆ',
};

export const MEDIA_TYPE_LABELS: Record<MediaType, string> = {
  image: 'รูปภาพ',
  video: 'วิดีโอ',
  file: 'ไฟล์',
};

export const FILTER_TABS: FilterDefinition[] = [
  { key: 'all', label: 'ทั้งหมด' },
  { key: 'slip_bank', label: 'สลิป/สมุดบัญชี' },
  { key: 'qr_code', label: 'QR Code' },
  { key: 'faces', label: 'ใบหน้า/บุคคล' },
  { key: 'document', label: 'เอกสาร' },
  { key: 'video', label: 'วิดีโอ' },
  { key: 'file', label: 'ไฟล์' },
  { key: 'screenshot', label: 'แคปหน้าจอ' },
];
