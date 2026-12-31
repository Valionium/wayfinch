// Your data (spec sections 3.5 and 4.4): export, import and delete. Each says what it does before it does it; a file that cannot be
// read writes nothing; delete names what goes and asks first.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { W } from '../../core/wording/en.ts';
import { Y } from '../../core/wording/en-you.ts';
import { ActionNotice, Card } from '../card.tsx';
import { InfoHelp } from '../info-help.tsx';
import { fillText } from '../language.ts';
import type { AppLanguage, Translate, useGermanTripText } from '../language.ts';
import { bagDeleteHref } from './services.ts';
import type { ImportCopy, ImportPreview, PendingBagDelete, YouServices } from './services.ts';

const DELETE_WAIT_MS = 15_000;

type Done = { text: string; newRoute: boolean; ridesLeftOut: number; library?: { added: number; kept: number } };
type DataCopy = { say: Translate; lang: AppLanguage; importCopy?: ImportCopy };
type Props = { hasTrip?: boolean | undefined; services: YouServices; reload: () => Promise<void> };
const ENGLISH: DataCopy = { say: fillText, lang: 'en' };

function ExportImport({ hasTrip, services, reload, copy: { say, lang, importCopy } }: Props & { copy: DataCopy }) {
  const [said, setSaid] = useState<string | null>(null);
  const [file, setFile] = useState<{ text: string } | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [sure, setSure] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [includeLibrary, setIncludeLibrary] = useState(false);
  const [onlyLibrary, setOnlyLibrary] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const picked = useRef(0);

  useEffect(() => {
    if (file === null) return;
    let current = true;
    setPreview(null);
    void services.preview(file.text, importCopy).then((value) => {
      if (current) setPreview(value);
    }, () => {
      if (current) setPreview({ ok: false, reason: say(Y.youImportUnreadable) });
    });
    return () => { current = false; };
  }, [file, services, importCopy, say]);

  const doExport = async (): Promise<void> => {
    if (exporting || importing) return;
    setExporting(true);
    setSaid(null);
    setDone(null);
    setProblem(null);
    try {
      const file = await services.exportFile(includeLibrary);
      services.save(file.name, file.text);
      setSaid(file.name);
    } catch {
      setSaid(null);
      setProblem(Y.youExportFailed);
    } finally { setExporting(false); }
  };
  const pick = async (file: File | undefined): Promise<void> => {
    setDone(null);
    setProblem(null);
    if (!file || importing) return;
    setOnlyLibrary(false);
    setSaid(null);
    const id = ++picked.current;
    setFile(null);
    setPreview(null);
    setSure(false);
    const text = await file.text().catch(() => '');
    if (id === picked.current) setFile({ text });
  };
  const cancel = (): void => {
    picked.current++;
    setFile(null);
    setPreview(null);
    setSure(false);
    setOnlyLibrary(false);
    setProblem(null);
    if (picker.current) picker.current.value = '';
  };
  const apply = async (): Promise<void> => {
    if (file === null || importing) return;
    setImporting(true);
    const result = await services.applyImport(file.text, onlyLibrary).catch(() => null);
    setImporting(false);
    if (!result) { setProblem(W.appStoreNotKept); return; }
    if (!result.ok) {
      setProblem(result.reason);
      return;
    }
    cancel();
    setSaid(null);
    setDone({ text: result.bagsIncomplete ? Y.youImportBagsIncomplete : Y.youImportDone, newRoute: result.routeChanged,
      ridesLeftOut: result.ridesLeftOut, library: result.library });
    await reload();
  };

  const leftOut = done?.ridesLeftOut ?? 0;
  const warnings = preview?.ok && !onlyLibrary ? preview.warnings : [];
  const issue = problem ? say(problem) : leftOut === 1 ? say(Y.youImportLeftOut(1))
    : leftOut > 1 ? say('%1 rides in the file could not be read and were left out.', leftOut) : null;
  return (
    <div data-export-import lang={lang}>
      <h3 class="you-import-title">{say(Y.youTransfer)}</h3>
      {typeof location !== 'undefined' && location.hostname === 'app.wayfinch.app' &&
        <details class="you-move">
          <summary>{lang === 'de' ? 'Fehlen Touren von der alten Adresse?' : 'Missing trips from the old address?'}</summary>
          <ol class="you-transfer-steps">
            <li><a href="https://load-check.valentin-hopstein.workers.dev/#/you?transfer" target="_blank" rel="noopener noreferrer">
              {lang === 'de' ? 'Bisherige App öffnen' : 'Open the previous app'}
            </a>{lang === 'de' ? 'Nutze den Browser oder die installierte App mit deinen Touren.' : 'Use the browser or installed app that holds your trips.'}</li>
            <li>{lang === 'de' ? 'Gespeicherte Reisen einschließen und Daten exportieren. Bewahre die unverschlüsselte Datei privat auf.' : 'Include saved trips and export your data. Keep the unencrypted file private.'}</li>
            <li>{lang === 'de' ? 'Hier unten die Datei wählen und die Vorschau prüfen. Falls hier schon Daten liegen, sichere sie vor dem Import.' : 'Choose the file below and review the preview. Back up any data already here before importing.'}</li>
          </ol>
        </details>}
      <label class="you-transfer-choice">
        <input type="checkbox" checked={includeLibrary} disabled={exporting || importing} onChange={(e) => {
          setIncludeLibrary(e.currentTarget.checked);
          setSaid(null);
        }} />
        {say(Y.youIncludeLibrary)}
      </label>
      <p data-export-scope role="status">
        {hasTrip !== undefined && <>{say(hasTrip ? 'Current trip included' : 'No active trip')} · </>}
        {say(includeLibrary ? 'Trip archive included' : 'Trip archive not included')}
      </p>
      {includeLibrary && <ol class="you-transfer-steps">
        <li>{say(Y.youMoveFile)}</li>
        <li>{say(Y.youMoveImport)}</li>
        <li>{say(Y.youMoveCheck)}</li>
      </ol>}
      <p class="muted">{say(Y.youPrivate)}</p>
      <div class="with-info">
        <button type="button" class="btn" disabled={exporting || importing} onClick={() => void doExport()}>{say(exporting ? Y.youExporting : Y.youExport)}</button>
        <InfoHelp title={say(Y.youExportHelp)} closeLabel={say(W.appAheadClose)}>{say(Y.youExportNote)} {say(Y.youMoreData)}</InfoHelp>
      </div>
      {said ? <p role="status" data-exported>{say(Y.youExported('%1'), said)}</p> : null}
      <h3 class="you-import-title">{say(Y.youImport)}</h3>
      <div class="field">
        <label for="you-import">{say(Y.youImportFileLabel)}</label>
        <input id="you-import" ref={picker} type="file" accept="application/json,.json" disabled={importing} onChange={(e) => void pick(e.currentTarget.files?.[0])} />
      </div>
      {file && !preview && <p role="status">{say(Y.youChecking)}</p>}
      {preview ? (
        <div data-import-preview>
          {preview.ok ? (
            <>
              {preview.library && <div class="you-transfer-preview">
                {preview.library.date && <strong>{preview.library.date}</strong>}
                <ul>{preview.library.summary.map((line) => <li key={line}>{line}</li>)}</ul>
                <p>{preview.library.changes}</p>
                {preview.library.total > 0 && <label class="you-transfer-choice">
                  <input type="checkbox" checked={onlyLibrary} disabled={importing} onChange={(e) => {
                    setOnlyLibrary(e.currentTarget.checked);
                    setProblem(null);
                    setSure(false);
                  }} />
                  {say(Y.youOnlyLibrary)}
                </label>}
              </div>}
              {onlyLibrary ? <p>{say(Y.youOnlyLibraryHelp)}</p> : <>
                <p>{say(Y.youImportArrives)}</p>
                <ul>{preview.lines.length ? preview.lines.map((line) => <li key={line}>{line}</li>) : <li>{say(Y.youImportNothing)}</li>}</ul>
                <p class="muted">{say(Y.youImportReplaces)}</p>
              </>}
              {warnings.length > 0 ? (
                <div class="notice" role="alert" data-import-warnings>
                  <p><strong>{say(Y.youImportWarnings)}</strong></p>
                  <ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
                  {sure ? <p>{say(Y.youImportSure)}</p> : null}
                </div>
              ) : null}
              <div class="row">
                <button type="button" class="btn btn-primary" disabled={importing || exporting} onClick={() => { if (warnings.length > 0 && !sure) setSure(true); else void apply(); }}>
                  {say(importing ? Y.youImporting : warnings.length > 0 && sure ? Y.youImportReplaceAnyway : Y.youImportGo)}
                </button>
                <button type="button" class="btn" disabled={importing} onClick={cancel}>{say(Y.youImportCancel)}</button>
              </div>
            </>
          ) : (
            <>
              <p class="field-problem" role="alert">{preview.reason}<ActionNotice text={preview.reason} error /></p>
              <button type="button" class="btn" onClick={cancel}>{say(Y.youImportCancel)}</button>
            </>
          )}
        </div>
      ) : null}
      {issue ? <p class="field-problem" role="alert">{issue}<ActionNotice text={issue} error /></p> : null}
      {done ? (
        <div role="status" data-imported>
          <p>{say(done.text)}{!issue && <ActionNotice text={say(done.text)} />}</p>
          {done.library && <p>{say(Y.youLibraryDone, done.library.added, done.library.kept)}</p>}
          {done.newRoute ? <p>{say(Y.youImportNewRoute)} <a href="#/trip">{say(Y.youImportOpenTrip)}</a></p> : null}
        </div>
      ) : null}
    </div>
  );
}

