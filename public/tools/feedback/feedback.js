const pages = [
  '/', '/#/ahead', '/#/trip', '/#/tools', '/#/tools/tyre', '/#/tools/care',
  '/#/tools?learn', '/#/tools?finder', '/#/you', '/#/you/legal',
  '/legal/privacy/', '/legal/imprint/', '/legal/licences/', '/tools/bags/#gear-advisor',
];
const from = new URLSearchParams(location.search).get('from');
const path = pages.includes(from) ? from : '/';
const pageUrl = new URL(path, location.origin).href;
const source = document.querySelector('[data-feedback-source]');
source.href = pageUrl;
const back = document.querySelector('[data-feedback-back]');
back.href = pageUrl;
back.addEventListener('click', event => {
  if (event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (!document.referrer || history.length < 2 || !pages.includes(from)) return;
  const url = new URL(document.referrer);
  if (url.origin !== location.origin || url.pathname !== new URL(pageUrl).pathname) return;
  event.preventDefault();
  history.back();
});

const form = document.querySelector('.page-feedback-form');
const message = form.querySelector('textarea');
message.focus({ preventScroll: true });
const submit = form.querySelector('button');
const status = form.querySelector('[role=status]');

const de = (() => {
  try {
    const saved = localStorage.getItem('copilot:language:v1');
    if (saved === 'en' || saved === 'de') return saved === 'de';
  } catch { /* Use the browser language. */ }
  return /^de(-|$)/i.test(navigator.language);
})();
const fieldset = form.querySelector('fieldset');
const prompt = document.querySelector('#feedback-prompt');
const names = {
  '/#/ahead': ['En route', 'Unterwegs'], '/#/trip': ['Trip', 'Tour'], '/#/tools': ['Tools', 'Werkzeuge'],
  '/#/tools/tyre': ['Tyre pressure', 'Reifendruck'], '/#/tools/care': ['Bike care', 'Fahrradpflege'],
  '/#/tools?learn': ['How a bike is built', 'Fahrradteile erklärt'], '/#/tools?finder': ['Find a bike type', 'Fahrradtyp finden'],
  '/#/you': ['You', 'Du'], '/#/you/legal': ['Legal information', 'Rechtliches'],
  '/legal/privacy/': ['Privacy', 'Datenschutz'], '/legal/imprint/': ['Imprint', 'Impressum'],
  '/legal/licences/': ['Licences', 'Lizenzen'], '/tools/bags/#gear-advisor': ['Gear advisor', 'Taschenberatung'],
};
source.textContent = names[path]?.[de ? 1 : 0] ?? 'Wayfinch';
const topics = de ? {
  general: ['Allgemein', 'Was hat dir geholfen oder gefehlt?'],
  unclear: ['Etwas ist unklar', 'An welcher Stelle kamst du nicht weiter?'],
  problem: ['Ein Fehler', 'Was hast du gemacht und was ist dann passiert?'],
  idea: ['Eine Idee', 'Was möchtest du auf deiner Tour einfacher machen?'],
} : {
  general: ['General', 'What helped or felt missing?'],
  unclear: ['Something is unclear', 'Where did you get stuck?'],
  problem: ['A problem', 'What did you do and what happened next?'],
  idea: ['An idea', 'What would make your trip easier?'],
};
for (const input of fieldset.querySelectorAll('input')) {
  input.nextElementSibling.textContent = topics[input.value][0];
}
const topic = () => fieldset.querySelector('input:checked').value;
const guide = () => { prompt.textContent = topics[topic()][1]; };
fieldset.addEventListener('change', guide);
window.addEventListener('pageshow', guide);
guide();
if (de) {
  document.documentElement.lang = 'de';
  document.querySelector('[data-feedback-back]').textContent = '← Zurück zu Wayfinch';
  document.querySelector('#feedback-privacy').textContent = 'Formspree sendet Nachricht, Thema und Seitenlink ans Wayfinch-Team. Lass persönliche Angaben und genaue Orte weg.';
  source.setAttribute('aria-label', 'Seite, von der du hierhergekommen bist');
  form.querySelector('legend').textContent = 'Worum geht es?';
  form.querySelector('label[for]').textContent = 'Deine Nachricht';
  submit.textContent = 'Senden';
}
source.setAttribute('aria-label', source.getAttribute('aria-label') + ' · ' + source.textContent);
submit.disabled = false;
message.addEventListener('input', () => message.setCustomValidity(''));

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (submit.disabled) return;
  const body = message.value.trim();
  if (!body) {
    message.setCustomValidity(de ? 'Schreib kurz, worum es geht.' : 'Write a short message.');
    message.reportValidity();
    return;
  }
  const choice = topic();
  const text = choice === 'general' ? body : '[' + topics[choice][0] + '] ' + body;
  submit.disabled = true;
  fieldset.disabled = true;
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
    fieldset.disabled = false;
    message.readOnly = false;
    status.textContent = de ? 'Senden fehlgeschlagen. Deine Nachricht bleibt hier. Versuche es online erneut.' : 'Could not send. Your message is still here. Try again when you’re online.';
  } finally {
    clearTimeout(timeout);
    status.scrollIntoView({ block: 'nearest' });
  }
});
