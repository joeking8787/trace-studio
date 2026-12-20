import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

// Fonts are bundled with the app (no Google Fonts request), so they work offline.
import '@fontsource/caveat/latin-600.css';
import '@fontsource/caveat/latin-700.css';
import '@fontsource/fraunces/latin-500.css';
import '@fontsource/fraunces/latin-600.css';
import '@fontsource/quicksand/latin-600.css';
import '@fontsource/quicksand/latin-700.css';
import '@fontsource/nunito/latin-600.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import './styles.css';

import App from './App';
import { askPersistentStorage } from './lib/db';
import { registerServiceWorker } from './lib/sw-register';

// Caches the whole app for offline use and picks up new versions when it is
// reopened or comes back online (see sw-register.ts). Pictures are never in that cache.
registerServiceWorker();
askPersistentStorage();

// Stop Safari zooming the page when pinching a drawing.
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
