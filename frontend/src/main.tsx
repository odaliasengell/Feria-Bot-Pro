import React from 'react';
import ReactDOM from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { ConfirmarProvider } from './context/ConfirmarContext';
import { iniciarAnalitica } from './lib/analitica';
import './index.css';

iniciarAnalitica();

// Router «de datos»: además de las rutas de siempre (definidas en App), permite frenar una navegación para
// avisar que hay un formulario a medio llenar (AvisoAbandonar).
const router = createBrowserRouter([
  {
    path: '*',
    element: (
      <ToastProvider>
        <ConfirmarProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </ConfirmarProvider>
      </ToastProvider>
    ),
  },
]);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={router} future={{ v7_startTransition: true }} />
  </React.StrictMode>,
);
