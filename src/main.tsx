import { createRoot } from 'react-dom/client';
import App from './App';
// Bundled font (works offline); the original page loaded it from Google Fonts.
import '@fontsource/zen-maru-gothic/400.css';
import '@fontsource/zen-maru-gothic/700.css';
import '@fontsource/zen-maru-gothic/900.css';
import './styles/index.css';

// No <StrictMode>: the page engine owns its DOM subtree and is mounted exactly once.
createRoot(document.getElementById('root') as HTMLElement).render(<App />);
