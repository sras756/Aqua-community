import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const rootEl = document.getElementById('root');

function renderStartupError(message: string) {
  if (!rootEl || rootEl.childElementCount > 0) return;
  const wrapper = document.createElement('div');
  wrapper.className = 'flex min-h-screen items-center justify-center bg-slate-50 px-4 text-slate-900';
  const card = document.createElement('div');
  card.className = 'max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm';
  const title = document.createElement('h1');
  title.className = 'text-lg font-semibold';
  title.textContent = 'Aqua Community failed to start';
  const body = document.createElement('p');
  body.className = 'mt-2 text-sm text-slate-600';
  body.textContent = message;
  card.appendChild(title);
  card.appendChild(body);
  wrapper.appendChild(card);
  rootEl.appendChild(wrapper);
}

const onWindowError = (event: ErrorEvent) => {
  renderStartupError(event.message || 'An unexpected startup error occurred.');
};
window.addEventListener('error', onWindowError, { once: true });

if (rootEl) {
  try {
    createRoot(rootEl).render(<App />);
    window.setTimeout(() => {
      window.removeEventListener('error', onWindowError);
    }, 0);
  } catch (err: unknown) {
    renderStartupError(err instanceof Error ? err.message : 'Unable to mount application.');
  }
}
