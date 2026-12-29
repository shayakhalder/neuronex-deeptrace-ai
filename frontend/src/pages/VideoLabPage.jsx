import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Film, Play, ShieldAlert, VolumeX } from 'lucide-react';
import MediaDropzone from '../components/MediaDropzone';
import ScanningOverlay from '../components/ScanningOverlay';
import { api } from '../api/client';

export default function VideoLabPage() {
  const [file, setFile] = useState(null);
  const [frameInterval, setFrameInterval] = useState(12);
  const [maxFrames, setMaxFrames] = useState(12);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [videoDemo, setVideoDemo] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    api.listDemos()
      .then((d) => setVideoDemo((d.demos || []).find((x) => x.media_type === 'video') || null))
      .catch(() => {});
  }, []);

  const handleAnalyze = async () => {
    if (!file) return;
    setError('');
    setRunning(true);
    try {
      const res = await api.analyzeVideo(file, { frameInterval, maxFrames });
      navigate(`/results/${res.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setRunning(false);
    }
  };

  const runDemoVideo = async () => {
    if (!videoDemo) return;
    setError('');
    setRunning(true);
    try {
      const res = await api.runDemo(videoDemo.id);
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
        <div className="lab-label mb-1">OPENCV FRAME SAMPLING &amp; TEMPORAL TIMELINE</div>
        <h1 className="font-display text-3xl font-bold text-white">Video Detection Lab</h1>
        <p className="text-sm text-slate-400 mt-1">
          Extract MP4 video frames at configurable intervals, run YuNet face detection and ViT classification per frame, and visualize elevated manipulation segments.
        </p>
      </div>

      <div className="rounded-xl p-3.5 bg-navy-900/70 border border-white/10 text-xs text-slate-300 flex items-center gap-2.5">
        <VolumeX className="w-4 h-4 text-cyanx shrink-0" />
        <span>
          <strong>Visual-only pipeline:</strong> This platform analyses extracted video frames only. Audio streams are NOT analysed for voice cloning or lip-sync synthesis.
        </span>
      </div>

      {running ? (
        <ScanningOverlay title="Extracting Frames & Executing Temporal ViT Analysis" />
      ) : (
        <div className="glass-card rounded-2xl p-6 space-y-5">
          <MediaDropzone kind="video" file={file} onFileSelect={setFile} disabled={running} />

          <div className="grid sm:grid-cols-2 gap-4 pt-1">
            <div className="rounded-xl p-4 bg-white/[0.03] border border-white/10">
              <div className="flex justify-between text-xs mb-2">
                <span className="text-slate-300 font-medium">Frame Sampling Interval</span>
                <span className="font-mono text-cyanx">Every {frameInterval} frames</span>
              </div>
              <input
                type="range"
                min={4}
                max={45}
                value={frameInterval}
                onChange={(e) => setFrameInterval(Number(e.target.value))}
                className="w-full accent-cyan-400"
              />
              <div className="text-[11px] text-slate-500 mt-1">Smaller interval = finer timeline, longer CPU processing time.</div>
            </div>

            <div className="rounded-xl p-4 bg-white/[0.03] border border-white/10">
              <div className="flex justify-between text-xs mb-2">
                <span className="text-slate-300 font-medium">Max Frames Analysed (Safety Cap)</span>
                <span className="font-mono text-violet-300">{maxFrames} frames</span>
              </div>
              <input
                type="range"
                min={4}
                max={24}
                value={maxFrames}
                onChange={(e) => setMaxFrames(Number(e.target.value))}
                className="w-full accent-violet-400"
              />
              <div className="text-[11px] text-slate-500 mt-1">Hard server cap: 24 frames / 90 seconds per clip.</div>
            </div>
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-400/35 text-xs text-rose-200 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="text-xs text-slate-400">
              MP4 files are magic-byte verified and deleted automatically after frame extraction.
            </div>
            <button
              type="button"
              onClick={handleAnalyze}
              disabled={!file || running}
              className="btn-primary disabled:opacity-50"
            >
              <Film className="w-4 h-4" />
              ANALYSE VIDEO TIMELINE
            </button>
          </div>
        </div>
      )}

      {videoDemo && !running && (
        <div className="glass-card rounded-2xl p-5 grid md:grid-cols-12 gap-5 items-center border border-violetx/25">
          <div className="md:col-span-5 rounded-xl overflow-hidden bg-black border border-white/10 aspect-video">
            <video src={videoDemo.preview_url} controls muted loop className="w-full h-full object-contain" />
          </div>
          <div className="md:col-span-7 space-y-2.5">
            <div className="lab-label">DEMO 3 — {videoDemo.badge}</div>
            <h3 className="font-display text-xl font-bold text-white">{videoDemo.title}</h3>
            <p className="text-xs text-slate-400 leading-relaxed">{videoDemo.description}</p>
            <div className="text-[11px] font-mono text-slate-500">
              Segments: 0.0–2.0s Genuine Portrait • 2.0–4.0s Manipulated Sample
            </div>
            <button type="button" onClick={runDemoVideo} className="btn-primary !py-2.5 !px-5 !text-xs mt-2">
              <Play className="w-3.5 h-3.5" /> Run Live Frame-by-Frame Demo
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
