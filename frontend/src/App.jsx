import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import LandingPage from './pages/LandingPage';
import DashboardPage from './pages/DashboardPage';
import ImageLabPage from './pages/ImageLabPage';
import VideoLabPage from './pages/VideoLabPage';
import ForensicWorkspacePage from './pages/ForensicWorkspacePage';
import AgentActivityPage from './pages/AgentActivityPage';
import ReportCentrePage from './pages/ReportCentrePage';
import EvaluationPage from './pages/EvaluationPage';
import AboutPage from './pages/AboutPage';
import ResultsDetailPage from './pages/ResultsDetailPage';

export default function App() {
  return (
    <BrowserRouter>
      <Layout>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/image-lab" element={<ImageLabPage />} />
          <Route path="/video-lab" element={<VideoLabPage />} />
          <Route path="/forensic-workspace" element={<ForensicWorkspacePage />} />
          <Route path="/agents" element={<AgentActivityPage />} />
          <Route path="/reports" element={<ReportCentrePage />} />
          <Route path="/evaluation" element={<EvaluationPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/results/:id" element={<ResultsDetailPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </BrowserRouter>
  );
}
