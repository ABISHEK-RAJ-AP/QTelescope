import { installImmutableSortPolyfill } from './lib/sortCopy.js';
installImmutableSortPolyfill();
import './lib/passiveListenersPatch.js';
import './lib/devPerformanceGuard.js';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { ThemeProvider } from './components/ui/ThemeProvider.jsx';
import { LandingPage } from './pages/LandingPage.jsx';
import { ConsoleErrorBoundary, NotFoundPage } from './components/shell/RouteStatus.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { RegisterPage } from './pages/RegisterPage.jsx';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage.jsx';
import { ForgotUsernamePage } from './pages/ForgotUsernamePage.jsx';
import { ResetPasswordPage } from './pages/ResetPasswordPage.jsx';
import { PrivacyPolicyPage, TermsPage, SecurityNoticePage } from './pages/LegalPages.jsx';
import App from './App.jsx';
import { initA11yFromStorage } from './lib/accessibilityPrefs.js';
import { A11yRuntimeEffects } from './components/shell/A11yRuntimeEffects.jsx';
import { ToastHost } from './components/ui/ToastHost.jsx';
import './index.css';
import './styles/stat-tiles.css';

initA11yFromStorage();

const appTree = (
  <ThemeProvider defaultTheme="light">
    <A11yRuntimeEffects />
    <BrowserRouter>
      <ToastHost />
      <ConsoleErrorBoundary page resetKey="public">
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/forgot-username" element={<ForgotUsernamePage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/privacy" element={<PrivacyPolicyPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/security" element={<SecurityNoticePage />} />
          <Route path="/app/*" element={<App />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </ConsoleErrorBoundary>
    </BrowserRouter>
  </ThemeProvider>
);

createRoot(document.getElementById('root')).render(
  import.meta.env.PROD ? <StrictMode>{appTree}</StrictMode> : appTree,
);
