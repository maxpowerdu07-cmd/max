import React from 'react';
import { createRoot } from 'react-dom/client';
import './storageShim.js';
import './fonts.css';
import './styles.css';
import App from './App.jsx';
import { setUpDesktop } from './lib/desktop.js';

setUpDesktop();
createRoot(document.getElementById('root')).render(<App />);
