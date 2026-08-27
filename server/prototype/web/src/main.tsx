/* Entry point for / — the admin workspace. */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../public/theme.css';
import '../../public/styles.css';
import { AdminApp } from './admin/AdminApp';

const el = document.getElementById('root');
if (!el) throw new Error('#root is missing from index.html');

console.info('[policy-search] React build', document.body.dataset.build ?? 'dev');

createRoot(el).render(<StrictMode><AdminApp /></StrictMode>);
