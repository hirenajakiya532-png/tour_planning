import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Upload, X, AlertCircle } from 'lucide-react';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api';

export function cleanImageUrlInput(raw: string): string {
  let val = raw.trim();
  if (!val) return '';
  if (val.startsWith('data:image/')) return val;

  // Unwrap Google Images redirect URLs (google.com/imgres?imgurl=...)
  if (/^https?:\/\/(www\.)?google\./i.test(val) && val.includes('imgurl=')) {
    try {
      const parsed = new URL(val);
      const inner = parsed.searchParams.get('imgurl');
      if (inner && /^https?:\/\//i.test(inner)) {
        val = inner;
      }
    } catch {
      // keep raw
    }
  }

  // Auto-prepend https:// when user omits protocol (e.g. share.google/..., images.unsplash.com/...)
  if (!/^https?:\/\//i.test(val) && !val.startsWith('/') && /^[a-z0-9.-]+\.[a-z]{2,}\//i.test(val)) {
    val = `https://${val}`;
  }

  return val;
}

function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.onload = () => {
        const MAX_DIM = 1000;
        let { width, height } = img;
        if (width > MAX_DIM || height > MAX_DIM) {
          if (width >= height) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          } else {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Image compression failed.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        let dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        if (dataUrl.length > 620_000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.55);
        }
        if (dataUrl.length > 680_000) {
          reject(new Error('Image is still too large after compression. Please choose a smaller photo.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

interface ImageInputProps {
  label?: string;
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  compact?: boolean;
}

export function ImageInput({
  label,
  value,
  onChange,
  placeholder = 'Paste any photo URL or click Upload from PC',
  compact = false,
}: ImageInputProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [triedProxy, setTriedProxy] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [compressing, setCompressing] = useState(false);

  const isUploaded = value.startsWith('data:image/');

  useEffect(() => {
    setTriedProxy(false);
    setImgError(false);
  }, [value]);

  const handleUrlChange = (raw: string) => {
    setUploadError('');
    setTriedProxy(false);
    setImgError(false);
    onChange(cleanImageUrlInput(raw));
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError('');
    setTriedProxy(false);
    setImgError(false);

    if (!file.type.startsWith('image/')) {
      setUploadError('Please choose a JPG, PNG, WebP, or GIF image file.');
      return;
    }
    setCompressing(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      onChange(dataUrl);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setCompressing(false);
    }
  };

  const previewSrc =
    isUploaded || !value || !triedProxy
      ? value
      : `${API_BASE}/image-proxy?url=${encodeURIComponent(value)}`;

  return (
    <div className="space-y-2 w-full min-w-0">
      {label && (
        <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
          <ImagePlus className="h-4 w-4 text-sky-500 shrink-0" /> {label}
        </label>
      )}

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          value={isUploaded ? 'Uploaded photo from device ✓' : value}
          readOnly={isUploaded}
          onChange={(e) => handleUrlChange(e.target.value)}
          placeholder={placeholder}
          className={`input-field ${compact ? '!py-2 text-xs' : 'text-sm'} flex-1 min-w-0 ${
            isUploaded ? 'text-emerald-600 font-semibold' : ''
          }`}
        />
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          onChange={handleFile}
        />
        <div className="flex gap-2 shrink-0">
          <button
            type="button"
            disabled={compressing}
            onClick={() => fileRef.current?.click()}
            className="btn-secondary !py-2 !px-3.5 !text-xs flex-1 sm:flex-none whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5 text-sky-500" />
            {compressing ? 'Processing…' : 'Upload from PC'}
          </button>
          {value && (
            <button
              type="button"
              onClick={() => {
                setTriedProxy(false);
                setImgError(false);
                setUploadError('');
                onChange('');
              }}
              className="btn-secondary !py-2 !px-2.5 !text-xs text-rose-500"
              title="Clear photo"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {uploadError && (
        <p className="flex items-center gap-1.5 text-[11px] font-medium text-rose-600">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {uploadError}
        </p>
      )}

      {previewSrc && !imgError && (
        <img
          src={previewSrc}
          alt="Preview"
          className="h-32 w-full max-w-xs rounded-xl object-cover border border-slate-200 dark:border-navy-700"
          onError={() => {
            if (!isUploaded && !triedProxy && /^https?:\/\//i.test(value)) {
              setTriedProxy(true);
            } else {
              setImgError(true);
            }
          }}
        />
      )}

      {value && imgError && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
          Could not fetch a photo from this URL. Try copying a different image URL or click <strong>Upload from PC</strong>.
        </div>
      )}
    </div>
  );
}
