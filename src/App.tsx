import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Cat,
  ChevronsLeftRight,
  Download,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Moon,
  Package,
  Pipette,
  RefreshCw,
  RotateCcw,
  Sun,
  UploadCloud,
  User,
  X,
} from 'lucide-react';
import samplePortraitUrl from './assets/images/sample_portrait_1795889818119.jpg';
import sampleProductUrl from './assets/images/sample_product_1795889818796.jpg';
import sampleAnimalUrl from './assets/images/sample_animal_1795889818420.jpg';

type AppView = 'upload' | 'processing' | 'editor';
type ViewMode = 'split' | 'result' | 'original';
type BgType = 'transparent' | 'solid' | 'gradient' | 'image';

interface GradientDef {
  id: string;
  name: string;
  css: string;
  stops: Array<[number, string]>;
}

interface BackgroundState {
  type: BgType;
  value: string;
  name: string;
  imageUrl: string | null;
  imageEl: HTMLImageElement | null;
}

interface AccountState {
  loading: boolean;
  configured: boolean;
  invalidKey: boolean;
  credits: {
    total: number;
    subscription: number;
    payg: number;
    freeCalls: number;
  } | null;
  error?: string;
}

interface SampleItem {
  id: string;
  title: string;
  subtitle: string;
  fileName: string;
  url: string;
  alt: string;
  fallbackIcon: 'user' | 'package' | 'cat';
}

const MAX_FILE_SIZE_BYTES = 12 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const SOLID_SWATCHES = [
  { name: 'White', value: '#FFFFFF', className: 'bg-white border-zinc-300 dark:border-zinc-700' },
  { name: 'Black', value: '#09090B', className: 'bg-zinc-950 border-zinc-300 dark:border-zinc-700' },
  { name: 'Red', value: '#DC2626', className: 'bg-red-600 border-red-700/30' },
  { name: 'Blue', value: '#2563EB', className: 'bg-blue-600 border-blue-700/30' },
  { name: 'Yellow', value: '#FACC15', className: 'bg-yellow-400 border-yellow-500/40' },
];

const GRADIENTS: GradientDef[] = [
  {
    id: 'studio-mist',
    name: 'Studio Mist',
    css: 'linear-gradient(135deg, #f8fafc 0%, #cbd5e1 100%)',
    stops: [
      [0, '#f8fafc'],
      [1, '#cbd5e1'],
    ],
  },
  {
    id: 'cobalt-dusk',
    name: 'Cobalt Dusk',
    css: 'linear-gradient(135deg, #0f172a 0%, #1d4ed8 100%)',
    stops: [
      [0, '#0f172a'],
      [1, '#1d4ed8'],
    ],
  },
  {
    id: 'warm-horizon',
    name: 'Warm Horizon',
    css: 'linear-gradient(135deg, #fb7185 0%, #fbbf24 100%)',
    stops: [
      [0, '#fb7185'],
      [1, '#fbbf24'],
    ],
  },
  {
    id: 'sage-mint',
    name: 'Sage Mint',
    css: 'linear-gradient(135deg, #0f766e 0%, #6ee7b7 100%)',
    stops: [
      [0, '#0f766e'],
      [1, '#6ee7b7'],
    ],
  },
  {
    id: 'obsidian-slate',
    name: 'Obsidian Slate',
    css: 'linear-gradient(135deg, #18181b 0%, #52525b 100%)',
    stops: [
      [0, '#18181b'],
      [1, '#52525b'],
    ],
  },
];

const SAMPLES: SampleItem[] = [
  {
    id: 'portrait',
    title: 'Editorial Portrait',
    subtitle: 'Fine hair & shoulder edges',
    fileName: 'studio-portrait.jpg',
    url: samplePortraitUrl,
    alt: 'Editorial studio portrait of a woman in a tailored blazer',
    fallbackIcon: 'user',
  },
  {
    id: 'product',
    title: 'Coffee Carafe',
    subtitle: 'Glass & ceramic product shot',
    fileName: 'coffee-carafe.jpg',
    url: sampleProductUrl,
    alt: 'Matte ceramic pour-over coffee dripper on marble counter',
    fallbackIcon: 'package',
  },
  {
    id: 'animal',
    title: 'Tabby Cat',
    subtitle: 'Fur texture & whiskers',
    fileName: 'tabby-cat.jpg',
    url: sampleAnimalUrl,
    alt: 'Ginger tabby cat sitting on a garden stone ledge',
    fallbackIcon: 'cat',
  },
];

