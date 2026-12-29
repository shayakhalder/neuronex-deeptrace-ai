import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ScanEye, Play, ShieldAlert } from 'lucide-react';
import MediaDropzone from '../components/MediaDropzone';
import ScanningOverlay from '../components/ScanningOverlay';
import { api } from '../api/client';

export default function ImageLabPage() {
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [demos, setDemos] = useState([]);
  const navigate = useNavigate();

  useEffect(() => {
    api.listDemos()
      .then((d) => setDemos((d.demos || []).filter((x) => x.media_type === 'image')))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const handleAnalyze = async () => {
    if (!file) return;
    setError('');
    setRunning(true);
    try {
      const res = await api.analyzeImage(file);
      navigate(`/results/${res.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setRunning(false);
    }
  };

  const runDemo = async (demoId, demoPreview) => {
    setError('');
    setPreviewUrl(demoPreview);
    setRunning(true);
    try {
      const res = await api.runDemo(demoId);
      navigate(`/results/${res.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="lab-label mb-1">COMPUTER VISION &amp; ViT GRAD-CAM</div>
        <h1 className="font-display text-3xl font-bold text-white">Image Detection Lab</h1>
        <p className="text-sm text-slate-400 mt-1">
          Upload a JPG, JPEG, or PNG image for OpenCV YuNet face localization, EXIF/ELA/FFT forensics, ViT deepfake classification, and Grad-CAM attribution.
        </p>
      </div>

      {running ? (
        <ScanningOverlay title="Analysing Image with 5 Specialized Agents" previewUrl={previewUrl} />
      ) : (
        <div className="glass-card rounded-2xl p-6 space-y-5">
          <MediaDropzone kind="image" file={file} onFileSelect={setFile} disabled={running} />

          {previewUrl && (
            <div className="flex justify-center rounded-xl bg-black/50 border border-white/10 p-3">
              <img src={previewUrl} alt="Upload preview" className="max-h-72 object-contain rounded-lg" />
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-400/35 text-xs text-rose-200 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="text-xs text-slate-400">
              Raw uploaded images are validated via magic bytes and deleted immediately after analysis.
            </div>
            <button
              type="button"
              onClick={handleAnalyze}
              disabled={!file || running}
              className="btn-primary disabled:opacity-50"
            >
              <ScanEye className="w-4 h-4" />
              RUN DEEPTRACE ANALYSIS
            </button>
          </div>
        </div>
      )}

      {/* Quick Demo Samples */}
      {demos.length > 0 && !running && (
        <div className="space-y-3">
          <div className="lab-label">EXHIBITION IMAGE SAMPLES (REAL INFERENCE)</div>
          <div className="grid md:grid-cols-2 gap-4">
            {demos.map((d) => (
              <div key={d.id} className="glass-card rounded-2xl p-4 flex items-center gap-4">
                <img src={d.preview_url} alt={d.title} className="w-24 h-24 rounded-xl object-cover border border-white/10 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-[10px] text-cyanx">{d.badge}</div>
                  <div className="font-display font-semibold text-sm text-white truncate">{d.title}</div>
                  <div className="text-xs text-slate-400 mt-1 line-clamp-2">{d.description}</div>
                  <button
                    type="button"
                    onClick={() => runDemo(d.id, d.preview_url)}
                    className="btn-secondary !py-1.5 !px-3 !text-xs mt-2.5"
                  >
                    <Play className="w-3 h-3" /> Test Sample
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
