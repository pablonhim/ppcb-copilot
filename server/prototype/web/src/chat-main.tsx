/* Entry point for /chat — the staff Policy Assistant.
 *
 * The stylesheets are imported from ../public so the design system has ONE
 * source of truth shared with the dependency-free client. The approved mockup
 * is that source; duplicating it here would let the two drift.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../public/theme.css';
import '../../public/chat.css';
import { ChatApp } from './chat/ChatApp';

const el = document.getElementById('root');
if (!el) throw new Error('#root is missing from chat.html');

console.info('[policy-assistant] React build', document.body.dataset.build ?? 'dev');

createRoot(el).render(<StrictMode><ChatApp /></StrictMode>);
