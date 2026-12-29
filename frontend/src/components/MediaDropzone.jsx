import React, { useRef, useState } from 'react';
import { UploadCloud, FileImage, FileVideo, X, Shield } from 'lucide-react';
import { formatBytes } from '../api/client';

export default function MediaDropzone({
  kind = 'image',
  file,
  onFileSelect,
  disabled = false,
}) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [err, setErr] = useState('');

  const accept = kind === 'video' ? '.mp4,video/mp4' : '.jpg,.jpeg,.png,image/jpeg,image/png';
  const maxMb = kind === 'video' ? 100 : 15;
  const exts = kind === 'video' ? ['mp4'] : ['jpg', 'jpeg', 'png'];

  const validateAndPick = (candidate) => {
    setErr('');
    if (!candidate) return;
    const ext = candidate.name.split('.').pop()?.toLowerCase() || '';
    if (!exts.includes(ext)) {
      setErr(`Invalid format '.${ext}'. Allowed: ${exts.map((e) => e.toUpperCase()).join(', ')}.`);
      return;
    }
    if (candidate.size > maxMb * 1024 * 1024) {
      setErr(`File exceeds ${maxMb} MB safety limit.`);
      return;
    }
    onFileSelect(candidate);
  };

  return (
    <div className="space-y-2">
      <div
        role="button"
        tabIndex={0}
        onClick={() => !disabled && inputRef.current?.click()}
        onKeyDown={(e) => e.key === 'Enter' && !disabled && inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (disabled) return;
          validateAndPick(e.dataTransfer.files?.[0]);
        }}
        className={`relative rounded-2xl border-2 border-dashed p-8 text-center transition-all cursor-pointer ${
          dragging
            ? 'border-cyanx bg-cyanx/10'
            : file
              ? 'border-emerald-400/50 bg-emerald-500/[0.04]'
              : 'border-white/20 bg-navy-900/40 hover:border-cyanx/50 hover:bg-navy-900/70'
        } ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="hidden"
          onChange={(e) => validateAndPick(e.target.files?.[0])}
        />

        {file ? (
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300">
              {kind === 'video' ? <FileVideo className="w-7 h-7" /> : <FileImage className="w-7 h-7" />}
            </div>
            <div className="text-left min-w-0 max-w-md">
              <div className="text-sm font-semibold text-white truncate">{file.name}</div>
              <div className="text-xs text-slate-400 font-mono mt-0.5">
                {formatBytes(file.size)} • Ready for multi-agent analysis
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onFileSelect(null);
              }}
              className="p-2 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/10"
              aria-label="Remove selected file"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-electric/25 to-cyanx/20 border border-cyanx/30 flex items-center justify-center text-cyanx mb-4">
              <UploadCloud className="w-7 h-7" />
            </div>
            <div className="font-display text-lg font-semibold text-white">
              Drop {kind === 'video' ? 'MP4 video' : 'image file'} here or click to browse
            </div>
            <div className="text-xs text-slate-400 mt-1.5 font-mono">
              Allowed: {exts.map((e) => e.toUpperCase()).join(', ')} • Max {maxMb} MB • Magic-byte validated
            </div>
            <div className="mt-4 inline-flex items-center gap-1.5 text-[11px] text-slate-400 bg-white/5 px-3 py-1 rounded-full">
              <Shield className="w-3.5 h-3.5 text-cyanx" />
              Temporary files auto-deleted immediately after inference
            </div>
          </div>
        )}
      </div>
      {err && <div className="text-xs text-rose-300 font-mono px-1">{err}</div>}
    </div>
  );
}
