import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import './index.css';
import { TemaSaglayici } from './tema/tema';
import { UygulamaYollari } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TemaSaglayici>
      <BrowserRouter>
        <UygulamaYollari />
      </BrowserRouter>
    </TemaSaglayici>
  </StrictMode>,
);
