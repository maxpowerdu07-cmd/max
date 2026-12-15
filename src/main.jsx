import React from 'react';
import { createRoot } from 'react-dom/client';
import './storageShim.js';
import './fonts.css';
import './styles.css';
import './styles/shell.css';
import './styles/sheets.css';
import './styles/views.css';
import './styles/plan.css';
import './styles/piping.css';
import './styles/gate.css';
import './styles/admin.css';
import App from './App.jsx';
import { setUpDesktop } from './lib/desktop.js';
import { applyPalette, readPalette } from './lib/palette.js';

setUpDesktop();
applyPalette(readPalette(), false);
createRoot(document.getElementById('root')).render(<App />);
