import React, { useMemo, useState } from 'react';
import { Check, CopyCheck, Folder, Trash2, X } from 'lucide-react';
import type { DuplicateGroup, PhotoRecord } from '../types/gallery';
import { formatFileSize, formatThaiDate } from '../lib/imageUtils';

interface DuplicateFinderModalProps {
  groups: DuplicateGroup[];
  onClose: () => void;
  onDeleteIds: (ids: string[]) => Promise<void>;
  onOpenPhoto: (photo: PhotoRecord) => void;
}

export const DuplicateFinderModal: React.FC<DuplicateFinderModalProps> = ({
  groups,
  onClose,
  onDeleteIds,
  onOpenPhoto,
}) => {
  // Default-select all duplicates except the first (oldest/original) in each group
  const defaultExtraIds = useMemo(() => {
    const ids = new Set<string>();
    for (const g of groups) {
      g.items.slice(1).forEach((item) => ids.add(item.id));
    }
    return ids;
  }, [groups]);

  const [selectedForDelete, setSelectedForDelete] = useState<Set<string>>(defaultExtraIds);
  const [isDeleting, setIsDeleting] = useState(false);

  const totalExtraBytes = useMemo(() => {
    let bytes = 0;
    for (const g of groups) {
      for (const item of g.items) {
        if (selectedForDelete.has(item.id)) {
          bytes += item.sizeBytes;
        }
      }
    }
    return bytes;
  }, [groups, selectedForDelete]);

  const toggleId = (id: string) => {
    setSelectedForDelete((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectSmartDuplicates = () => {
    setSelectedForDelete(new Set(defaultExtraIds));
  };

  const handleConfirmDelete = async () => {
    const ids = Array.from(selectedForDelete);
    if (ids.length === 0) return;
    setIsDeleting(true);
    try {
      await onDeleteIds(ids);
      setSelectedForDelete(new Set());
      if (ids.length >= defaultExtraIds.size) {
        onClose();
      }
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="วิเคราะห์ภาพซ้ำกัน"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-3xl flex-col rounded-t-3xl bg-white text-slate-900 shadow-2xl dark:border dark:border-slate-800 dark:bg-[#141923] dark:text-slate-100 sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div className="flex justify-center pt-3 pb-1 sm:hidden">
          <div className="h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              วิเคราะห์ภาพซ้ำและภาพคล้ายกัน
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {groups.length > 0
                ? `พบ ${groups.length} กลุ่มภาพซ้ำ · ประหยัดพื้นที่ได้ประมาณ ${formatFileSize(totalExtraBytes)}`
                : 'ตรวจสอบด้วยลายนิ้วมือภาพ (Perceptual Hash) และขนาดไฟล์เรียบร้อยแล้ว'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างวิเคราะห์ภาพซ้ำ"
            className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {groups.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                <CopyCheck className="h-7 w-7" aria-hidden="true" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-slate-900 dark:text-white">
                ไม่พบภาพหรือไฟล์ที่ซ้ำกัน
              </h3>
              <p className="mt-1.5 max-w-sm text-sm text-slate-500 dark:text-slate-400">
                คลังของคุณสะอาดเรียบร้อย เมื่ออัปโหลดรูปภาพซ้ำหรือภาพที่ถ่ายมุมเดียวกัน ระบบจะตรวจจับและจัดกลุ่มให้อัตโนมัติ
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  ระบบเลือกภาพซ้ำไว้ให้อัตโนมัติโดยเก็บภาพต้นฉบับไว้ 1 ภาพต่อกลุ่ม
                </span>
                <button
                  type="button"
                  onClick={handleSelectSmartDuplicates}
                  className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400 cursor-pointer"
                >
                  เลือกภาพซ้ำอัตโนมัติ (เก็บต้นฉบับ)
                </button>
              </div>

              {groups.map((group, gIdx) => (
                <section
                  key={group.id}
                  className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800"
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      กลุ่มที่ {gIdx + 1} · {group.similarityLabel}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                      {group.items.length} รายการ
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {group.items.map((item, idx) => {
                      const isMarkedDelete = selectedForDelete.has(item.id);
                      const isOriginal = idx === 0;
                      return (
                        <div
                          key={item.id}
                          onClick={() => toggleId(item.id)}
                          className={`group cursor-pointer overflow-hidden rounded-xl border transition-all ${
                            isMarkedDelete
                              ? 'border-red-500 ring-2 ring-red-500/20'
                              : 'border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          <div className="relative aspect-square bg-slate-100 dark:bg-slate-800">
                            <img
                              src={item.thumbnailDataUrl}
                              alt={item.analysis?.shortTitle || item.fileName}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                            <div
                              className={`absolute top-2 left-2 flex h-6 w-6 items-center justify-center rounded-full border-2 transition-colors ${
                                isMarkedDelete
                                  ? 'border-red-600 bg-red-600 text-white'
                                  : 'border-white bg-black/40 text-transparent'
                              }`}
                            >
                              <Check className="h-3.5 w-3.5" strokeWidth={3} />
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenPhoto(item);
                              }}
                              className="absolute right-2 bottom-2 rounded-lg bg-black/65 px-2 py-1 text-[11px] font-medium text-white hover:bg-black/80 cursor-pointer"
                            >
                              ดูภาพ
                            </button>
                          </div>

                          <div className="p-2.5 text-xs">
                            <p className="font-semibold text-slate-900 dark:text-slate-100">
                              {isMarkedDelete ? 'เลือกเพื่อลบ' : isOriginal ? 'เก็บไว้ (ต้นฉบับ)' : 'เก็บไว้'}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                              <Folder className="mr-1 inline h-3 w-3 align-text-bottom" />
                              {item.folderName}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                              {formatThaiDate(item.fileCreatedAt)} · {formatFileSize(item.sizeBytes)}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </>
          )}
        </div>

        {/* Footer CTA */}
        {groups.length > 0 && (
          <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-5 py-4 pb-safe dark:border-slate-800">
            <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              เลือกเพื่อลบ <strong className="font-semibold text-slate-900 dark:text-white">{selectedForDelete.size}</strong> รายการ
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>{formatFileSize(totalExtraBytes)}</span>
            </div>

            <button
              type="button"
              disabled={selectedForDelete.size === 0 || isDeleting}
              onClick={() => void handleConfirmDelete()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-45 whitespace-nowrap cursor-pointer"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>ลบทิ้งทันที ({selectedForDelete.size})</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
