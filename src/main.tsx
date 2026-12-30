import { createRoot } from 'react-dom/client';
import { ThemeProvider } from './shared/lib/theme';
import { ErrorBoundary } from './shared/components/ErrorBoundary';
import { initTelegramMiniApp } from './shared/lib/telegram-webapp';
import App from './App.tsx';
import './index.css';

initTelegramMiniApp();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </ErrorBoundary>,
);
