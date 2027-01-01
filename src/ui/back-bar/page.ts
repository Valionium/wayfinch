// /back-bar.js and /back-bar.css: the one top bar (back-bar.ts) for the pages that are not Wayfinch's app, the bag planner and the legal
// pages, each loading both with `defer`. Built by tools/build-legal.mjs (writeBackBar) with the launch switch on; a plain script.
import './back-bar.css';
import './finch.css';
import { watchBar } from './back-bar.ts';
import { introduce, invitation } from '../finch/invitation.ts';

function addButton(bar: HTMLElement) {
  const button = document.createElement('button');
  button.type = 'button';
  button.style.setProperty('--finch-icon', 'url(/finch.webp)');
  button.className = 'wf-finch wf-bird';
  let lang = navigator.language;
  try { lang = localStorage.getItem('copilot:language:v1') || lang; } catch { /* browser default */ }
  const de = /^de/i.test(lang);
  let entry: HTMLElement = button;
  if (bar.classList.contains('wf-bar')) {
    const group = document.createElement('div');
    group.className = 'wf-float';
    const bubble = document.createElement('span');
    bubble.ariaHidden = 'true';
    bubble.textContent = invitation(de);
    group.append(button, bubble);
    introduce(group);
    entry = group;
  }
  button.ariaDescription = de ? 'KI-Hilfe' : 'AI help';
  button.ariaLabel = de ? 'Finch fragen' : 'Ask Finch';
  button.ariaHasPopup = 'dialog';
  button.onclick = () => {
    // Keep unsaved planner inputs in place while the same offline panel opens.
    const box = document.createElement('dialog');
    box.className = 'wf-finch-box';
    box.ariaLabel = 'Finch';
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
    const place = () => location.hash.startsWith('#gear-advisor') ? bar.prepend(entry) : bar.append(entry);
    place();
    window.addEventListener('hashchange', place);
  } else bar.append(entry);
}
for (const bar of document.querySelectorAll<HTMLElement>('.wf-bar, .bike-dialog-head, #calculationInfoBox .info-head')) {
  addButton(bar);
  if (bar.classList.contains('wf-bar')) watchBar(bar);
}
// The planner replaces these sheets' contents and makes the rest of the
// page inert. Keep the help trigger inside the current focus boundary.
for (const sheet of document.querySelectorAll<HTMLElement>('#gearDialog, #walkthroughBox, #legalBox, #bagPop')) {
  const place = () => {
    if (!sheet.firstElementChild || sheet.querySelector('.wf-finch') ||
      (sheet.id === 'bagPop' && sheet.ariaModal !== 'true')) return;
    addButton(sheet.querySelector<HTMLElement>('header, .walkthrough-head') ?? sheet);
  };
  new MutationObserver(place).observe(sheet, { childList: true, attributeFilter: ['aria-modal'] });
  place();
}
