import React, { useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  Copy,
  FileText,
  Folder,
  Image as ImageIcon,
  Loader2,
  Play,
  QrCode,
  Receipt,
  RefreshCw,
  UserRound,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  MEDIA_TYPE_LABELS,
  type PhotoRecord,
  type SearchMatch,
} from '../types/gallery';
import { formatDuration, formatThaiDate } from '../lib/imageUtils';
import { HighlightedText } from './HighlightedText';

interface GalleryGridProps {
  photos: PhotoRecord[];
  searchMatches: Map<string, SearchMatch>;
  isSearchActive: boolean;
  searchViewMode: 'cards' | 'grid';
  selectionMode: boolean;
  selectedIds: Set<string>;
  onSelectPhoto: (photo: PhotoRecord) => void;
  onToggleSelectId: (id: string) => void;
  onRetryAnalyze: (photo: PhotoRecord) => void;
  onCopyText: (text: string, label?: string) => void;
  onFilterByFolder?: (folderName: string) => void;
}

const MediaThumb: React.FC<{
  photo: PhotoRecord;
  className?: string;
}> = ({ photo, className = '' }) => {
  const [failed, setFailed] = useState(false);

  if (failed || !photo.thumbnailDataUrl) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500 ${className}`}
      >
        {photo.mediaType === 'file' ? (
          <FileText className="h-7 w-7" aria-hidden="true" />
        ) : (
          <ImageIcon className="h-7 w-7" aria-hidden="true" />
        )}
        <span className="mt-1 max-w-[90%] truncate text-[11px]">{photo.fileName}</span>
      </div>
    );
  }

  return (
    <img
      src={photo.thumbnailDataUrl}
      alt={photo.analysis?.shortTitle || photo.fileName}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
};

const CategoryMiniIcon: React.FC<{ photo: PhotoRecord }> = ({ photo }) => {
  if (photo.mediaType === 'video') return <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />;
  if (photo.mediaType === 'file') return <FileText className="h-3.5 w-3.5" aria-hidden="true" />;
  const category = photo.analysis?.category;
  if (category === 'qr_code') return <QrCode className="h-3.5 w-3.5" aria-hidden="true" />;
  if (category === 'slip_bank') return <Receipt className="h-3.5 w-3.5" aria-hidden="true" />;
  if (category === 'document') return <FileText className="h-3.5 w-3.5" aria-hidden="true" />;
  if ((photo.analysis?.faceCount ?? 0) > 0) return <UserRound className="h-3.5 w-3.5" aria-hidden="true" />;
  return null;
};

export const GalleryGrid: React.FC<GalleryGridProps> = ({
  photos,
  searchMatches,
  isSearchActive,
  searchViewMode,
  selectionMode,
  selectedIds,
  onSelectPhoto,
  onToggleSelectId,
  onRetryAnalyze,
  onCopyText,
  onFilterByFolder,
}) => {
  // Detailed search result cards showing folder, creation date, face count, account numbers, and highlighted snippets
  if (isSearchActive && searchViewMode === 'cards') {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {photos.map((photo) => {
          const match = searchMatches.get(photo.id);
          const isSelected = selectedIds.has(photo.id);
          const copyPayload = photo.analysis?.ocrText?.trim() || photo.extractedRawText?.trim() || '';
          const hasCopyableText = Boolean(copyPayload);
          const categoryLabel = photo.analysis
            ? CATEGORY_LABELS[photo.analysis.category]
            : 'กำลังวิเคราะห์';
          const faceCount = photo.analysis?.faceCount ?? 0;
          const accountNumbers = photo.analysis?.accountNumbers ?? [];

          return (
            <article
              key={photo.id}
              onClick={() =>
                selectionMode ? onToggleSelectId(photo.id) : onSelectPhoto(photo)
              }
              className={`group flex cursor-pointer gap-3.5 rounded-2xl border bg-white p-3.5 transition-all duration-150 hover:border-slate-300 dark:bg-[#141923] dark:hover:border-slate-700 ${
                isSelected
                  ? 'border-blue-600 ring-2 ring-blue-600/20 dark:border-blue-500'
                  : 'border-slate-200/90 dark:border-slate-800'
              }`}
            >
              <div className="relative h-28 w-24 shrink-0 overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-800 sm:w-28">
                <MediaThumb
                  photo={photo}
                  className="h-full w-full transition-transform duration-200 group-hover:scale-[1.03]"
                />
                {photo.mediaType === 'video' && (
                  <div className="absolute right-1.5 bottom-1.5 flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 font-mono-num text-[10px] font-medium text-white">
                    <Play className="h-2.5 w-2.5 fill-current" />
                    <span>{formatDuration(photo.durationSec)}</span>
                  </div>
                )}
                {selectionMode && (
                  <div
                    className={`absolute top-2 left-2 flex h-6 w-6 items-center justify-center rounded-full border-2 transition-colors ${
                      isSelected
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-white bg-black/40 text-transparent'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" strokeWidth={3} />
                  </div>
                )}
              </div>

              <div className="flex min-w-0 flex-1 flex-col justify-between">
                <div>
                  <h3 className="line-clamp-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {photo.analysis?.shortTitle || photo.fileName}
                  </h3>

                  {/* Match reason + category + media type (clean unboxed metadata) */}
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-medium text-blue-600 dark:text-blue-400">
                      {match?.matchReason || 'ตรงกับคำค้นหา'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{categoryLabel}</span>
                    {faceCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>พบ {faceCount} ใบหน้า</span>
                      </>
                    )}
                  </p>

                  {/* Highlighted match snippet */}
                  {match?.matchedSnippet && (
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                      <HighlightedText
                        text={match.matchedSnippet}
                        terms={match.highlightTerms}
                      />
                    </p>
                  )}

                  {/* Explicit Folder & Creation Date provenance */}
                  <div className="mt-2 space-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <div className="flex items-center gap-1.5 truncate">
                      <Folder className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                      {onFilterByFolder ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onFilterByFolder(photo.folderName);
                          }}
                          className="truncate text-left hover:text-blue-600 hover:underline dark:hover:text-blue-400 cursor-pointer"
                        >
                          โฟลเดอร์: {photo.folderName}
                        </button>
                      ) : (
                        <span className="truncate">โฟลเดอร์: {photo.folderName}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 tabular-nums">
                      <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                      <span>
                        สร้างเมื่อ {formatThaiDate(photo.fileCreatedAt)} · {MEDIA_TYPE_LABELS[photo.mediaType]}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Quick Copy Account / OCR bar */}
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-slate-800/80">
                  <span className="truncate font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                    {accountNumbers.length > 0 ? `เลขบัญชี/อ้างอิง: ${accountNumbers[0]}` : photo.fileName}
                  </span>

                  {hasCopyableText && !selectionMode && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCopyText(copyPayload, 'คัดลอกข้อความจากรายการนี้แล้ว');
                      }}
                      className="inline-flex min-h-[30px] items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-blue-600 transition-colors hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/60 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>คัดลอก</span>
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    );
  }

  // Standard mobile-first gallery grid (3 columns on phone -> 6 columns on desktop)
  return (
    <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 sm:gap-2 md:grid-cols-5 lg:grid-cols-6 lg:gap-2.5">
      {photos.map((photo) => {
        const isSelected = selectedIds.has(photo.id);
        const match = searchMatches.get(photo.id);
        const isScanning = photo.status === 'pending' || photo.status === 'analyzing';
        const isError = photo.status === 'error';

        return (
          <div
            key={photo.id}
            role="button"
            tabIndex={0}
            aria-label={photo.analysis?.shortTitle || photo.fileName}
            onClick={() =>
              selectionMode ? onToggleSelectId(photo.id) : onSelectPhoto(photo)
            }
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                if (selectionMode) onToggleSelectId(photo.id);
                else onSelectPhoto(photo);
              }
            }}
            className={`group relative aspect-square cursor-pointer overflow-hidden rounded-xl bg-slate-200/80 transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:bg-slate-800/80 ${
              isSelected ? 'ring-2 ring-blue-600 ring-offset-2 dark:ring-offset-[#0B0E14]' : ''
            }`}
          >
            <MediaThumb
              photo={photo}
              className="h-full w-full transition-transform duration-200 group-hover:scale-[1.03]"
            />

            {/* Video duration indicator top-right */}
            {photo.mediaType === 'video' && !isScanning && !isError && (
              <div className="pointer-events-none absolute top-1.5 right-1.5 flex items-center gap-1 rounded-md bg-black/70 px-1.5 py-0.5 font-mono-num text-[10px] font-medium text-white">
                <Play className="h-2.5 w-2.5 fill-current" />
                <span>{formatDuration(photo.durationSec)}</span>
              </div>
            )}

            {/* Measured contrast bottom scrim with title/folder & media icon */}
            {!isScanning && !isError && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent px-2 pt-6 pb-1.5">
                <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-white/95">
                  <span className="truncate">
                    {match?.matchReason || photo.analysis?.shortTitle || photo.fileName}
                  </span>
                  <span className="shrink-0 opacity-90">
                    <CategoryMiniIcon photo={photo} />
                  </span>
                </div>
              </div>
            )}

            {/* Scanning indicator */}
            {isScanning && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/50 text-white backdrop-blur-[1px]">
                <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
                <span className="mt-1.5 text-[11px] font-medium">กำลังสแกน...</span>
              </div>
            )}

            {/* Error state with direct retry button */}
            {isError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/65 p-2 text-center text-white">
                <AlertCircle className="h-5 w-5 text-amber-400" aria-hidden="true" />
                <span className="mt-1 text-[11px] leading-tight">สแกนไม่สำเร็จ</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRetryAnalyze(photo);
                  }}
                  className="mt-2 inline-flex items-center gap-1 rounded-lg bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-slate-900 hover:bg-white cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  <span>ลองใหม่</span>
                </button>
              </div>
            )}

            {/* Multi-select checkbox */}
            {selectionMode && (
              <div
                className={`absolute top-2 left-2 flex h-6 w-6 items-center justify-center rounded-full border-2 shadow-xs transition-colors ${
                  isSelected
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-white bg-black/35 text-transparent'
                }`}
              >
                <Check className="h-3.5 w-3.5" strokeWidth={3} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
