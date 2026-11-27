import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CheckSquare,
  Copy,
  CopyCheck,
  FileText,
  Film,
  FolderInput,
  FolderOpen,
  Image as ImageIcon,
  ImagePlus,
  LayoutGrid,
  List,
  Loader2,
  Monitor,
  Moon,
  Search,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  FILTER_TABS,
  MEDIA_TYPE_LABELS,
  type FilterKey,
  type MediaType,
  type PhotoRecord,
  type SearchMatch,
} from './types/gallery';
import {
  deletePhoto,
  deletePhotos,
  getAllPhotos,
  getMeta,
  putPhoto,
  setMeta,
} from './lib/db';
import {
  findDuplicateGroups,
  formatThaiDate,
  formatThaiDateOnly,
  normalizePhotoRecord,
  prepareUploadedMedia,
  toDateKey,
} from './lib/imageUtils';
import { buildSamplePhotoRecords } from './lib/sampleData';
import {
  analyzeMediaViaApi,
  runLocalSearch,
  semanticSearchViaApi,
} from './lib/searchEngine';
import { GalleryGrid } from './components/GalleryGrid';
import { PhotoLightbox } from './components/PhotoLightbox';
import {
  IndexingProgressBar,
  type IndexingProgress,
} from './components/IndexingProgressBar';
import { DuplicateFinderModal } from './components/DuplicateFinderModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';

const SAMPLE_QUERIES = [
  '1045009871',
  'คาเฟ่ อเมซอน',
  'QR code',
  'คนใส่เสื้อสีแดง',
];

