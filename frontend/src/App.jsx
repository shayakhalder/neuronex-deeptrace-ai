import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import Layout from './components/Layout';
import IntroSplash from './components/IntroSplash';
import DustTransition from './components/DustTransition';
import ChatAssistant from './components/ChatAssistant';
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
        initial={{ opacity: 0, x: -18, filter: 'blur(9px)', scale: 0.985 }}
        animate={{ opacity: 1, x: 0, filter: 'blur(0px)', scale: 1 }}
        exit={{ opacity: 0, x: 30, filter: 'blur(12px)', scale: 1.015 }}
        transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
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
      <DustTransition />
      <PortalProvider>
        <Layout>
          <AnimatedRoutes />
        </Layout>
        <ChatAssistant />
      </PortalProvider>
    </BrowserRouter>
  );
}