function sanitizeBaseName(name: string): string {
  return (name || 'image').replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '-');
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image in browser.'));
    img.src = src;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  canvasW: number,
  canvasH: number
): void {
  const imgRatio = img.naturalWidth / img.naturalHeight;
  const canvasRatio = canvasW / canvasH;
  let drawW: number;
  let drawH: number;
  let offsetX: number;
  let offsetY: number;

  if (imgRatio > canvasRatio) {
    drawH = canvasH;
    drawW = canvasH * imgRatio;
    offsetX = (canvasW - drawW) / 2;
    offsetY = 0;
  } else {
    drawW = canvasW;
    drawH = canvasW / imgRatio;
    offsetX = 0;
    offsetY = (canvasH - drawH) / 2;
  }
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
}

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    return document.documentElement.classList.contains('dark');
  });

  const [view, setView] = useState<AppView>('upload');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const [account, setAccount] = useState<AccountState>({
    loading: true,
    configured: false,
    invalidKey: false,
    credits: null,
  });

  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [resultImageEl, setResultImageEl] = useState<HTMLImageElement | null>(null);
  const [fileBaseName, setFileBaseName] = useState('image');
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [processSeconds, setProcessSeconds] = useState<string | null>(null);
  const [creditsCharged, setCreditsCharged] = useState<string | null>(null);
  const [processingStatus, setProcessingStatus] = useState('Uploading image to remove.bg…');

  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [sliderPos, setSliderPos] = useState(50);
  const [customColor, setCustomColor] = useState('#3B82F6');
  const [customBgFileName, setCustomBgFileName] = useState<string | null>(null);
  const [bg, setBg] = useState<BackgroundState>({
    type: 'transparent',
    value: '',
    name: 'Transparent',
    imageUrl: null,
    imageEl: null,
  });

  const [failedSamples, setFailedSamples] = useState<Record<string, boolean>>({});

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const customBgInputRef = useRef<HTMLInputElement | null>(null);
  const compareFrameRef = useRef<HTMLDivElement | null>(null);
  const isDraggingSliderRef = useRef(false);
  const isProcessingRef = useRef(false);

  const originalUrlRef = useRef<string | null>(null);
  const resultUrlRef = useRef<string | null>(null);
  const bgImageUrlRef = useRef<string | null>(null);

  useEffect(() => {
    originalUrlRef.current = originalUrl;
  }, [originalUrl]);

  useEffect(() => {
    resultUrlRef.current = resultUrl;
  }, [resultUrl]);

  useEffect(() => {
    bgImageUrlRef.current = bg.imageUrl;
  }, [bg.imageUrl]);

  useEffect(() => {
    return () => {
      if (originalUrlRef.current?.startsWith('blob:')) URL.revokeObjectURL(originalUrlRef.current);
      if (resultUrlRef.current?.startsWith('blob:')) URL.revokeObjectURL(resultUrlRef.current);
      if (bgImageUrlRef.current?.startsWith('blob:')) URL.revokeObjectURL(bgImageUrlRef.current);
    };
  }, []);

  const fetchAccountCredits = useCallback(async () => {
    setAccount((prev) => ({ ...prev, loading: true }));
    try {
      const res = await fetch('/api/account');
      const data = (await res.json()) as {
        configured?: boolean;
        invalidKey?: boolean;
        credits?: AccountState['credits'];
        error?: string;
      };
      setAccount({
        loading: false,
        configured: Boolean(data.configured),
        invalidKey: Boolean(data.invalidKey),
        credits: data.credits ?? null,
        error: data.error,
      });
    } catch {
      setAccount({
        loading: false,
        configured: false,
        invalidKey: false,
        credits: null,
        error: 'Unable to check API credits.',
      });
    }
  }, []);

  useEffect(() => {
    void fetchAccountCredits();
  }, [fetchAccountCredits]);

  const toggleTheme = () => {
    const nextDark = !isDark;
    document.documentElement.classList.toggle('dark', nextDark);
    try {
      localStorage.setItem('clearcut-theme', nextDark ? 'dark' : 'light');
    } catch {
      // ignore storage failure
    }
    setIsDark(nextDark);
  };

  const cleanupResultUrls = () => {
    if (originalUrlRef.current?.startsWith('blob:')) URL.revokeObjectURL(originalUrlRef.current);
    if (resultUrlRef.current?.startsWith('blob:')) URL.revokeObjectURL(resultUrlRef.current);
    setOriginalUrl(null);
    setResultUrl(null);
    setResultImageEl(null);
  };

  const processFileOrBlob = useCallback(
    async (fileOrBlob: Blob, displayName: string) => {
      if (isProcessingRef.current) return;
      setErrorMsg(null);

      if (fileOrBlob.type && !ALLOWED_TYPES.has(fileOrBlob.type)) {
        setErrorMsg('Unsupported image format. Please choose a JPG, PNG, or WEBP image.');
        return;
      }

      if (fileOrBlob.size > MAX_FILE_SIZE_BYTES) {
        setErrorMsg('File exceeds the 12 MB size limit. Please choose a smaller image.');
        return;
      }

      isProcessingRef.current = true;
      cleanupResultUrls();

      const previewObjectUrl = URL.createObjectURL(fileOrBlob);
      setOriginalUrl(previewObjectUrl);
      setFileBaseName(sanitizeBaseName(displayName));
      setProcessingStatus('Uploading image to remove.bg…');
      setView('processing');

      const startedAt = performance.now();

      try {
        const formData = new FormData();
        formData.append('image_file', fileOrBlob, displayName);

        const response = await fetch('/api/remove-bg', {
          method: 'POST',
          body: formData,
        });

        if (!response.ok) {
          let message = `Request failed (${response.status}).`;
          try {
            const errJson = (await response.json()) as { error?: string };
            if (errJson.error) message = errJson.error;
          } catch {
            // fallback message
          }
          throw new Error(message);
        }

        setProcessingStatus('Receiving transparent PNG cutout…');
        const resultBlob = await response.blob();
        const outputObjectUrl = URL.createObjectURL(resultBlob);

        const [decodedResult] = await Promise.all([
          loadImageElement(outputObjectUrl),
          loadImageElement(previewObjectUrl),
        ]);

        const chargedHeader = response.headers.get('X-Credits-Charged');
        const elapsed = ((performance.now() - startedAt) / 1000).toFixed(1);

        setResultUrl(outputObjectUrl);
        setResultImageEl(decodedResult);
        setDimensions({
          width: decodedResult.naturalWidth,
          height: decodedResult.naturalHeight,
        });
        setProcessSeconds(elapsed);
        setCreditsCharged(chargedHeader);
        setSliderPos(50);
        setViewMode('split');
        setView('editor');

        // Refresh remaining account credits after a cutout
        void fetchAccountCredits();
      } catch (err) {
        cleanupResultUrls();
        setView('upload');
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to process this image right now.'
        );
      } finally {
        isProcessingRef.current = false;
      }
    },
    [fetchAccountCredits]
  );

  const handleSampleClick = async (sample: SampleItem) => {
    if (isProcessingRef.current) return;
    setErrorMsg(null);
    try {
      const res = await fetch(sample.url);
      if (!res.ok) throw new Error('Could not load sample image.');
      const blob = await res.blob();
      await processFileOrBlob(blob, sample.fileName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load sample image.');
    }
  };

  // Global clipboard paste support (Ctrl+V / Cmd+V)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isProcessingRef.current) return;
      const items = e.clipboardData?.items;
      if (!items) return;

      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const pastedFile = item.getAsFile();
          if (pastedFile) {
            e.preventDefault();
            void processFileOrBlob(pastedFile, 'pasted-image.png');
            return;
          }
        }
      }
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [processFileOrBlob]);

  // Interactive comparison slider pointer handlers
  const updateSliderFromClientX = useCallback((clientX: number) => {
    const frame = compareFrameRef.current;
    if (!frame) return;
    const rect = frame.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSliderPos(Math.max(0, Math.min(100, pct)));
  }, []);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (!isDraggingSliderRef.current) return;
      updateSliderFromClientX(e.clientX);
    };
    const onPointerUp = () => {
      isDraggingSliderRef.current = false;
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [updateSliderFromClientX]);

  const handleSliderKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (viewMode !== 'split') return;
    const step = e.shiftKey ? 10 : 2;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setSliderPos((prev) => Math.max(0, prev - step));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setSliderPos((prev) => Math.min(100, prev + step));
    }
  };

  const handleCustomBgUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!ALLOWED_TYPES.has(file.type)) {
      setErrorMsg('Custom background must be a JPG, PNG, or WEBP image.');
      return;
    }

    try {
      if (bg.imageUrl?.startsWith('blob:')) URL.revokeObjectURL(bg.imageUrl);
      const url = URL.createObjectURL(file);
      const imgEl = await loadImageElement(url);
      setCustomBgFileName(file.name);
      setBg({
        type: 'image',
        value: '',
        name: file.name.slice(0, 18),
        imageUrl: url,
        imageEl: imgEl,
      });
      if (viewMode === 'original') setViewMode('split');
    } catch {
      setErrorMsg('Could not decode the selected background photo.');
    }
  };

  const clearCustomBackground = () => {
    if (bg.imageUrl?.startsWith('blob:')) URL.revokeObjectURL(bg.imageUrl);
    setCustomBgFileName(null);
    setBg({
      type: 'transparent',
      value: '',
      name: 'Transparent',
      imageUrl: null,
      imageEl: null,
    });
  };

  const handleDownloadPng = () => {
    if (!resultImageEl || !dimensions.width || !dimensions.height) return;

    const canvas = document.createElement('canvas');
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (bg.type === 'solid') {
      ctx.fillStyle = bg.value;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else if (bg.type === 'gradient') {
      const gradDef = GRADIENTS.find((g) => g.id === bg.value);
      if (gradDef) {
        const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
        gradDef.stops.forEach(([offset, color]) => grad.addColorStop(offset, color));
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
    } else if (bg.type === 'image' && bg.imageEl) {
      drawCoverImage(ctx, bg.imageEl, canvas.width, canvas.height);
    }

    ctx.drawImage(resultImageEl, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `${fileBaseName}-cutout.png`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      },
      'image/png',
      1.0
    );
  };

  const handleReset = () => {
    if (isProcessingRef.current) return;
    setErrorMsg(null);
    cleanupResultUrls();
    clearCustomBackground();
    setProcessSeconds(null);
    setCreditsCharged(null);
    setView('upload');
  };

  const getBackdropStyle = (): React.CSSProperties => {
    if (bg.type === 'solid') return { background: bg.value };
    if (bg.type === 'gradient') {
      const grad = GRADIENTS.find((g) => g.id === bg.value);
      return grad ? { background: grad.css } : {};
    }
    if (bg.type === 'image' && bg.imageUrl) {
      return {
        backgroundImage: `url("${bg.imageUrl}")`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      };
    }
    return {};
  };

  const creditsSummaryText = (() => {
    if (account.loading) return 'Checking credits…';
    if (!account.configured) return 'API key unset';
    if (account.invalidKey) return 'Invalid API key';
    if (account.credits) {
      const total = account.credits.total;
      const free = account.credits.freeCalls;
      if (total > 0) return `${total.toLocaleString()} credits`;
      if (free > 0) return `${free.toLocaleString()} free calls`;
      return '0 credits';
    }
    return 'Credits unavailable';
  })();

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Bar: Strict 3-Zone Contract */}
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 dark:border-zinc-800/80 bg-zinc-50/90 dark:bg-zinc-950/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element wordmark */}
          <a
            href="#studio"
            onClick={(e) => {
              if (view !== 'upload') {
                e.preventDefault();
                handleReset();
              }
            }}
            className="font-display text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-md"
          >
            ClearCut
          </a>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-600 dark:text-zinc-400"
          >
            <a
              href="#studio"
              className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
            >
              Studio
            </a>
            <a
              href="#samples"
              className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
            >
              Samples
            </a>
            <a
              href="#architecture"
              className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
            >
              API Proxy
            </a>
          </nav>

          {/* Zone 3: Account Credits Readout + Theme Toggle */}
          <div className="flex items-center gap-4 shrink-0">
            <div className="hidden sm:flex items-center gap-1.5 text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-400 whitespace-nowrap shrink-0">
              <span>{creditsSummaryText}</span>
              <button
                type="button"
                onClick={() => void fetchAccountCredits()}
                aria-label="Refresh remove.bg API credits"
                title="Refresh API credits"
                className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${account.loading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              aria-pressed={isDark}
              className="inline-flex items-center gap-2 px-3 py-2 min-h-[40px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              <span>{isDark ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </div>
      </header>

      <main id="studio" className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
        {/* Intro Header (Upload State) */}
        {view === 'upload' && (
          <section className="max-w-2xl mx-auto text-center mb-10">
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-3 tracking-wide">
              remove.bg REST API · Secure Server Proxy · Up to 12 MB PNG, JPG, WEBP
            </p>
            <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 leading-[1.12] [text-wrap:balance]">
              Precision background removal via remove.bg.
            </h1>
            <p className="mt-4 text-base text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Upload, drop, or paste any photo. Your backend proxy authenticates with remove.bg securely, then lets you compare cutouts, customize backdrops, and export PNGs.
            </p>
          </section>
        )}

        {/* API Key Setup Notice if REMOVE_BG_API_KEY is missing */}
        {!account.loading && !account.configured && view === 'upload' && (
          <div className="max-w-4xl mx-auto mb-6 rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-amber-950 dark:text-amber-200">
                  REMOVE_BG_API_KEY not configured on server
                </p>
                <p className="text-xs text-amber-800 dark:text-amber-300/90 mt-0.5">
                  Set <code className="font-mono">REMOVE_BG_API_KEY</code> in your server environment or Secrets panel to enable live <code className="font-mono">/api/remove-bg</code> processing.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void fetchAccountCredits()}
              className="px-3.5 py-2 min-h-[38px] rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-zinc-900 text-xs font-medium text-amber-900 dark:text-amber-200 hover:bg-amber-100/70 dark:hover:bg-amber-900/40 transition-colors whitespace-nowrap shrink-0"
            >
              Recheck Key
            </button>
          </div>
        )}

        {/* Inline Error Banner */}
        {errorMsg && (
          <div
            role="alert"
            className="max-w-4xl mx-auto mb-6 rounded-2xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-5 py-4 flex items-start justify-between gap-4"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-red-900 dark:text-red-200">
                  Unable to process image
                </p>
                <p className="text-sm text-red-700 dark:text-red-300 mt-0.5">{errorMsg}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              aria-label="Dismiss error"
              className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* STATE 1: Upload Zone & Sample Images */}
        {view === 'upload' && (
          <section className="max-w-4xl mx-auto space-y-10">
            <div
              role="button"
              tabIndex={0}
              aria-label="Upload an image by clicking, dragging and dropping, or pasting from clipboard"
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragEnter={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDraggingOver(true);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDraggingOver(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDraggingOver(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDraggingOver(false);
                const dropped = e.dataTransfer?.files?.[0];
                if (dropped) void processFileOrBlob(dropped, dropped.name);
              }}
              className={`group relative rounded-2xl border-2 border-dashed p-8 sm:p-14 text-center cursor-pointer transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shadow-sm ${
                isDraggingOver
                  ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/25'
                  : 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900/70 hover:border-blue-500 dark:hover:border-blue-500 hover:bg-blue-50/30 dark:hover:bg-blue-950/10'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  e.target.value = '';
                  if (chosen) void processFileOrBlob(chosen, chosen.name);
                }}
                className="sr-only"
              />

              <div className="mx-auto w-14 h-14 rounded-2xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-zinc-700 dark:text-zinc-200 group-hover:bg-blue-600 group-hover:text-white group-hover:border-blue-600 transition-colors duration-200">
                <UploadCloud className="w-6 h-6" />
              </div>

              <h2 className="mt-5 font-display text-xl font-semibold text-zinc-900 dark:text-zinc-50">
                Drop an image here, or browse files
              </h2>
              <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
                JPG, PNG, and WEBP up to 12 MB · Paste anywhere with{' '}
                <kbd className="px-1.5 py-0.5 text-xs font-mono bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded text-zinc-700 dark:text-zinc-300">
                  Ctrl
                </kbd>{' '}
                +{' '}
                <kbd className="px-1.5 py-0.5 text-xs font-mono bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded text-zinc-700 dark:text-zinc-300">
                  V
                </kbd>
              </p>

              <div className="mt-6">
                <span className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium shadow-sm transition-colors whitespace-nowrap">
                  <ImagePlus className="w-4 h-4" />
                  Choose Image
                </span>
              </div>
            </div>

            {/* Clickable Sample Images */}
            <div id="samples" className="pt-2">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
                <h3 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Quick test samples
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Portrait · Product · Animal
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {SAMPLES.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => void handleSampleClick(sample)}
                    className="group text-left rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden hover:border-blue-500 dark:hover:border-blue-500 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shadow-sm"
                  >
                    <div className="aspect-[4/3] w-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden relative">
                      {!failedSamples[sample.id] ? (
                        <img
                          src={sample.url}
                          alt={sample.alt}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedSamples((prev) => ({ ...prev, [sample.id]: true }))
                          }
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                        />
                      ) : (
                        <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-zinc-400 bg-zinc-100 dark:bg-zinc-800">
                          {sample.fallbackIcon === 'user' && <User className="w-6 h-6 mb-1.5" />}
                          {sample.fallbackIcon === 'package' && (
                            <Package className="w-6 h-6 mb-1.5" />
                          )}
                          {sample.fallbackIcon === 'cat' && <Cat className="w-6 h-6 mb-1.5" />}
                          <span className="text-xs font-medium">{sample.title}</span>
                        </div>
                      )}
                    </div>
                    <div className="px-4 py-3 flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                          {sample.title}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          {sample.subtitle}
                        </p>
                      </div>
                      <ArrowUpRight className="w-4 h-4 text-zinc-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors shrink-0" />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* STATE 2: API Request Loading View */}
        {view === 'processing' && (
          <section className="max-w-3xl mx-auto">
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 sm:p-8 shadow-sm">
              <div className="relative aspect-[16/10] w-full rounded-xl overflow-hidden bg-zinc-100 dark:bg-zinc-950 flex items-center justify-center">
                {originalUrl && (
                  <img
                    src={originalUrl}
                    alt="Uploaded photo being processed"
                    className="max-w-full max-h-full object-contain opacity-45 blur-[2px]"
                  />
                )}
                <div className="absolute inset-0 bg-zinc-950/35 backdrop-blur-[2px] flex flex-col items-center justify-center px-6 text-center">
                  <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-zinc-900/90 text-white p-6 shadow-xl">
                    <div className="flex items-center justify-center mb-4">
                      <div className="w-10 h-10 rounded-xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center">
                        <Loader2 className="w-5 h-5 text-blue-400 animate-spin" />
                      </div>
                    </div>
                    <p className="font-display text-sm font-semibold text-white">
                      {processingStatus}
                    </p>
                    <p className="text-xs text-zinc-400 mt-1">
                      Proxying request securely through Express backend
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* STATE 3: Workspace Editor View */}
        {view === 'editor' && (
          <section>
            {/* Workspace Utility Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 mb-6 border-b border-zinc-200 dark:border-zinc-800">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-50 truncate max-w-[260px] sm:max-w-xs">
                  {fileBaseName}-cutout.png
                </h2>
                <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                  {dimensions.width} × {dimensions.height} px
                </span>
                {processSeconds && (
                  <>
                    <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                      ·
                    </span>
                    <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                      {processSeconds}s
                    </span>
                  </>
                )}
                {creditsCharged && (
                  <>
                    <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                      ·
                    </span>
                    <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                      {creditsCharged} credit charged
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-3 flex-wrap">
                <div
                  role="group"
                  aria-label="Preview mode"
                  className="inline-flex items-center p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
                >
                  {(
                    [
                      ['split', 'Split Compare'],
                      ['result', 'Result'],
                      ['original', 'Original'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setViewMode(mode)}
                      className={`px-3 py-1.5 min-h-[34px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        viewMode === mode
                          ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-sm'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <RotateCcw className="w-4 h-4" />
                  New Image
                </button>
              </div>
            </div>

            {/* Two-Column Studio Workspace */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left: Comparison Canvas Stage */}
              <div className="lg:col-span-8">
                <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 sm:p-4 shadow-sm">
                  <div className="relative w-full overflow-hidden rounded-xl bg-zinc-100 dark:bg-zinc-950 select-none touch-none flex items-center justify-center min-h-[300px] sm:min-h-[460px] max-h-[640px]">
                    <div
                      ref={compareFrameRef}
                      onPointerDown={(e) => {
                        if (viewMode !== 'split') return;
                        isDraggingSliderRef.current = true;
                        e.currentTarget.setPointerCapture(e.pointerId);
                        updateSliderFromClientX(e.clientX);
                      }}
                      className="relative max-w-full max-h-[600px] overflow-hidden checkerboard-bg rounded-lg shadow-sm"
                    >
                      {/* Active Background Layer */}
                      <div
                        className="absolute inset-0 pointer-events-none"
                        style={getBackdropStyle()}
                      />

                      {/* Result Cutout */}
                      {resultUrl && (
                        <img
                          src={resultUrl}
                          alt="Background removed cutout"
                          draggable={false}
                          className="relative block max-w-full max-h-[600px] w-auto h-auto object-contain select-none pointer-events-none"
                        />
                      )}

                      {/* Clipped Original Overlay */}
                      {originalUrl && viewMode !== 'result' && (
                        <div
                          className="absolute inset-0 overflow-hidden pointer-events-none"
                          style={{
                            clipPath:
                              viewMode === 'original'
                                ? 'inset(0 0 0 0)'
                                : `inset(0 ${100 - sliderPos}% 0 0)`,
                          }}
                        >
                          <img
                            src={originalUrl}
                            alt="Original uploaded image"
                            draggable={false}
                            className="w-full h-full object-contain select-none pointer-events-none"
                          />
                        </div>
                      )}

                      {/* Draggable Split Divider */}
                      {viewMode === 'split' && (
                        <div
                          role="slider"
                          tabIndex={0}
                          aria-label="Before and after comparison slider"
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={Math.round(sliderPos)}
                          onKeyDown={handleSliderKeyDown}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            isDraggingSliderRef.current = true;
                            e.currentTarget.setPointerCapture(e.pointerId);
                            updateSliderFromClientX(e.clientX);
                          }}
                          className="absolute inset-y-0 z-20 -translate-x-1/2 cursor-ew-resize group focus-visible:outline-none"
                          style={{ left: `${sliderPos}%` }}
                        >
                          <div className="w-0.5 h-full bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.18)] mx-auto" />
                          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white dark:bg-zinc-900 border-2 border-blue-600 shadow-lg flex items-center justify-center text-blue-600 dark:text-blue-400 group-hover:scale-105 group-focus-visible:ring-4 group-focus-visible:ring-blue-500/30 transition-transform duration-150">
                            <ChevronsLeftRight className="w-4 h-4" />
                          </div>
                        </div>
                      )}
                    </div>

                    {viewMode !== 'result' && (
                      <span className="pointer-events-none absolute top-3 left-3 z-10 px-2.5 py-1 rounded-lg bg-zinc-950/65 backdrop-blur-sm text-[11px] font-medium text-white">
                        Original
                      </span>
                    )}
                    {viewMode !== 'original' && (
                      <span className="pointer-events-none absolute top-3 right-3 z-10 px-2.5 py-1 rounded-lg bg-zinc-950/65 backdrop-blur-sm text-[11px] font-medium text-white">
                        Cutout
                      </span>
                    )}
                  </div>

                  <div className="mt-3 px-1 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                    <span>Drag the divider or use left/right arrow keys to inspect edges</span>
                    <span className="font-mono tabular-nums">
                      {viewMode === 'split'
                        ? `${Math.round(sliderPos)}% Split`
                        : viewMode === 'result'
                          ? 'Cutout Preview'
                          : 'Original Photo'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Right: Background Studio & Canvas Export */}
              <aside className="lg:col-span-4 space-y-5">
                <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6 shadow-sm space-y-6">
                  <div>
                    <h3 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-50">
                      Background Studio
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                      Preview and composite onto your final HD PNG
                    </p>
                  </div>

                  {/* Transparent & Solid Swatches */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Transparent &amp; Solid Colors
                      </span>
                      <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                        {bg.name}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        title="Transparent background"
                        aria-label="Transparent background"
                        onClick={() => {
                          setBg((prev) => ({
                            ...prev,
                            type: 'transparent',
                            value: '',
                            name: 'Transparent',
                          }));
                          if (viewMode === 'original') setViewMode('split');
                        }}
                        className={`w-10 h-10 rounded-xl checkerboard-mini border border-zinc-300 dark:border-zinc-700 transition-transform hover:scale-105 focus-visible:outline-none ${
                          bg.type === 'transparent'
                            ? 'ring-2 ring-blue-600 ring-offset-2 ring-offset-white dark:ring-offset-zinc-900'
                            : ''
                        }`}
                      />

                      {SOLID_SWATCHES.map((swatch) => {
                        const isActive = bg.type === 'solid' && bg.value === swatch.value;
                        return (
                          <button
                            key={swatch.value}
                            type="button"
                            title={`${swatch.name} (${swatch.value})`}
                            aria-label={`${swatch.name} background`}
                            onClick={() => {
                              setBg((prev) => ({
                                ...prev,
                                type: 'solid',
                                value: swatch.value,
                                name: swatch.name,
                              }));
                              if (viewMode === 'original') setViewMode('split');
                            }}
                            className={`w-10 h-10 rounded-xl border transition-transform hover:scale-105 focus-visible:outline-none ${swatch.className} ${
                              isActive
                                ? 'ring-2 ring-blue-600 ring-offset-2 ring-offset-white dark:ring-offset-zinc-900'
                                : ''
                            }`}
                          />
                        );
                      })}

                      <label
                        title="Pick custom color"
                        className="relative w-10 h-10 rounded-xl border border-zinc-300 dark:border-zinc-700 overflow-hidden cursor-pointer flex items-center justify-center bg-gradient-to-br from-rose-400 via-amber-300 to-sky-500 hover:scale-105 transition-transform focus-within:ring-2 focus-within:ring-blue-600"
                      >
                        <input
                          type="color"
                          value={customColor}
                          aria-label="Custom background color picker"
                          onChange={(e) => {
                            const hex = e.target.value;
                            setCustomColor(hex);
                            setBg((prev) => ({
                              ...prev,
                              type: 'solid',
                              value: hex,
                              name: hex.toUpperCase(),
                            }));
                            if (viewMode === 'original') setViewMode('split');
                          }}
                          className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                        />
                        <span className="w-5 h-5 rounded-full bg-white/90 dark:bg-zinc-900/90 flex items-center justify-center shadow-sm pointer-events-none">
                          <Pipette className="w-3 h-3 text-zinc-800 dark:text-zinc-200" />
                        </span>
                      </label>
                    </div>
                  </div>

                  <hr className="border-zinc-200/80 dark:border-zinc-800/80" />

                  {/* Preset Gradients */}
                  <div className="space-y-3">
                    <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Preset Gradients
                    </span>
                    <div className="grid grid-cols-5 gap-2.5">
                      {GRADIENTS.map((grad) => {
                        const isActive = bg.type === 'gradient' && bg.value === grad.id;
                        return (
                          <button
                            key={grad.id}
                            type="button"
                            title={grad.name}
                            aria-label={`${grad.name} gradient`}
                            onClick={() => {
                              setBg((prev) => ({
                                ...prev,
                                type: 'gradient',
                                value: grad.id,
                                name: grad.name,
                              }));
                              if (viewMode === 'original') setViewMode('split');
                            }}
                            style={{ background: grad.css }}
                            className={`h-10 rounded-xl border border-zinc-200 dark:border-zinc-700 transition-transform hover:scale-105 focus-visible:outline-none ${
                              isActive
                                ? 'ring-2 ring-blue-600 ring-offset-2 ring-offset-white dark:ring-offset-zinc-900'
                                : ''
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>

                  <hr className="border-zinc-200/80 dark:border-zinc-800/80" />

                  {/* Custom Background Image */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Custom Background Photo
                      </span>
                      {customBgFileName && (
                        <button
                          type="button"
                          onClick={clearCustomBackground}
                          className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          Clear photo
                        </button>
                      )}
                    </div>

                    <label className="flex items-center justify-center gap-2 w-full px-4 py-2.5 min-h-[42px] rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/60 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer transition-colors">
                      <ImageIcon className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
                      <span className="truncate">
                        {customBgFileName || 'Upload Background Image'}
                      </span>
                      <input
                        ref={customBgInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => void handleCustomBgUpload(e)}
                        className="sr-only"
                      />
                    </label>
                  </div>

                  <hr className="border-zinc-200/80 dark:border-zinc-800/80" />

                  {/* Download Button */}
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={handleDownloadPng}
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white text-sm font-semibold shadow-sm transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-900"
                    >
                      <Download className="w-4 h-4" />
                      <span>Download PNG</span>
                    </button>
                    <p className="text-[11px] text-center text-zinc-500 dark:text-zinc-400">
                      Composites selected backdrop onto HTML5 canvas at full cutout resolution
                    </p>
                  </div>
                </div>
              </aside>
            </div>
          </section>
        )}

        {/* Architecture & Security Overview */}
        <section
          id="architecture"
          className="mt-20 pt-14 border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-1 md:grid-cols-3 gap-8"
        >
          <div>
            <p className="text-xs font-mono tabular-nums text-zinc-400 dark:text-zinc-500 mb-2">
              01
            </p>
            <h3 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Server-side API key proxy
            </h3>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Uploads stream to <code className="font-mono text-xs">/api/remove-bg</code> via Express and Multer, keeping <code className="font-mono text-xs">REMOVE_BG_API_KEY</code> strictly on the server.
            </p>
          </div>

          <div>
            <p className="text-xs font-mono tabular-nums text-zinc-400 dark:text-zinc-500 mb-2">
              02
            </p>
            <h3 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Live credit telemetry
            </h3>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Queries <code className="font-mono text-xs">/api/account</code> to surface your remaining subscription, pay-as-you-go, and free monthly API calls right in the header.
            </p>
          </div>

          <div>
            <p className="text-xs font-mono tabular-nums text-zinc-400 dark:text-zinc-500 mb-2">
              03
            </p>
            <h3 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Canvas backdrop compositing
            </h3>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Compare original vs cutout with the split slider, preview transparent, solid, gradient, or custom photo backdrops, and export full-resolution PNGs.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-zinc-200 dark:border-zinc-800 mt-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500 dark:text-zinc-400">
          <p>ClearCut · Full-stack studio powered by remove.bg REST API</p>
          <p>Express proxy · Multer memory validation · HTML5 Canvas export</p>
        </div>
      </footer>
    </div>
  );
}
