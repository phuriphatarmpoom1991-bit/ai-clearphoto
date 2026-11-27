import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileSearch,
  FileText,
  Folder,
  Loader2,
  RefreshCw,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  MEDIA_TYPE_LABELS,
  type PhotoRecord,
  type SearchMatch,
} from '../types/gallery';
import { formatDuration, formatFileSize, formatThaiDate } from '../lib/imageUtils';
import { HighlightedText } from './HighlightedText';

interface PhotoLightboxProps {
  photos: PhotoRecord[];
  currentIndex: number;
  searchMatch?: SearchMatch;
  onClose: () => void;
  onNavigate: (newIndex: number) => void;
  onDelete: (photo: PhotoRecord) => void;
  onReanalyze: (photo: PhotoRecord) => void;
  onSearchTag: (tag: string) => void;
  onCopyText: (text: string, label?: string) => void;
}

export const PhotoLightbox: React.FC<PhotoLightboxProps> = ({
  photos,
  currentIndex,
  searchMatch,
  onClose,
  onNavigate,
  onDelete,
  onReanalyze,
  onSearchTag,
  onCopyText,
}) => {
  const photo = photos[currentIndex];
  const [showInspector, setShowInspector] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    setConfirmDelete(false);
  }, [photo?.id]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showInspector) setShowInspector(false);
        else onClose();
      } else if (e.key === 'ArrowLeft' && currentIndex > 0) {
        onNavigate(currentIndex - 1);
      } else if (e.key === 'ArrowRight' && currentIndex < photos.length - 1) {
        onNavigate(currentIndex + 1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentIndex, photos.length, showInspector, onClose, onNavigate]);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  if (!photo) return null;

  const analysis = photo.analysis;
  const fullOcrText = analysis?.ocrText?.trim() || photo.extractedRawText?.trim() || '';
  const hasOcr = Boolean(fullOcrText);
  const isAnalyzing = photo.status === 'analyzing' || photo.status === 'pending';
  const highlightTerms = searchMatch?.highlightTerms ?? [];

  const handleCopyWithFeedback = (key: string, value: string, toastMessage: string) => {
    onCopyText(value, toastMessage);
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1800);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (showInspector) return;
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (showInspector || touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;
    if (delta > 60 && currentIndex > 0) {
      onNavigate(currentIndex - 1);
    } else if (delta < -60 && currentIndex < photos.length - 1) {
      onNavigate(currentIndex + 1);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={analysis?.shortTitle || photo.fileName}
      className="fixed inset-0 z-50 flex flex-col bg-neutral-950 text-white lg:flex-row"
    >
      {/* Main Media Viewport */}
      <div
        className="relative flex flex-1 flex-col overflow-hidden"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {/* Top Overlay Bar */}
        <div className="z-20 flex items-center justify-between gap-3 bg-gradient-to-b from-black/85 via-black/45 to-transparent px-4 pt-3 pb-6">
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าจอดูเต็มจอ"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur-xs transition-colors hover:bg-white/20 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>

          <div className="min-w-0 flex-1 text-center">
            <p className="truncate text-sm font-semibold text-white">
              {analysis?.shortTitle || photo.fileName}
            </p>
            <p className="mt-0.5 flex flex-wrap items-center justify-center gap-x-1.5 text-xs text-white/75 tabular-nums">
              <span>
                {currentIndex + 1}/{photos.length}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatThaiDate(photo.fileCreatedAt)}</span>
              <span aria-hidden="true">·</span>
              <span className="max-w-[160px] truncate">{photo.folderName}</span>
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {confirmDelete ? (
              <button
                type="button"
                onClick={() => onDelete(photo)}
                className="inline-flex h-11 items-center gap-1.5 rounded-full bg-red-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-red-700 whitespace-nowrap cursor-pointer"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>ยืนยันลบ</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label="ลบรายการนี้"
                className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white/90 backdrop-blur-xs transition-colors hover:bg-red-600/80 hover:text-white cursor-pointer"
              >
                <Trash2 className="h-5 w-5" />
              </button>
            )}
          </div>
        </div>

        {/* Center Media Canvas */}
        <div className="relative flex flex-1 items-center justify-center px-3 py-2">
          {currentIndex > 0 && (
            <button
              type="button"
              onClick={() => onNavigate(currentIndex - 1)}
              aria-label="รายการก่อนหน้า"
              className="absolute left-3 z-20 hidden h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white transition-colors hover:bg-black/80 sm:flex cursor-pointer"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
          )}

          {photo.mediaType === 'video' && photo.videoDataUrl ? (
            <video
              src={photo.videoDataUrl}
              poster={photo.imageDataUrl}
              controls
              playsInline
              className="max-h-full max-w-full rounded-lg bg-black"
            />
          ) : photo.mediaType === 'file' ? (
            <div className="flex max-w-md flex-col items-center rounded-3xl border border-white/15 bg-white/5 p-8 text-center">
              <FileText className="h-14 w-14 text-blue-400" aria-hidden="true" />
              <p className="mt-4 text-base font-semibold text-white break-all">{photo.fileName}</p>
              <p className="mt-1 text-xs text-white/70">
                โฟลเดอร์: {photo.folderName} · {formatFileSize(photo.sizeBytes)}
              </p>
              <p className="mt-3 text-xs text-white/60">
                แตะปุ่ม “ดูข้อมูลที่ AI อ่านได้” ด้านล่างเพื่ออ่านและคัดลอกเนื้อหาเอกสาร
              </p>
            </div>
          ) : (
            <img
              src={photo.imageDataUrl}
              alt={analysis?.shortTitle || photo.fileName}
              referrerPolicy="no-referrer"
              className="max-h-full max-w-full rounded-lg object-contain select-none"
            />
          )}

          {currentIndex < photos.length - 1 && (
            <button
              type="button"
              onClick={() => onNavigate(currentIndex + 1)}
              aria-label="รายการถัดไป"
              className="absolute right-3 z-20 hidden h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white transition-colors hover:bg-black/80 sm:flex cursor-pointer"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          )}
        </div>

        {/* Bottom Thumb-Zone Action Bar */}
        <div className="z-20 bg-gradient-to-t from-black/90 via-black/60 to-transparent px-4 pt-6 pb-5 pb-safe">
          {searchMatch && (
            <div className="mx-auto mb-3 max-w-xl rounded-xl bg-white/10 px-3.5 py-2 text-xs text-white/90 backdrop-blur-xs">
              <span className="font-semibold text-amber-300">เหตุผลที่ตรงคำค้นหา: </span>
              <span>{searchMatch.matchReason}</span>
            </div>
          )}

          <div className="mx-auto flex max-w-xl items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowInspector((prev) => !prev)}
              className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-950/40 transition-colors hover:bg-blue-500 active:scale-[0.98] whitespace-nowrap cursor-pointer"
            >
              <FileSearch className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{showInspector ? 'ซ่อนข้อมูลที่ AI อ่านได้' : 'ดูข้อมูลที่ AI อ่านได้'}</span>
            </button>

            {hasOcr && (
              <button
                type="button"
                onClick={() =>
                  handleCopyWithFeedback(
                    'quick-ocr',
                    fullOcrText,
                    'คัดลอกข้อความทั้งหมดแล้ว',
                  )
                }
                className="flex min-h-[48px] shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-white/15 px-4 py-3 text-sm font-medium text-white backdrop-blur-xs transition-colors hover:bg-white/25 active:scale-[0.98] whitespace-nowrap cursor-pointer"
              >
                {copiedKey === 'quick-ocr' ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                    <span>คัดลอกแล้ว</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    <span>คัดลอกข้อความ</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Responsive AI Metadata Inspector */}
      {showInspector && (
        <>
          <div
            className="fixed inset-0 z-30 bg-black/50 backdrop-blur-[2px] lg:hidden"
            onClick={() => setShowInspector(false)}
          />
          <aside className="fixed inset-x-0 bottom-0 z-40 flex max-h-[84vh] flex-col rounded-t-3xl bg-white text-slate-900 shadow-2xl dark:bg-[#141923] dark:text-slate-100 lg:static lg:z-auto lg:h-full lg:max-h-none lg:w-[430px] lg:shrink-0 lg:rounded-none lg:border-l lg:border-slate-800">
            <div className="flex justify-center pt-3 pb-1 lg:hidden">
              <div className="h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>

            {/* Inspector Header */}
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <div className="min-w-0">
                <h2 className="truncate text-base font-semibold text-slate-900 dark:text-white">
                  ข้อมูลที่ AI อ่านได้และที่อยู่ไฟล์
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {MEDIA_TYPE_LABELS[photo.mediaType]}
                  {photo.mediaType === 'video' && photo.durationSec
                    ? ` · ${formatDuration(photo.durationSec)}`
                    : photo.width > 0
                      ? ` · ${photo.width} × ${photo.height} px`
                      : ''}
                  {' · '}
                  {formatFileSize(photo.sizeBytes)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowInspector(false)}
                aria-label="ปิดแผงข้อมูล AI"
                className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Scrollable Details */}
            <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 pb-safe">
              {/* Origin & File Location Details (Date Created + Folder) */}
              <section className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  รายละเอียดที่มาของไฟล์
                </h3>
                <div className="mt-2.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                      <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                      วันที่สร้าง
                    </span>
                    <span className="font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                      {formatThaiDate(photo.fileCreatedAt)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                      <Folder className="h-3.5 w-3.5" aria-hidden="true" />
                      โฟลเดอร์
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onSearchTag(photo.folderName);
                        onClose();
                      }}
                      className="max-w-[230px] truncate font-medium text-blue-600 hover:underline dark:text-blue-400 cursor-pointer"
                    >
                      {photo.folderName}
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">ชื่อไฟล์</span>
                    <span className="max-w-[230px] truncate font-mono-num text-slate-700 dark:text-slate-300">
                      {photo.fileName}
                    </span>
                  </div>
                </div>
              </section>

              {isAnalyzing ? (
                <div className="flex flex-col items-center justify-center py-10 text-center">
                  <Loader2 className="h-7 w-7 animate-spin text-blue-600 dark:text-blue-400" />
                  <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
                    Gemini 2.5 Flash กำลังวิเคราะห์...
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    กำลังอ่านข้อความ OCR เลขบัญชี ใบหน้า และสิ่งที่เห็นในภาพ
                  </p>
                </div>
              ) : photo.status === 'error' ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/60 dark:bg-amber-950/30">
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                    <div>
                      <p className="text-sm font-semibold text-amber-950 dark:text-amber-200">
                        วิเคราะห์รายการนี้ไม่สำเร็จ
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
                        {photo.errorMessage || 'เกิดข้อผิดพลาดในการเชื่อมต่อ Gemini API'}
                      </p>
                      <button
                        type="button"
                        onClick={() => onReanalyze(photo)}
                        className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700 cursor-pointer"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>วิเคราะห์ใหม่อีกครั้ง</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : analysis ? (
                <>
                  {/* Face & Person Analysis */}
                  {(analysis.faceCount > 0 || analysis.faceDescriptions.length > 0) && (
                    <section>
                      <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                        <UserRound className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                        <span>การวิเคราะห์ใบหน้าและบุคคล (พบ {analysis.faceCount} ใบหน้า)</span>
                      </h3>
                      <ul className="mt-2 space-y-1.5 text-sm text-slate-800 dark:text-slate-200">
                        {analysis.faceDescriptions.map((desc, idx) => (
                          <li
                            key={idx}
                            className="rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-xs leading-relaxed dark:border-slate-800 dark:bg-slate-900/50"
                          >
                            <HighlightedText text={desc} terms={highlightTerms} />
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {/* Bank Accounts & Transfer Slip Info */}
                  {(analysis.accountNumbers.length > 0 || analysis.accountNames.length > 0) && (
                    <section>
                      <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        ข้อมูลบัญชี / สลิปโอนเงิน (แตะเพื่อคัดลอก)
                      </h3>
                      <div className="mt-2 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-slate-50/60 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/50">
                        {analysis.accountNumbers.map((num, idx) => {
                          const keyId = `acct-num-${idx}`;
                          return (
                            <button
                              key={keyId}
                              type="button"
                              onClick={() =>
                                handleCopyWithFeedback(keyId, num, `คัดลอกเลขบัญชี/อ้างอิง ${num} แล้ว`)
                              }
                              className="flex min-h-[46px] w-full items-center justify-between gap-3 px-3.5 py-2 text-left hover:bg-slate-100/80 dark:hover:bg-slate-800/70 first:rounded-t-2xl last:rounded-b-2xl cursor-pointer"
                            >
                              <div className="min-w-0">
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  เลขบัญชี / อ้างอิง
                                </p>
                                <p className="font-mono-num text-sm font-semibold text-slate-900 dark:text-slate-100">
                                  <HighlightedText text={num} terms={highlightTerms} />
                                </p>
                              </div>
                              <span className="shrink-0 text-xs font-medium text-blue-600 dark:text-blue-400">
                                {copiedKey === keyId ? 'คัดลอกแล้ว' : 'คัดลอก'}
                              </span>
                            </button>
                          );
                        })}
                        {analysis.accountNames.map((name, idx) => {
                          const keyId = `acct-name-${idx}`;
                          return (
                            <button
                              key={keyId}
                              type="button"
                              onClick={() =>
                                handleCopyWithFeedback(keyId, name, `คัดลอกชื่อ “${name}” แล้ว`)
                              }
                              className="flex min-h-[46px] w-full items-center justify-between gap-3 px-3.5 py-2 text-left hover:bg-slate-100/80 dark:hover:bg-slate-800/70 first:rounded-t-2xl last:rounded-b-2xl cursor-pointer"
                            >
                              <div className="min-w-0">
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  ชื่อบัญชี / ผู้รับโอน
                                </p>
                                <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                                  <HighlightedText text={name} terms={highlightTerms} />
                                </p>
                              </div>
                              <span className="shrink-0 text-xs font-medium text-blue-600 dark:text-blue-400">
                                {copiedKey === keyId ? 'คัดลอกแล้ว' : 'คัดลอก'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {/* Quick Copy Key Entities */}
                  {analysis.keyEntities.length > 0 && (
                    <section>
                      <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        ข้อมูลสำคัญอื่นๆ พร้อมคัดลอกทันที
                      </h3>
                      <div className="mt-2 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-slate-50/60 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/50">
                        {analysis.keyEntities.map((entity, idx) => {
                          const keyId = `entity-${idx}`;
                          const isCopied = copiedKey === keyId;
                          return (
                            <button
                              key={keyId}
                              type="button"
                              onClick={() =>
                                handleCopyWithFeedback(
                                  keyId,
                                  entity.value,
                                  `คัดลอก “${entity.label}” แล้ว`,
                                )
                              }
                              className="flex min-h-[46px] w-full items-center justify-between gap-3 px-3.5 py-2 text-left transition-colors hover:bg-slate-100/80 dark:hover:bg-slate-800/70 first:rounded-t-2xl last:rounded-b-2xl cursor-pointer"
                            >
                              <div className="min-w-0">
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {entity.label}
                                </p>
                                <p className="mt-0.5 truncate font-mono-num text-sm font-medium text-slate-900 dark:text-slate-100">
                                  <HighlightedText text={entity.value} terms={highlightTerms} />
                                </p>
                              </div>
                              <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400">
                                {isCopied ? (
                                  <>
                                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                                    <span className="text-emerald-600 dark:text-emerald-400">
                                      แล้ว
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3.5 w-3.5" />
                                    <span>คัดลอก</span>
                                  </>
                                )}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {/* Full OCR Extracted Text */}
                  <section>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        ข้อความทั้งหมด (OCR ไทย / อังกฤษ)
                      </h3>
                      {hasOcr && (
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyWithFeedback(
                              'full-ocr',
                              fullOcrText,
                              'คัดลอกข้อความ OCR ทั้งหมดแล้ว',
                            )
                          }
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap cursor-pointer"
                        >
                          {copiedKey === 'full-ocr' ? (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              <span>คัดลอกแล้ว</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>คัดลอกทั้งหมด</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    {hasOcr ? (
                      <div className="mt-2 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 font-mono-num text-xs leading-relaxed whitespace-pre-wrap break-words text-slate-800 select-text dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-200">
                        <HighlightedText text={fullOcrText} terms={highlightTerms} />
                      </div>
                    ) : (
                      <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                        ไม่พบข้อความตัวอักษรในรายการนี้
                      </p>
                    )}
                  </section>

                  {/* Detailed Thai Scene Description */}
                  <section>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        คำอธิบายสิ่งที่เห็นในภาพ
                      </h3>
                      {analysis.sceneDescription && (
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyWithFeedback(
                              'scene-desc',
                              analysis.sceneDescription,
                              'คัดลอกคำอธิบายภาพแล้ว',
                            )
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400 cursor-pointer"
                        >
                          {copiedKey === 'scene-desc' ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                              <span>คัดลอกแล้ว</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>คัดลอก</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                      <HighlightedText
                        text={analysis.sceneDescription}
                        terms={highlightTerms}
                      />
                    </p>
                  </section>

                  {/* Category & Detected Objects */}
                  <section>
                    <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      หมวดหมู่และวัตถุที่ตรวจพบ (แตะเพื่อค้นหา)
                    </h3>
                    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                      <span className="font-semibold text-blue-600 dark:text-blue-400">
                        {CATEGORY_LABELS[analysis.category]}
                      </span>
                      {analysis.detectedObjects.map((obj, idx) => (
                        <React.Fragment key={`${obj}-${idx}`}>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                            ·
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              onSearchTag(obj);
                              onClose();
                            }}
                            className="underline decoration-slate-300 underline-offset-4 transition-colors hover:text-blue-600 hover:decoration-blue-500 dark:decoration-slate-700 dark:hover:text-blue-400 cursor-pointer"
                          >
                            {obj}
                          </button>
                        </React.Fragment>
                      ))}
                    </div>
                  </section>

                  {/* Re-analyze */}
                  <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => onReanalyze(photo)}
                      className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <RefreshCw className="h-4 w-4" aria-hidden="true" />
                      <span>วิเคราะห์ใหม่ด้วย Gemini 2.5 Flash</span>
                    </button>
                  </div>
                </>
              ) : null}
            </div>
          </aside>
        </>
      )}
    </div>
  );
};
