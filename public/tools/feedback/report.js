// The display name can include a private booking or a distance along the
// route. Only the public map key and the selected issue go into the request.
export function report(opener, de, place, name, host, finch) {
  if (document.querySelector('.place-review')) return;
  const t = (en, german) => de ? german : en;
  const dialog = document.createElement('dialog');
  dialog.className = 'place-review';
  dialog.setAttribute('aria-labelledby', 'review-title');
  function add(parent, tag, text = '', cls = '') {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = cls;
    parent.append(node);
    return node;
  }
  add(dialog, 'h2', t('Report place', 'Ort melden')).id = 'review-title';
  if (name) add(dialog, 'strong', name);
  const options = add(dialog, 'fieldset');
  add(options, 'legend', t('What is wrong?', 'Was stimmt nicht?'));
  function choice(issue, text) {
    const label = add(options, 'label');
    const input = add(label, 'input');
    input.type = 'radio';
    input.name = 'issue';
    input.value = issue;
    add(label, 'span', text);
    return input;
  }
  const closed = choice('closed', t('Permanently closed', 'Dauerhaft geschlossen'));
  if (host) choice('website', t('Wrong or unsafe website', 'Falsche oder unsichere Website') + ' · ' + host);
  else closed.checked = true;
  const disclosure = add(dialog, 'p', t(
    'Formspree forwards these details to Wayfinch for review. Your trip and notes stay private.',
    'Formspree leitet diese Angaben zur Prüfung an Wayfinch weiter. Tour und Notizen bleiben privat.'), 'muted');
  const preview = add(dialog, 'p');
  const status = add(dialog, 'p');
  status.setAttribute('role', 'status');
  const actions = add(dialog, 'div');
  const send = add(actions, 'button', t('Send report', 'Meldung senden'), 'btn btn-primary');
  const close = add(actions, 'button', t('Close', 'Schließen'), 'btn');
  const bird = add(actions, 'button', '', 'wf-bird');
  bird.setAttribute('aria-label', t('Ask Finch', 'Finch fragen'));
  bird.onclick = () => { finch.value = bird; };
  const issue = () => options.querySelector(':checked')?.value;
  function update() {
    status.textContent = '';
    send.disabled = !issue();
    preview.textContent = 'OpenStreetMap · ' + place + (issue() === 'website' ? ' · ' + host : '');
  }
  options.onchange = update;
  update();
  let pending;
  send.onclick = async () => {
    if (pending || !issue()) return;
    if (!navigator.onLine) {
      status.textContent = t('You are offline. Send again when connected.', 'Du bist offline. Sende die Meldung erneut, sobald du online bist.');
      return;
    }
    const body = { _subject: 'Wayfinch — place report', kind: 'place', place, issue: issue() };
    if (body.issue === 'website') body.host = host;
    send.disabled = options.disabled = true;
    status.textContent = t('Sending…', 'Wird gesendet…');
    pending = new AbortController();
    const timer = setTimeout(() => pending.abort(), 15000);
    try {
      const response = await fetch('https://formspree.io/f/xkjwvbva', {
        method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body), signal: pending.signal,
      });
      if (!response.ok) throw new Error();
      send.remove();
      options.remove();
      disclosure.remove();
      status.textContent = t('Thank you. Wayfinch will review your report.', 'Danke. Wayfinch prüft deine Meldung.');
      close.focus();
    } catch {
      status.textContent = t('No confirmation. Please try again.', 'Keine Bestätigung. Bitte erneut versuchen.');
      send.disabled = options.disabled = false;
    } finally {
      clearTimeout(timer);
      pending = null;
    }
  };
  const dismiss = () => dialog.close();
  close.onclick = dismiss;
  window.addEventListener('hashchange', dismiss);
  dialog.onclose = () => {
    pending?.abort();
    window.removeEventListener('hashchange', dismiss);
    dialog.remove();
    opener.focus({ preventScroll: true });
  };
  document.body.append(dialog);
  dialog.showModal();
}
