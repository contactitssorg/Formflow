import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'sonner';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { configMissing } from './lib/supabase';
import './index.css';

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('SW registration failed', e));
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  configMissing ? (
    <div style={{ maxWidth: 480, margin: '15vh auto', padding: 24, fontFamily: 'Inter, sans-serif' }}>
      <h1 style={{ fontSize: 20, fontWeight: 700 }}>FormFlow is not configured</h1>
      <p style={{ color: '#667085', marginTop: 8, lineHeight: 1.5 }}>
        VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY were missing when this site was built. Add them in your
        host's build environment variables, then redeploy.
      </p>
    </div>
  ) : (
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
        <Toaster position="top-center" richColors />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
  ),
);
