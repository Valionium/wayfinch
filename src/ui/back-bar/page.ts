// /back-bar.js and /back-bar.css: the one top bar (back-bar.ts) for the pages that are not Wayfinch's app, the bag planner and the legal
// pages, each loading both with `defer`. Built by tools/build-legal.mjs (writeBackBar) with the launch switch on; a plain script.
import './back-bar.css';
import './finch.css';
import { watchBar } from './back-bar.ts';

function addButton(bar: HTMLElement) {
  const button = document.createElement('button');
  button.type = 'button';
  button.style.backgroundImage = 'url(/finch.webp)';
  button.className = 'wf-finch';
  let lang = navigator.language;
  try { lang = localStorage.getItem('copilot:language:v1') || lang; } catch { /* browser default */ }
  button.textContent = 'Finch';
  button.setAttribute('aria-description', /^de/i.test(lang) ? 'KI-Hilfe' : 'AI help');
  button.setAttribute('aria-label', /^de/i.test(lang) ? 'Finch fragen' : 'Ask Finch');
  button.setAttribute('aria-haspopup', 'dialog');
  button.onclick = () => {
    // Keep unsaved planner inputs in place while the same offline panel opens.
    const box = document.createElement('dialog');
    box.className = 'wf-finch-box';
    box.setAttribute('aria-label', 'Finch');
    const frame = document.createElement('iframe');
    let screen = location.pathname;
    if (screen === '/tools/bags/') screen += location.hash.startsWith('#gear-advisor') ? '#gear-advisor&back=tools' : '#ride';
    frame.dataset.finchFrame = bar.matches('.bike-dialog-head') ? 'bike' : bar.closest('#gearDialog') ? 'gear' : screen;
    frame.title = 'Finch';
    frame.src = '/#/finch';
    box.append(frame);
    box.onclose = () => { box.remove(); button.focus(); };
    document.body.append(box);
    box.showModal();
    frame.focus();
  };
  // Keep Back aligned with the planner title and the advisor's keyboard path to its choices intact.
  if (bar.classList.contains('guide-launch-row')) {
    const place = () => location.hash.startsWith('#gear-advisor') ? bar.prepend(button) : bar.append(button);
    place();
    window.addEventListener('hashchange', place);
  } else bar.append(button);
}
for (const bar of document.querySelectorAll<HTMLElement>('.wf-bar, .bike-dialog-head')) {
  addButton(bar);
  if (bar.classList.contains('wf-bar')) watchBar(bar);
}
// My gear renders its header only while the native dialog is open.
const gear = document.querySelector<HTMLDialogElement>('#gearDialog');
function gearHelp() {
  const header = gear?.querySelector('header');
  if (gear?.open && header && !header.querySelector('.wf-finch')) addButton(header);
}
gear?.addEventListener('toggle', gearHelp);
gearHelp();
