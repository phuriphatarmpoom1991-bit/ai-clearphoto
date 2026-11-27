import React from 'react';
import { AlertCircle, CheckCircle2, Loader2, RefreshCw, X } from 'lucide-react';

export interface IndexingProgress {
  total: number;
  completed: number;
  failed: number;
  currentFileName: string;
  active: boolean;
}

interface IndexingProgressBarProps {
  progress: IndexingProgress;
  onDismiss: () => void;
  onRetryFailed?: () => void;
}

export const IndexingProgressBar: React.FC<IndexingProgressBarProps> = ({
  progress,
  onDismiss,
  onRetryFailed,
}) => {
  if (progress.total === 0) return null;

  const doneCount = progress.completed + progress.failed;
  const percent = Math.min(100, Math.round((doneCount / progress.total) * 100));
  const isFinished = !progress.active && doneCount >= progress.total;

  return (
    <section
      aria-live="polite"
      className="mb-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#141923]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className="mt-0.5 shrink-0">
            {progress.active ? (
              <Loader2 className="h-5 w-5 animate-spin text-blue-600 dark:text-blue-400" aria-hidden="true" />
            ) : progress.failed > 0 ? (
              <AlertCircle className="h-5 w-5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            )}
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {progress.active
                  ? 'Gemini AI กำลังสแกนและอ่านข้อมูลรูปภาพ'
                  : progress.failed > 0
                    ? `วิเคราะห์เสร็จสิ้น (ไม่สำเร็จ ${progress.failed} ภาพ)`
                    : 'วิเคราะห์และจัดเก็บข้อมูลครบถ้วนแล้ว'}
              </p>
              <span className="font-mono-num text-xs font-medium text-blue-600 dark:text-blue-400">
                {doneCount}/{progress.total} ({percent}%)
              </span>
            </div>

            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
              {progress.active && progress.currentFileName
                ? `กำลังอ่าน OCR และวัตถุในภาพ: ${progress.currentFileName}`
                : progress.failed > 0
                  ? 'ภาพที่ไม่สำเร็จยังถูกเก็บไว้ในคลัง คุณสามารถกดลองใหม่ได้ทันที'
                  : 'พร้อมค้นหาด้วยข้อความ OCR แท็กวัตถุ และภาษาธรรมชาติทันที'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {isFinished && progress.failed > 0 && onRetryFailed && (
            <button
              type="button"
              onClick={onRetryFailed}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>ลองใหม่</span>
            </button>
          )}
          {isFinished && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="ปิดแถบสถานะ"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div
        className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={`h-full rounded-full transition-transform duration-300 ease-out origin-left ${
            progress.failed > 0 && isFinished
              ? 'bg-amber-500'
              : isFinished
                ? 'bg-emerald-600'
                : 'bg-blue-600'
          }`}
          style={{ transform: `scaleX(${Math.max(0.03, percent / 100)})` }}
        />
      </div>
    </section>
  );
};
