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

const de = (() => {
  try {
    const saved = localStorage.getItem('copilot:language:v1');
    if (saved === 'en' || saved === 'de') return saved === 'de';
  } catch { /* Use the browser language. */ }
  return /^de(-|$)/i.test(navigator.language);
})();
if (de) {
  document.documentElement.lang = 'de';
  document.querySelector('[data-feedback-back]').textContent = '← Zurück zu Wayfinch';
  document.querySelector('.lg-main > p').textContent = 'Deine Nachricht und der Link werden über Formspree an das Wayfinch-Team gesendet. Lass persönliche Angaben bitte weg.';
  document.querySelector('[data-feedback-source]').textContent = 'Seite, von der du hierhergekommen bist';
  form.querySelector('label').textContent = 'Deine Nachricht';
  submit.textContent = 'Senden';
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const text = message.value.trim();
  if (!text || submit.disabled) {
    if (!text) message.focus();
    return;
  }
  submit.disabled = true;
  message.readOnly = true;
  status.textContent = de ? 'Wird gesendet …' : 'Sending…';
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
    status.textContent = de ? 'Gesendet. Danke!' : 'Sent — thank you.';
  } catch {
    submit.disabled = false;
    message.readOnly = false;
    status.textContent = de ? 'Senden fehlgeschlagen. Deine Nachricht bleibt hier. Versuche es online erneut.' : 'Could not send. Your message is still here. Try again when you’re online.';
  } finally {
    clearTimeout(timeout);
  }
});
