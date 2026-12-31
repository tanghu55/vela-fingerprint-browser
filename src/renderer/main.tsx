import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/manrope';
import './styles/tokens.css';
import './app.css';
import './styles/atlas.css';
import App from './App';

const container = document.getElementById('root');
if (!container) throw new Error('找不到应用挂载节点 #root');

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>
);
