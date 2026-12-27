import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
import './laptop-theme.css';
import { registerPwa } from './pwa/register.js';

registerPwa();

createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);
