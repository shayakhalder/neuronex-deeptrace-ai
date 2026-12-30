import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import Layout from './components/Layout';
import IntroSplash from './components/IntroSplash';
import { PortalProvider } from './components/DetectionPortal';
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
import DocumentLabPage from './pages/DocumentLabPage';

function AnimatedRoutes() {
  const location = useLocation();
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={location.pathname}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      >
        <Routes location={location}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/image-lab" element={<ImageLabPage />} />
          <Route path="/video-lab" element={<VideoLabPage />} />
          <Route path="/document-lab" element={<DocumentLabPage />} />
          <Route path="/forensic-workspace" element={<ForensicWorkspacePage />} />
          <Route path="/agents" element={<AgentActivityPage />} />
          <Route path="/reports" element={<ReportCentrePage />} />
          <Route path="/evaluation" element={<EvaluationPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/results/:id" element={<ResultsDetailPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </motion.div>
    </AnimatePresence>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <IntroSplash />
      <PortalProvider>
        <Layout>
          <AnimatedRoutes />
        </Layout>
      </PortalProvider>
    </BrowserRouter>
  );
}
