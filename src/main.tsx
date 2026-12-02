import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/index.css';

// No <StrictMode>: the page engine owns its DOM subtree and is mounted exactly once.
createRoot(document.getElementById('root') as HTMLElement).render(<App />);
