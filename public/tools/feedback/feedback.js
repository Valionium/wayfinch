const pages = [
  '/', '/#/ahead', '/#/trip', '/#/tools', '/#/tools/tyre', '/#/tools/care',
  '/#/tools?learn', '/#/tools?finder', '/#/you', '/#/you/legal',
  '/legal/privacy/', '/legal/imprint/', '/legal/licences/', '/tools/bags/#gear-advisor',
];
const from = new URLSearchParams(location.search).get('from');
const path = pages.includes(from) ? from : '/';
const pageUrl = new URL(path, location.origin).href;
document.querySelector('[data-feedback-source]').href = pageUrl;
document.querySelector('[data-feedback-back]').href = pageUrl;

const form = document.querySelector('.page-feedback-form');
const message = form.querySelector('textarea');
const submit = form.querySelector('button');
const status = form.querySelector('[role=status]');

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const text = message.value.trim();
  if (!text || submit.disabled) {
    if (!text) message.focus();
    return;
  }
  submit.disabled = true;
  message.readOnly = true;
  status.textContent = 'Sending…';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch('https://formspree.io/f/xkjwvbva', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      referrerPolicy: 'no-referrer',
      body: JSON.stringify({ _subject: 'Wayfinch — feedback', kind: 'feedback', message: text, pageUrl }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error('Feedback request failed');
    status.textContent = 'Sent — thank you.';
  } catch {
    submit.disabled = false;
    message.readOnly = false;
    status.textContent = 'Could not send. Your message is still here. Try again when you’re online.';
  } finally {
    clearTimeout(timeout);
  }
});