function DeleteAll({ services, reload, copy }: Props & { copy: DataCopy }) {
  const { say, lang } = copy;
  const outcome = useRef(copy);
  const [asking, setAsking] = useState(false);
  const [alsoBags, setAlsoBags] = useState(false);
  const [state, setState] = useState<'idle' | 'deleted' | 'pending' | 'failed'>('idle');
  const [busy, setBusy] = useState(false);
  // The question takes the focus as it opens; closed, the button that opened it has it back (sweep 14 Nov, 49).
  const opener = useRef<HTMLButtonElement>(null);
  const question = useRef<HTMLParagraphElement>(null);
  const wasAsking = useRef(false);
  useLayoutEffect(() => {
    if (asking) question.current?.focus();
    else if (wasAsking.current) opener.current?.focus();
    wasAsking.current = asking;
  }, [asking]);
  const confirm = async (): Promise<void> => {
    if (busy) return;
    outcome.current = copy;
    setBusy(true);
    // A window that never lets go of the database must not leave the rider waiting without a word.
    const result = await Promise.race([services.deleteAll(alsoBags), new Promise<{ ok: boolean }>((r) => setTimeout(() => r({ ok: false }), DELETE_WAIT_MS))]);
    setBusy(false);
    setAsking(false);
    setAlsoBags(false);
    setState(result.ok ? (services.pendingBagDelete() ? 'pending' : 'deleted') : 'failed');
    await reload();
  };
  return (
    <div data-delete lang={lang}>
      {!asking ? <button type="button" class="btn" ref={opener} onClick={() => { setAsking(true); setState('idle'); }}>{say(Y.youDelete)}</button> : (
        <div class="notice" role="alertdialog" aria-labelledby="del-ask" data-delete-ask>
          <p id="del-ask" ref={question} tabIndex={-1}><strong>{say(Y.youDeleteAsk)}</strong></p>
          <p>{say(Y.youDeleteGoes)}</p>
          <label class="choice-option">
            <input type="checkbox" name="also-bags" checked={alsoBags} onChange={(e) => setAlsoBags(e.currentTarget.checked)} />
            <span>{say(Y.youDeleteBags)}</span>
          </label>
          {alsoBags ? <p>{say(Y.youDeleteBagsGoes)}</p> : null}
          <div class="row">
            <button type="button" class="btn btn-primary" disabled={busy} onClick={() => void confirm()}>{say(busy ? Y.youDeleting : Y.youDeleteConfirm)}</button>
            <button type="button" class="btn" disabled={busy} onClick={() => { setAsking(false); setAlsoBags(false); }}>{say(Y.youDeleteCancel)}</button>
          </div>
        </div>
      )}
      {state === 'deleted' ? <p role="status" lang={outcome.current.lang}>{outcome.current.say(Y.youDeleted)}<ActionNotice text={outcome.current.say(Y.youDeleted)} /></p> : null}
      {state === 'pending' ? <ActionNotice text={outcome.current.say(Y.youBagsPending)} /> : null}
      {state === 'failed' ? <p class="field-problem" role="alert" lang={outcome.current.lang}>{outcome.current.say(Y.youDeleteFailed)}<ActionNotice text={outcome.current.say(Y.youDeleteFailed)} error /></p> : null}
    </div>
  );
}

export function DataCard({ hasTrip, services, reload, german, pending }: Props & { german: ReturnType<typeof useGermanTripText>; pending: PendingBagDelete | null }) {
  const copy = useMemo<DataCopy>(() => german ? { say: german.say, lang: 'de', importCopy: { say: german.say, date: german.saved.mapDate } } : ENGLISH, [german]);
  return (
    <Card fold title={copy.say(Y.youDataTitle)} lang={copy.lang}>
      <ExportImport hasTrip={hasTrip} services={services} reload={reload} copy={copy} />
      <DeleteAll services={services} reload={reload} copy={copy} />
      {pending ? (
        <div class="notice" data-bags-pending>
          <p role="status">{copy.say(Y.youBagsPending)}</p>
          <a class="btn" href={bagDeleteHref(pending.id)}>{copy.say(Y.youOpenBags)}</a>
        </div>
      ) : null}
    </Card>
  );
}
