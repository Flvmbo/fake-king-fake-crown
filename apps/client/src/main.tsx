import './lib/storage-keys'; // first: moves old settings before anything reads them
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

// A room link (/?room=ABCDE) is the home page with a code filled in: keep it out of search
// results. The canonical link already points search engines at the plain home page.
if (new URLSearchParams(location.search).has('room')) {
  const robots = document.createElement('meta');
  robots.name = 'robots';
  robots.content = 'noindex';
  document.head.append(robots);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