export default function App() {
  const [photos, setPhotos] = useState<PhotoRecord[]>([]);
  const [isLoadingGallery, setIsLoadingGallery] = useState(true);
  const [activeFilter, setActiveFilter] = useState<FilterKey>('all');
  const [activeFolderFilter, setActiveFolderFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchViewMode, setSearchViewMode] = useState<'cards' | 'grid'>('cards');
  const [aiMatches, setAiMatches] = useState<SearchMatch[] | null>(null);
  const [aiQuerySnapshot, setAiQuerySnapshot] = useState('');
  const [isSemanticSearching, setIsSemanticSearching] = useState(false);
  const [semanticError, setSemanticError] = useState<string | null>(null);

  const [lightboxPhotoId, setLightboxPhotoId] = useState<string | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedDateKey, setSelectedDateKey] = useState<string>('');
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [showUploadMenu, setShowUploadMenu] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const [themeMode, setThemeMode] = useState<'system' | 'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'system';
    const saved = localStorage.getItem('klangai_theme_pref');
    if (saved === 'light' || saved === 'dark' || saved === 'system') {
      return saved;
    }
    return 'system';
  });

  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const [indexingProgress, setIndexingProgress] = useState<IndexingProgress>({
    total: 0,
    completed: 0,
    failed: 0,
    currentFileName: '',
    active: false,
  });

  // Listen to OS dark mode changes in real time via window.matchMedia
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (event: MediaQueryListEvent) => {
      setSystemPrefersDark(event.matches);
    };

    setSystemPrefersDark(mediaQuery.matches);
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleChange);
      return () => mediaQuery.removeEventListener('change', handleChange);
    }
    mediaQuery.addListener(handleChange);
    return () => mediaQuery.removeListener(handleChange);
  }, []);

  const isDarkMode = themeMode === 'system' ? systemPrefersDark : themeMode === 'dark';

  useEffect(() => {
    const root = document.documentElement;
    if (isDarkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem('klangai_theme_pref', themeMode);
  }, [isDarkMode, themeMode]);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2600);
  }, []);

  // Load IndexedDB gallery and upgrade any v1 records smoothly
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let stored = (await getAllPhotos()).map((item) => normalizePhotoRecord(item));
        const seededV2 = await getMeta<boolean>('seeded_v2');
        if (stored.length === 0 && !seededV2) {
          const samples = await buildSamplePhotoRecords();
          for (const sample of samples) {
            await putPhoto(sample);
          }
          await setMeta('seeded_v2', true);
          stored = (await getAllPhotos()).map((item) => normalizePhotoRecord(item));
        } else if (!seededV2 && stored.every((p) => p.isSample)) {
          // Upgrade existing v1 sample records with folder/face/account/dHash fields
          const samples = await buildSamplePhotoRecords();
          for (const sample of samples) {
            await putPhoto(sample);
          }
          await setMeta('seeded_v2', true);
          stored = (await getAllPhotos()).map((item) => normalizePhotoRecord(item));
        }
        if (!cancelled) {
          setPhotos(stored);
        }
      } catch (err) {
        console.error('Failed to load IndexedDB gallery:', err);
      } finally {
        if (!cancelled) {
          setIsLoadingGallery(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Analyze single item (image, video frame, PDF, or text file) with Gemini 2.5 Flash
  const analyzeSinglePhoto = useCallback(
    async (record: PhotoRecord, uploadBase64?: string): Promise<boolean> => {
      const analyzingRecord: PhotoRecord = {
        ...record,
        status: 'analyzing',
        errorMessage: undefined,
      };
      setPhotos((prev) =>
        prev.map((p) => (p.id === record.id ? analyzingRecord : p)),
      );
      await putPhoto(analyzingRecord);

      try {
        const payloadBase64 =
          uploadBase64 ??
          (record.mediaType === 'file' && record.mimeType !== 'application/pdf'
            ? undefined
            : record.imageDataUrl);

        const analysis = await analyzeMediaViaApi({
          imageBase64: payloadBase64,
          mimeType: record.mimeType,
          fileName: record.fileName,
          mediaType: record.mediaType,
          rawText: record.extractedRawText,
          folderName: record.folderName,
        });

        const indexedRecord: PhotoRecord = {
          ...analyzingRecord,
          status: 'indexed',
          analysis,
          errorMessage: undefined,
        };
        setPhotos((prev) =>
          prev.map((p) => (p.id === record.id ? indexedRecord : p)),
        );
        await putPhoto(indexedRecord);
        return true;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'ไม่สามารถวิเคราะห์ไฟล์ได้';
        const errorRecord: PhotoRecord = {
          ...analyzingRecord,
          status: 'error',
          errorMessage: message,
        };
        setPhotos((prev) =>
          prev.map((p) => (p.id === record.id ? errorRecord : p)),
        );
        await putPhoto(errorRecord);
        return false;
      }
    },
    [],
  );

  // Batch upload images, videos, documents, or entire folders
  const handleFilesUpload = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter((f) => f.size > 0);
      if (files.length === 0) {
        showToast('กรุณาเลือกรูปภาพ วิดีโอ หรือไฟล์เอกสาร');
        return;
      }

      setShowUploadMenu(false);
      setIndexingProgress({
        total: files.length,
        completed: 0,
        failed: 0,
        currentFileName: files[0].name,
        active: true,
      });

      const queue: Array<{ record: PhotoRecord; aiBase64?: string }> = [];

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        try {
          const prepared = await prepareUploadedMedia(file);
          const id = `media-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
          const record: PhotoRecord = {
            id,
            fileName: file.name,
            mimeType: prepared.mimeType,
            mediaType: prepared.mediaType,
            folderName: prepared.folderName,
            fileCreatedAt: prepared.fileCreatedAt,
            sizeBytes: prepared.sizeBytes,
            width: prepared.width,
            height: prepared.height,
            durationSec: prepared.durationSec,
            dHash: prepared.dHash,
            createdAt: Date.now() - i,
            imageDataUrl: prepared.imageDataUrl,
            thumbnailDataUrl: prepared.thumbnailDataUrl,
            videoDataUrl: prepared.videoDataUrl,
            extractedRawText: prepared.extractedRawText,
            status: 'pending',
          };
          await putPhoto(record);
          setPhotos((prev) => [record, ...prev]);
          queue.push({ record, aiBase64: prepared.aiUploadBase64 });
        } catch {
          setIndexingProgress((prev) => ({
            ...prev,
            failed: prev.failed + 1,
          }));
        }
      }

      const concurrency = 2;
      let cursor = 0;

      const worker = async () => {
        while (cursor < queue.length) {
          const idx = cursor++;
          const item = queue[idx];
          setIndexingProgress((prev) => ({
            ...prev,
            currentFileName: item.record.fileName,
          }));
          const ok = await analyzeSinglePhoto(item.record, item.aiBase64);
          setIndexingProgress((prev) => ({
            ...prev,
            completed: ok ? prev.completed + 1 : prev.completed,
            failed: ok ? prev.failed : prev.failed + 1,
          }));
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(concurrency, queue.length) }, () => worker()),
      );

      setIndexingProgress((prev) => ({
        ...prev,
        active: false,
        currentFileName: '',
      }));
    },
    [analyzeSinglePhoto, showToast],
  );

  // Paste images/screenshots from clipboard
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const files: File[] = [];
      for (const item of Array.from(items)) {
        if (item.kind === 'file') {
          const file = item.getAsFile();
          if (file) files.push(file);
        }
      }
      if (files.length > 0) {
        void handleFilesUpload(files);
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [handleFilesUpload]);

  const handleRetryFailed = useCallback(async () => {
    const failedPhotos = photos.filter((p) => p.status === 'error');
    if (failedPhotos.length === 0) return;

    setIndexingProgress({
      total: failedPhotos.length,
      completed: 0,
      failed: 0,
      currentFileName: failedPhotos[0].fileName,
      active: true,
    });

    for (const photo of failedPhotos) {
      setIndexingProgress((prev) => ({
        ...prev,
        currentFileName: photo.fileName,
      }));
      const ok = await analyzeSinglePhoto(photo);
      setIndexingProgress((prev) => ({
        ...prev,
        completed: ok ? prev.completed + 1 : prev.completed,
        failed: ok ? prev.failed : prev.failed + 1,
      }));
    }

    setIndexingProgress((prev) => ({
      ...prev,
      active: false,
      currentFileName: '',
    }));
  }, [photos, analyzeSinglePhoto]);

  const handleReanalyzeOne = useCallback(
    async (photo: PhotoRecord) => {
      showToast('กำลังวิเคราะห์รายการนี้ด้วย Gemini 2.5 Flash...');
      const ok = await analyzeSinglePhoto(photo);
      if (ok) {
        showToast('อัปเดตข้อมูลที่ AI อ่านได้เรียบร้อยแล้ว');
      } else {
        showToast('วิเคราะห์ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
      }
    },
    [analyzeSinglePhoto, showToast],
  );

  const handleQueryChange = (value: string) => {
    setSearchQuery(value);
    setActiveFolderFilter(null);
    setSemanticError(null);
    if (value.trim() !== aiQuerySnapshot) {
      setAiMatches(null);
    }
  };

  const handleRunSemanticSearch = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? searchQuery).trim();
    if (!q) return;

    setIsSemanticSearching(true);
    setSemanticError(null);
    try {
      const results = await semanticSearchViaApi(q, photos);
      setAiMatches(results);
      setAiQuerySnapshot(q);
      if (results.length === 0) {
        showToast('ไม่พบรายการที่ตรงกับความหมายนี้ในคลัง');
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'ไม่สามารถค้นหาด้วย AI ได้';
      setSemanticError(msg);
    } finally {
      setIsSemanticSearching(false);
    }
  };

  const handleCopyText = useCallback(
    async (text: string, label = 'คัดลอกข้อความแล้ว') => {
      try {
        await navigator.clipboard.writeText(text);
        showToast(label);
      } catch {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        showToast(label);
      }
    },
    [showToast],
  );

  const handleDeleteOne = useCallback(
    async (photo: PhotoRecord) => {
      await deletePhoto(photo.id);
      setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
      setLightboxPhotoId(null);
      showToast('ลบรายการออกจากคลังแล้ว');
    },
    [showToast],
  );

  const handleDeleteIds = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      await deletePhotos(ids);
      setPhotos((prev) => prev.filter((p) => !idSet.has(p.id)));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      });
      showToast(`ลบทิ้ง ${ids.length} รายการเรียบร้อยแล้ว`);
    },
    [showToast],
  );

  const handleDeleteSelected = useCallback(async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    await handleDeleteIds(ids);
    setSelectionMode(false);
  }, [selectedIds, handleDeleteIds]);

  const handleCopySelected = useCallback(() => {
    const selectedItems = photos.filter((p) => selectedIds.has(p.id));
    if (selectedItems.length === 0) return;

    const compiled = selectedItems
      .map((item, idx) => {
        const title = item.analysis?.shortTitle || item.fileName;
        const lines: string[] = [
          `${idx + 1}. ${title} (${MEDIA_TYPE_LABELS[item.mediaType]})`,
          `โฟลเดอร์: ${item.folderName} | วันที่สร้าง: ${formatThaiDate(item.fileCreatedAt)}`,
        ];
        if (item.analysis?.accountNumbers.length) {
          lines.push(`เลขบัญชี/อ้างอิง: ${item.analysis.accountNumbers.join(', ')}`);
        }
        if (item.analysis?.accountNames.length) {
          lines.push(`ชื่อบัญชี/ผู้รับ: ${item.analysis.accountNames.join(', ')}`);
        }
        if (item.analysis?.ocrText?.trim()) {
          lines.push(`ข้อความ OCR:\n${item.analysis.ocrText.trim()}`);
        } else if (item.analysis?.sceneDescription) {
          lines.push(`คำอธิบาย: ${item.analysis.sceneDescription}`);
        }
        return lines.join('\n');
      })
      .join('\n\n────────────────\n\n');

    void handleCopyText(compiled, `คัดลอกข้อมูลและข้อความของ ${selectedItems.length} รายการแล้ว`);
  }, [photos, selectedIds, handleCopyText]);

  const handleToggleSelectId = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleRestoreSamples = useCallback(async () => {
    const samples = await buildSamplePhotoRecords();
    for (const s of samples) {
      await putPhoto(s);
    }
    const all = (await getAllPhotos()).map((item) => normalizePhotoRecord(item));
    setPhotos(all);
    showToast('โหลดรูปภาพตัวอย่าง 4 ภาพเรียบร้อยแล้ว');
  }, [showToast]);

  // Duplicate groups computed dynamically via perceptual dHash + file fingerprint
  const duplicateGroups = useMemo(() => findDuplicateGroups(photos), [photos]);
  const duplicateExtraCount = useMemo(
    () => duplicateGroups.reduce((acc, g) => acc + Math.max(0, g.items.length - 1), 0),
    [duplicateGroups],
  );

  // Unique creation dates for "เลือกตามวันที่"
  const availableDates = useMemo(() => {
    const map = new Map<string, { dateKey: string; label: string; count: number; ts: number }>();
    for (const p of photos) {
      const key = toDateKey(p.fileCreatedAt);
      const existing = map.get(key);
      if (existing) {
        existing.count++;
      } else {
        map.set(key, {
          dateKey: key,
          label: formatThaiDateOnly(p.fileCreatedAt),
          count: 1,
          ts: p.fileCreatedAt,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.ts - a.ts);
  }, [photos]);

  // Category & media type counts for filter tabs
  const filterCounts = useMemo(() => {
    const counts: Record<FilterKey, number> = {
      all: photos.length,
      slip_bank: 0,
      qr_code: 0,
      faces: 0,
      document: 0,
      video: 0,
      file: 0,
      screenshot: 0,
    };
    for (const p of photos) {
      if (p.mediaType === 'video') counts.video++;
      if (p.mediaType === 'file') counts.file++;
      if (p.analysis?.category === 'slip_bank') counts.slip_bank++;
      if (p.analysis?.category === 'qr_code') counts.qr_code++;
      if (p.analysis?.category === 'document') counts.document++;
      if (p.analysis?.category === 'screenshot') counts.screenshot++;
      if (p.analysis?.category === 'person' || (p.analysis?.faceCount ?? 0) > 0) {
        counts.faces++;
      }
    }
    return counts;
  }, [photos]);

  const isSearchActive = searchQuery.trim().length > 0;

  // Compute filtered & searched items + folder group summary for search results
  const { displayedPhotos, matchMap, searchFolderGroups, searchSummaryStats } = useMemo(() => {
    const filteredByTab = photos.filter((p) => {
      if (activeFilter === 'all') return true;
      if (activeFilter === 'video') return p.mediaType === 'video';
      if (activeFilter === 'file') return p.mediaType === 'file';
      if (activeFilter === 'faces') {
        return p.analysis?.category === 'person' || (p.analysis?.faceCount ?? 0) > 0;
      }
      return p.analysis?.category === activeFilter;
    });

    if (!isSearchActive) {
      const finalList = activeFolderFilter
        ? filteredByTab.filter((p) => p.folderName === activeFolderFilter)
        : filteredByTab;
      return {
        displayedPhotos: finalList,
        matchMap: new Map<string, SearchMatch>(),
        searchFolderGroups: [] as Array<{ folder: string; count: number }>,
        searchSummaryStats: { images: 0, videos: 0, files: 0, faces: 0, accounts: 0 },
      };
    }

    const localMatches = runLocalSearch(filteredByTab, searchQuery);
    const merged = new Map<string, SearchMatch>();

    for (const m of localMatches) {
      merged.set(m.photoId, m);
    }

    if (aiMatches && aiQuerySnapshot === searchQuery.trim()) {
      const allowedIds = new Set(filteredByTab.map((p) => p.id));
      for (const aiMatch of aiMatches) {
        if (!allowedIds.has(aiMatch.photoId)) continue;
        const existing = merged.get(aiMatch.photoId);
        merged.set(aiMatch.photoId, {
          ...aiMatch,
          highlightTerms: existing
            ? Array.from(new Set([...aiMatch.highlightTerms, ...existing.highlightTerms]))
            : aiMatch.highlightTerms,
        });
      }
    }

    const photoLookup = new Map(filteredByTab.map((p) => [p.id, p]));
    const allMatchedPhotos = Array.from(merged.values())
      .sort((a, b) => {
        if (a.source !== b.source) return a.source === 'ai' ? -1 : 1;
        return b.score - a.score;
      })
      .map((m) => photoLookup.get(m.photoId))
      .filter((p): p is PhotoRecord => Boolean(p));

    // Build folder groups & summary counts across matched items
    const folderCounts = new Map<string, number>();
    const stats = { images: 0, videos: 0, files: 0, faces: 0, accounts: 0 };
    for (const item of allMatchedPhotos) {
      folderCounts.set(item.folderName, (folderCounts.get(item.folderName) ?? 0) + 1);
      if (item.mediaType === 'image') stats.images++;
      else if (item.mediaType === 'video') stats.videos++;
      else stats.files++;
      if ((item.analysis?.faceCount ?? 0) > 0) stats.faces++;
      if ((item.analysis?.accountNumbers.length ?? 0) > 0) stats.accounts++;
    }

    const folderGroups = Array.from(folderCounts.entries())
      .map(([folder, count]) => ({ folder, count }))
      .sort((a, b) => b.count - a.count);

    const finalList = activeFolderFilter
      ? allMatchedPhotos.filter((p) => p.folderName === activeFolderFilter)
      : allMatchedPhotos;

    return {
      displayedPhotos: finalList,
      matchMap: merged,
      searchFolderGroups: folderGroups,
      searchSummaryStats: stats,
    };
  }, [
    photos,
    activeFilter,
    activeFolderFilter,
    isSearchActive,
    searchQuery,
    aiMatches,
    aiQuerySnapshot,
  ]);

  // Smart Selection Helper Actions
  const handleSelectAll = () => {
    if (selectedIds.size === displayedPhotos.length && displayedPhotos.length > 0) {
      setSelectedIds(new Set());
      showToast('ยกเลิกการเลือกทั้งหมดแล้ว');
    } else {
      setSelectedIds(new Set(displayedPhotos.map((p) => p.id)));
      showToast(`เลือกทั้งหมด ${displayedPhotos.length} รายการ`);
    }
  };

  const handleSelectByMediaType = (type: MediaType) => {
    const matched = displayedPhotos.filter((p) => p.mediaType === type);
    setSelectionMode(true);
    setSelectedIds(new Set(matched.map((p) => p.id)));
    showToast(
      matched.length > 0
        ? `เลือกเฉพาะ${MEDIA_TYPE_LABELS[type]} ${matched.length} รายการ`
        : `ไม่มี${MEDIA_TYPE_LABELS[type]}ในมุมมองปัจจุบัน`,
    );
  };

  const handleSelectByDate = (dateKey: string) => {
    setSelectedDateKey(dateKey);
    if (!dateKey) {
      setSelectedIds(new Set());
      return;
    }
    const matched = displayedPhotos.filter((p) => toDateKey(p.fileCreatedAt) === dateKey);
    setSelectionMode(true);
    setSelectedIds(new Set(matched.map((p) => p.id)));
    const foundDate = availableDates.find((d) => d.dateKey === dateKey);
    showToast(
      matched.length > 0
        ? `เลือกวันที่ ${foundDate?.label ?? dateKey} จำนวน ${matched.length} รายการ`
        : `ไม่พบรายการในวันที่เลือก`,
    );
  };

  const lightboxIndex = useMemo(() => {
    if (!lightboxPhotoId) return -1;
    return displayedPhotos.findIndex((p) => p.id === lightboxPhotoId);
  }, [displayedPhotos, lightboxPhotoId]);

  return (
    <div
      className="min-h-screen bg-[#F8F9FB] text-[#111827] transition-colors dark:bg-[#0B0E14] dark:text-slate-100"
      onDragOver={(e) => {
        e.preventDefault();
        if (!isDraggingOver) setIsDraggingOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setIsDraggingOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingOver(false);
        if (e.dataTransfer.files?.length) {
          void handleFilesUpload(e.dataTransfer.files);
        }
      }}
    >
      {/* Hidden Multi-Media Picker (Images + Videos + Files) */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*,.pdf,.txt,.csv,.json,.doc,.docx"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleFilesUpload(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* Hidden Folder Picker (preserves real folder path via webkitRelativePath) */}
      <input
        ref={folderInputRef}
        type="file"
        multiple
        webkitdirectory=""
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleFilesUpload(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* Non-sticky Top Brand Bar */}
      <header className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 pt-3.5 pb-2 sm:px-6 lg:px-8">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            setSearchQuery('');
            setActiveFilter('all');
            setActiveFolderFilter(null);
            setAiMatches(null);
          }}
          className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
        >
          KlangAI
        </a>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <PWAInstallButton />

          {photos.length > 0 && (
            <button
              type="button"
              onClick={() => setShowDuplicateModal(true)}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                duplicateExtraCount > 0
                  ? 'bg-amber-100 text-amber-900 hover:bg-amber-200/80 dark:bg-amber-950/70 dark:text-amber-200 dark:hover:bg-amber-900/70'
                  : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <CopyCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden xs:inline sm:inline">ภาพซ้ำ</span>
              {duplicateExtraCount > 0 && (
                <span className="font-mono-num font-semibold">{duplicateExtraCount}</span>
              )}
            </button>
          )}

          {photos.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectionMode((prev) => !prev);
                setSelectedIds(new Set());
                setSelectedDateKey('');
              }}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectionMode
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <CheckSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{selectionMode ? 'เสร็จสิ้น' : 'เลือกจัดการ'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              const nextMode =
                themeMode === 'system'
                  ? isDarkMode
                    ? 'light'
                    : 'dark'
                  : themeMode === 'light'
                    ? 'dark'
                    : 'system';
              setThemeMode(nextMode);
              showToast(
                nextMode === 'system'
                  ? 'ธีมอัตโนมัติตามระบบของเครื่อง'
                  : nextMode === 'dark'
                    ? 'เปลี่ยนเป็นโหมดมืดแล้ว'
                    : 'เปลี่ยนเป็นโหมดสว่างแล้ว',
              );
            }}
            title={
              themeMode === 'system'
                ? 'ธีมอัตโนมัติตามระบบ (แตะเพื่อสลับ)'
                : themeMode === 'dark'
                  ? 'โหมดมืด (แตะเพื่อกลับไปตามระบบ)'
                  : 'โหมดสว่าง (แตะเพื่อสลับ)'
            }
            aria-label={
              themeMode === 'system'
                ? 'ธีมอัตโนมัติตามระบบปฏิบัติการ'
                : themeMode === 'dark'
                  ? 'โหมดมืด'
                  : 'โหมดสว่าง'
            }
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
          >
            {themeMode === 'system' ? (
              <Monitor className="h-4 w-4" />
            ) : themeMode === 'dark' ? (
              <Moon className="h-4 w-4" />
            ) : (
              <Sun className="h-4 w-4" />
            )}
          </button>
        </div>
      </header>

      {/* Sticky Compact Search Bar */}
      <div className="sticky top-0 z-30 border-b border-slate-200/80 bg-[#F8F9FB]/92 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0B0E14]/92">
        <div className="mx-auto max-w-7xl px-4 py-2.5 sm:px-6 lg:px-8">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleRunSemanticSearch();
            }}
            className="relative flex items-center"
          >
            <Search
              className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-400 dark:text-slate-500"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => handleQueryChange(e.target.value)}
              placeholder="ค้นหาชื่อบัญชี เลขบัญชี สลิป ใบหน้า โฟลเดอร์ วันที่ หรือสิ่งที่เห็น..."
              aria-label="ค้นหารูปภาพ วิดีโอ ไฟล์ สลิปโอนเงิน ชื่อบัญชี และเลขบัญชี"
              className="h-11 w-full rounded-2xl border border-slate-200 bg-white pr-28 pl-10 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 dark:border-slate-800 dark:bg-[#141923] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500"
            />

            <div className="absolute right-1.5 flex items-center gap-1">
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => handleQueryChange('')}
                  aria-label="ล้างคำค้นหา"
                  className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}

              <button
                type="submit"
                disabled={!searchQuery.trim() || isSemanticSearching}
                title="ค้นหาเชิงความหมายด้วย Gemini AI"
                className="inline-flex h-8 items-center gap-1 rounded-xl bg-blue-600 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isSemanticSearching ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>ค้นหา AI</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Main Content Container */}
      <main className="mx-auto max-w-7xl px-4 pt-3 pb-28 sm:px-6 lg:px-8">
        {/* Quick Filter Bar (Categories + Faces + Videos + Files) */}
        <div className="no-scrollbar -mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-3 sm:mx-0 sm:px-0">
          {FILTER_TABS.map((tab) => {
            const isActive = activeFilter === tab.key;
            const count = filterCounts[tab.key];
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveFilter(tab.key)}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-slate-900 text-white dark:bg-blue-600 dark:text-white'
                    : 'bg-white text-slate-600 border border-slate-200/90 hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-[#141923] dark:text-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`tabular-nums text-[11px] ${
                    isActive
                      ? 'text-white/75'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Smart Bulk Selection Toolbar (Select All / By Date / Images / Videos / Files + Quick Copy & Delete) */}
        {selectionMode && (
          <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#141923]">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                <span>เลือกแล้ว {selectedIds.size} รายการ</span>
                {selectedIds.size > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedIds(new Set());
                      setSelectedDateKey('');
                    }}
                    className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                  >
                    ล้างที่เลือก
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={selectedIds.size === 0}
                  onClick={handleCopySelected}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>คัดลอกด่วน ({selectedIds.size})</span>
                </button>
                <button
                  type="button"
                  disabled={selectedIds.size === 0}
                  onClick={() => void handleDeleteSelected()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>ลบทิ้งทันที ({selectedIds.size})</span>
                </button>
              </div>
            </div>

            {/* Selection Presets Row */}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSelectAll}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {selectedIds.size === displayedPhotos.length && displayedPhotos.length > 0
                    ? 'ยกเลิกทั้งหมด'
                    : 'เลือกทั้งหมด'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectByMediaType('image')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>เฉพาะรูปภาพ</span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectByMediaType('video')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                <Film className="h-3.5 w-3.5" aria-hidden="true" />
                <span>เฉพาะวิดีโอ</span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectByMediaType('file')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>เฉพาะไฟล์</span>
              </button>

              {/* Select by Creation Date */}
              <label className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200">
                <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                <select
                  aria-label="เลือกตามวันที่สร้าง"
                  value={selectedDateKey}
                  onChange={(e) => handleSelectByDate(e.target.value)}
                  className="bg-transparent text-xs font-medium text-slate-800 focus:outline-none dark:text-slate-100 cursor-pointer"
                >
                  <option value="" className="dark:bg-slate-900">
                    เลือกตามวันที่...
                  </option>
                  {availableDates.map((d) => (
                    <option key={d.dateKey} value={d.dateKey} className="dark:bg-slate-900">
                      {d.label} ({d.count} รายการ)
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>
        )}

        {/* Live AI Auto-Indexing Progress Bar */}
        <IndexingProgressBar
          progress={indexingProgress}
          onDismiss={() =>
            setIndexingProgress({
              total: 0,
              completed: 0,
              failed: 0,
              currentFileName: '',
              active: false,
            })
          }
          onRetryFailed={handleRetryFailed}
        />

        {/* Semantic Search Error Banner */}
        {semanticError && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            <span>{semanticError}</span>
            <button
              type="button"
              onClick={() => setSemanticError(null)}
              aria-label="ปิดข้อความแจ้งเตือน"
              className="shrink-0 p-1 hover:opacity-75 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Grouped Search Details Panel (shows folders, counts, faces & account matches for found items) */}
        {isSearchActive && searchFolderGroups.length > 0 && (
          <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#141923]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-600 dark:text-slate-300 tabular-nums">
                <span className="font-semibold text-slate-900 dark:text-white">
                  กลุ่มรายละเอียดที่ค้นพบ
                </span>
                <span aria-hidden="true">·</span>
                <span>รูปภาพ {searchSummaryStats.images}</span>
                {searchSummaryStats.videos > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>วิดีโอ {searchSummaryStats.videos}</span>
                  </>
                )}
                {searchSummaryStats.files > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>ไฟล์ {searchSummaryStats.files}</span>
                  </>
                )}
                {searchSummaryStats.faces > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>มีใบหน้า {searchSummaryStats.faces}</span>
                  </>
                )}
                {searchSummaryStats.accounts > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>พบข้อมูลบัญชี/สลิป {searchSummaryStats.accounts}</span>
                  </>
                )}
              </div>

              {activeFolderFilter && (
                <button
                  type="button"
                  onClick={() => setActiveFolderFilter(null)}
                  className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400 cursor-pointer"
                >
                  แสดงทุกโฟลเดอร์
                </button>
              )}
            </div>

            <div className="no-scrollbar mt-2.5 flex items-center gap-1.5 overflow-x-auto">
              <button
                type="button"
                onClick={() => setActiveFolderFilter(null)}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  !activeFolderFilter
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                <span>ทุกโฟลเดอร์</span>
              </button>
              {searchFolderGroups.map((fg) => {
                const active = activeFolderFilter === fg.folder;
                return (
                  <button
                    key={fg.folder}
                    type="button"
                    onClick={() => setActiveFolderFilter(active ? null : fg.folder)}
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{fg.folder}</span>
                    <span className="tabular-nums opacity-75">{fg.count}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Active Folder Filter Notice (when browsing without search) */}
        {!isSearchActive && activeFolderFilter && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200">
            <span className="truncate font-medium">
              กำลังแสดงเฉพาะโฟลเดอร์: {activeFolderFilter}
            </span>
            <button
              type="button"
              onClick={() => setActiveFolderFilter(null)}
              className="shrink-0 font-semibold hover:underline cursor-pointer"
            >
              แสดงทั้งหมด
            </button>
          </div>
        )}

        {/* Context Toolbar: Gallery Summary or Search Result Summary */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {isSearchActive ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
              <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                พบ {displayedPhotos.length} รายการที่ตรงกับ “{searchQuery.trim()}”
              </span>
              {aiMatches && aiQuerySnapshot === searchQuery.trim() && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-blue-600 dark:text-blue-400">
                    จัดอันดับด้วย Gemini AI แล้ว
                  </span>
                </>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span>ทั้งหมด {displayedPhotos.length} รายการ</span>
              <span aria-hidden="true">·</span>
              <span>
                สแกน AI แล้ว {photos.filter((p) => p.status === 'indexed').length}/
                {photos.length}
              </span>
            </div>
          )}

          {isSearchActive ? (
            <div className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-0.5 dark:bg-slate-800/80">
              <button
                type="button"
                onClick={() => setSearchViewMode('cards')}
                aria-label="แสดงแบบการ์ดรายละเอียด"
                className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  searchViewMode === 'cards'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <List className="h-3.5 w-3.5" aria-hidden="true" />
                <span>รายละเอียดครบ</span>
              </button>
              <button
                type="button"
                onClick={() => setSearchViewMode('grid')}
                aria-label="แสดงแบบตารางรูปภาพ"
                className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  searchViewMode === 'grid'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                <span>ตาราง</span>
              </button>
            </div>
          ) : (
            photos.length > 0 && (
              <div className="hidden items-center gap-2 text-xs text-slate-500 dark:text-slate-400 sm:flex">
                <span>ลองค้นหา:</span>
                {SAMPLE_QUERIES.map((q, idx) => (
                  <React.Fragment key={q}>
                    {idx > 0 && <span aria-hidden="true">·</span>}
                    <button
                      type="button"
                      onClick={() => handleQueryChange(q)}
                      className="text-slate-700 underline decoration-slate-300 underline-offset-4 transition-colors hover:text-blue-600 hover:decoration-blue-500 dark:text-slate-300 dark:decoration-slate-700 dark:hover:text-blue-400 cursor-pointer"
                    >
                      {q}
                    </button>
                  </React.Fragment>
                ))}
              </div>
            )
          )}
        </div>

        {/* Gallery Grid or Loading / Empty States */}
        {isLoadingGallery ? (
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 sm:gap-2 md:grid-cols-5 lg:grid-cols-6 lg:gap-2.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="aspect-square animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800"
              />
            ))}
          </div>
        ) : displayedPhotos.length > 0 ? (
          <GalleryGrid
            photos={displayedPhotos}
            searchMatches={matchMap}
            isSearchActive={isSearchActive}
            searchViewMode={searchViewMode}
            selectionMode={selectionMode}
            selectedIds={selectedIds}
            onSelectPhoto={(photo) => setLightboxPhotoId(photo.id)}
            onToggleSelectId={handleToggleSelectId}
            onRetryAnalyze={handleReanalyzeOne}
            onCopyText={handleCopyText}
            onFilterByFolder={(folder) => setActiveFolderFilter(folder)}
          />
        ) : (
          <div className="mx-auto mt-8 flex max-w-md flex-col items-center rounded-3xl border border-slate-200 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-[#141923]">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
              {isSearchActive ? (
                <Search className="h-6 w-6" aria-hidden="true" />
              ) : (
                <ImagePlus className="h-6 w-6" aria-hidden="true" />
              )}
            </div>

            <h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-white">
              {isSearchActive
                ? `ไม่พบรายการที่ตรงกับ “${searchQuery.trim()}”`
                : photos.length === 0
                  ? 'ยังไม่มีรูปภาพ วิดีโอ หรือไฟล์ในคลัง'
                  : 'ยังไม่มีรายการในหมวดหมู่นี้'}
            </h2>

            <p className="mt-1.5 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
              {isSearchActive
                ? 'ลองกดปุ่ม “ค้นหาด้วย Gemini AI” เพื่อให้ AI ช่วยค้นหาตามความหมายเชิงลึก หรือลองนำเข้าโฟลเดอร์เพิ่มเติมจากเครื่อง'
                : 'แตะปุ่มเพิ่มไฟล์เพื่อเลือกรูปภาพ วิดีโอ เอกสาร หรือนำเข้าทั้งโฟลเดอร์ ระบบจะสแกน OCR เลขบัญชี ใบหน้า และภาพซ้ำให้อัตโนมัติ'}
            </p>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              {isSearchActive ? (
                <>
                  <button
                    type="button"
                    disabled={isSemanticSearching}
                    onClick={() => void handleRunSemanticSearch()}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    {isSemanticSearching ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className="h-4 w-4" />
                    )}
                    <span>ค้นหาด้วย Gemini AI</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleQueryChange('');
                      setActiveFilter('all');
                      setActiveFolderFilter(null);
                    }}
                    className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                  >
                    ล้างคำค้นหา
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap cursor-pointer"
                  >
                    <Upload className="h-4 w-4" />
                    <span>เลือกรูป / วิดีโอ / ไฟล์</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => folderInputRef.current?.click()}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                  >
                    <FolderInput className="h-4 w-4" />
                    <span>นำเข้าทั้งโฟลเดอร์</span>
                  </button>
                  {photos.length === 0 && (
                    <button
                      type="button"
                      onClick={() => void handleRestoreSamples()}
                      className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                    >
                      โหลดภาพตัวอย่าง
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Drag & Drop Fullscreen Overlay */}
      {isDraggingOver && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-blue-600/15 p-6 backdrop-blur-xs">
          <div className="flex flex-col items-center rounded-3xl border-2 border-dashed border-blue-600 bg-white px-10 py-10 text-center shadow-2xl dark:bg-slate-900">
            <ImagePlus className="h-10 w-10 text-blue-600 dark:text-blue-400" />
            <p className="mt-3 text-base font-semibold text-slate-900 dark:text-white">
              ปล่อยรูปภาพ วิดีโอ หรือไฟล์เพื่อสแกนด้วย AI
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              รองรับหลายไฟล์พร้อมกัน วิเคราะห์ OCR ใบหน้า และภาพซ้ำอัตโนมัติ
            </p>
          </div>
        </div>
      )}

      {/* Floating Action Button (FAB) + Quick Upload Menu */}
      {showUploadMenu && (
        <div
          className="fixed inset-0 z-30 bg-black/25 backdrop-blur-[1px]"
          onClick={() => setShowUploadMenu(false)}
        />
      )}

      <div className="fixed right-5 bottom-5 z-40 flex flex-col items-end gap-2.5 sm:right-7 sm:bottom-7">
        {showUploadMenu && (
          <div className="flex flex-col items-end gap-2">
            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              className="flex min-h-[44px] items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 shadow-xl transition-transform hover:scale-[1.02] dark:border-slate-700 dark:bg-[#141923] dark:text-slate-100 whitespace-nowrap cursor-pointer"
            >
              <FolderInput className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>นำเข้าทั้งโฟลเดอร์ (เก็บชื่อโฟลเดอร์จริง)</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-[44px] items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 shadow-xl transition-transform hover:scale-[1.02] dark:border-slate-700 dark:bg-[#141923] dark:text-slate-100 whitespace-nowrap cursor-pointer"
            >
              <Upload className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>เลือกรูปภาพ / วิดีโอ / ไฟล์เอกสาร</span>
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setShowUploadMenu((prev) => !prev)}
          aria-label="เพิ่มรูปภาพ วิดีโอ ไฟล์ หรือนำเข้าโฟลเดอร์"
          aria-expanded={showUploadMenu}
          className="flex h-14 items-center gap-2 rounded-full bg-blue-600 px-5 text-sm font-semibold text-white shadow-lg shadow-blue-600/30 transition-transform duration-150 hover:bg-blue-700 active:scale-95 cursor-pointer"
        >
          {showUploadMenu ? (
            <X className="h-5 w-5 shrink-0" aria-hidden="true" />
          ) : (
            <ImagePlus className="h-5 w-5 shrink-0" aria-hidden="true" />
          )}
          <span>{showUploadMenu ? 'ปิด' : 'เพิ่มไฟล์'}</span>
        </button>
      </div>

      {/* Duplicate Photo Analyzer Modal */}
      {showDuplicateModal && (
        <DuplicateFinderModal
          groups={duplicateGroups}
          onClose={() => setShowDuplicateModal(false)}
          onDeleteIds={handleDeleteIds}
          onOpenPhoto={(photo) => {
            setShowDuplicateModal(false);
            setLightboxPhotoId(photo.id);
          }}
        />
      )}

      {/* Full-Screen Photo/Video/File Lightbox + AI Inspector */}
      {lightboxIndex !== -1 && (
        <PhotoLightbox
          photos={displayedPhotos}
          currentIndex={lightboxIndex}
          searchMatch={matchMap.get(displayedPhotos[lightboxIndex].id)}
          onClose={() => setLightboxPhotoId(null)}
          onNavigate={(newIdx) => {
            const target = displayedPhotos[newIdx];
            if (target) setLightboxPhotoId(target.id);
          }}
          onDelete={handleDeleteOne}
          onReanalyze={handleReanalyzeOne}
          onSearchTag={(tag) => {
            setActiveFilter('all');
            setActiveFolderFilter(null);
            handleQueryChange(tag);
          }}
          onCopyText={handleCopyText}
        />
      )}

      {/* Offline Status Indicator */}
      <OfflineIndicator />

      {/* Action Confirmation Toast */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-2xl bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-xl dark:bg-white dark:text-slate-900 whitespace-nowrap"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
