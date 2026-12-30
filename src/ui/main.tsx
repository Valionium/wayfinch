// The browser entry. Renders first, then registers the worker once (APP-REGISTER).
import { render } from 'preact';
import './theme.css';
import { language } from './language.ts';
import { App, Finch } from './app.tsx';
import { watchDegraded } from './degraded.ts';
import { loadRiderKg, reloadRiderKg } from './rider-kg.ts';
import { onChanged } from '../store/changed.ts';
import { readLocalSettings } from '../store/settings-local.ts';
import { applyTheme, firstTheme } from './theme-apply.ts';
import { listenForInstall } from './install.ts';
import { makeUpdater, startOfflineWorker } from './register.ts';
import { openOnFirstScreen } from './trip/first.ts';
import { browserTripServices } from './trip/services.ts';

applyTheme(firstTheme(readLocalSettings().settings.theme));
const host = location.hash === '#/finch' && window.frameElement?.closest<HTMLDialogElement>('dialog.wf-finch-box');
if (location.hash === '#/finch?install') {
  render(<Finch de={language.value === 'de'} install close={() => {
    history.replaceState(null, '', '/#/trip');
    location.reload();
  }} />, document.getElementById('app')!);
} else if (host) {
  render(<Finch de={language.value === 'de'} close={() => host.close()} />, document.getElementById('app')!);
} else {
  void loadRiderKg();
  onChanged(() => { void reloadRiderKg(); });
  listenForInstall();
  const updater = makeUpdater();
  render(<App updater={updater} />, document.getElementById('app')!);
  void startOfflineWorker({
    serviceWorker: 'serviceWorker' in navigator ? navigator.serviceWorker : undefined,
    isSecureContext: window.isSecureContext,
    updater,
  });
  updater?.start();
  void watchDegraded({
    indexedDB: typeof indexedDB === 'undefined' ? undefined : indexedDB,
    online: () => navigator.onLine,
    addOnlineListener: (cb) => { window.addEventListener('online', cb); window.addEventListener('offline', cb); },
  });
  // After the first screen: the theme rule, returning to the page, weather refresh and handoff cleanup.
  void import('./page-return.ts');
  void openOnFirstScreen(browserTripServices(), location.hash.replace(/^#\/?/, '') !== '');
  // Only a --test-hooks build has this; in any other the condition is false and the hook is not built in.
  if (__WF_TEST_HOOKS__) void import('./test-hooks.ts');
}
