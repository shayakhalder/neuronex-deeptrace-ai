import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Download, Loader2, ExternalLink } from 'lucide-react';
import { api, formatBytes, formatDateTime, formatPct } from '../api/client';
import ResultBadge from '../components/ResultBadge';

export default function ReportCentrePage() {
  const [reports, setReports] = useState([]);
  const [analyses, setAnalyses] = useState([]);
  const [generatingId, setGeneratingId] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    Promise.all([api.listReports(), api.listAnalyses()])
      .then(([r, a]) => {
        setReports(r);
        setAnalyses(a);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleGenerate = async (analysisId) => {
    setGeneratingId(analysisId);
    try {
      const rep = await api.generateReport(analysisId);
      load();
      if (rep.download_url?.startsWith('blob:')) {
        const a = document.createElement('a');
        a.href = rep.download_url;
        a.download = rep.report_filename || `NEURONEX_DEEPTRACE_Report_${analysisId}.pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
      } else {
        window.open(rep.download_url, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      alert(err.message);
    } finally {
      setGeneratingId(null);
    }
  };

  const reportByAnalysis = Object.fromEntries(reports.map((r) => [r.analysis_id, r]));

  return (
    <div className="space-y-6">
      <div>
        <div className="lab-label mb-1">REPORTLAB PDF INTELLIGENCE ARCHIVE</div>
        <h1 className="font-display text-3xl font-bold text-white">Report Centre</h1>
        <p className="text-sm text-slate-400 mt-1">
          Generate and download evidence-based PDF authenticity reports containing visual attributions, forensic signal metrics, agent traces, and probabilistic disclaimers.
        </p>
      </div>

      {loading ? (
        <div className="py-16 text-center text-sm font-mono text-slate-400">Loading reports...</div>
      ) : analyses.length === 0 ? (
        <div className="glass-card rounded-2xl p-12 text-center space-y-3">
          <FileText className="w-10 h-10 text-cyanx/60 mx-auto" />
          <div className="font-display text-lg font-semibold text-white">No Reports Yet</div>
          <p className="text-sm text-slate-400">Complete an image or video scan to generate downloadable PDF reports.</p>
          <Link to="/image-lab" className="btn-primary !text-xs inline-flex">Go to Image Lab</Link>
        </div>
      ) : (
        <div className="glass-card rounded-2xl p-5 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-slate-400 font-mono uppercase text-[10px]">
                <th className="py-2.5 pr-4">Investigation</th>
                <th className="py-2.5 pr-4">Type</th>
                <th className="py-2.5 pr-4">Assessment</th>
                <th className="py-2.5 pr-4">Fake Score</th>
                <th className="py-2.5 pr-4">PDF Status</th>
                <th className="py-2.5 pr-4">Date</th>
                <th className="py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {analyses.map((a) => {
                const rep = reportByAnalysis[a.id];
                return (
                  <tr key={a.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-4">
                      <Link to={`/results/${a.id}`} className="font-medium text-cyanx hover:underline flex items-center gap-1">
                        <span>{a.original_filename}</span>
                        <ExternalLink className="w-3 h-3 opacity-70" />
                      </Link>
                      <div className="text-[10px] font-mono text-slate-500">{a.id}</div>
                    </td>
                    <td className="py-3 pr-4 font-mono uppercase text-slate-300">{a.media_type}</td>
                    <td className="py-3 pr-4"><ResultBadge category={a.assessment_category} size="sm" /></td>
                    <td className="py-3 pr-4 font-mono text-white">{formatPct(a.manipulation_score)}</td>
                    <td className="py-3 pr-4">
                      {rep ? (
                        <div className="font-mono text-[11px] text-emerald-300">
                          Ready ({formatBytes(rep.report_size_bytes)})
                          <div className="text-[9px] text-slate-500">SHA: {rep.sha256_hash.slice(0, 10)}...</div>
                        </div>
                      ) : (
                        <span className="font-mono text-[11px] text-slate-500">Not generated</span>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-slate-400">{formatDateTime(a.created_at)}</td>
                    <td className="py-3 text-right whitespace-nowrap space-x-2">
                      {rep && (
                        <a href={rep.download_url} target="_blank" rel="noreferrer" className="btn-secondary !py-1.5 !px-3 !text-[11px]">
                          <Download className="w-3 h-3" /> PDF
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => handleGenerate(a.id)}
                        disabled={generatingId === a.id}
                        className="btn-primary !py-1.5 !px-3 !text-[11px]"
                      >
                        {generatingId === a.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <FileText className="w-3 h-3" />}
                        {rep ? 'Refresh' : 'Generate'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
