import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.tsx';
import { setAuthToken } from './lib/api';
import './styles/global.css';

const forceLogoutOnLoad =
  typeof import.meta.env.VITE_FORCE_LOGOUT_ON_LOAD === 'string' &&
  import.meta.env.VITE_FORCE_LOGOUT_ON_LOAD.toLowerCase() === 'true';

if (forceLogoutOnLoad) {
  setAuthToken(null);
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);
