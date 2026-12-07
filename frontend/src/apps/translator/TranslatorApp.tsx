import { useEffect, useRef, useState } from 'react';
import {
  TRANSLATOR_AUTO,
  TRANSLATOR_CONTEXT_MAX,
  TRANSLATOR_STATUS_POLL_MS,
  TRANSLATOR_TEXT_MAX,
} from '@note/shared/manifest';
import { usePhone } from '../../shell/viewport';
import { RowMenu, type RowMenuItem } from '../../shared/RowMenu';
import { LANGUAGES } from './languages';
import { stopTranslator, useTranslator } from './translatorStore';
import type { AppProps } from '../../shell/registry';
import styles from './TranslatorApp.module.css';

/**
 * Tłumacz — two panes, a model, and a picture that can be read into the left one.
 *
 * The window is a front end to the translation service; the models are not here
 * and neither is anything that decides what they do. What this file owns is the
 * ordering a person expects: the language question before the translation, the
 * result appearing while the model is still writing, a click on „Tłumacz” in the
 * middle of a translation meaning „stop”.
 *
 * Every decision of substance lives in translatorStore (and, for the wire, in
 * translatorApi), so the window can be read as a list of what a person can touch.
 *
 * **What a person can touch is deliberately short.** The window is two panes of
 * text and the panes are what a translation needs; every control that took a row
 * away from them went behind the same three dots the rest of the desktop uses
 * (`shared/RowMenu`). Left on the glass: the language pair, the model and its
 * health, the picture (the reason this window exists) and „Tłumacz”. Everything
 * a person sets once and forgets — the hint, the default pair, the auto-translate
 * and auto-scroll switches, clipboard and clearing — waits in the two menus, with
 * its current state written in the entry so nothing has to be opened to be read.
 *
 * The one exception is the hint: it has its own row *only* while it says something
 * (or the menu was asked for it), because an empty optional field should not cost
 * a row on every opening.
 *
 * Na telefonie z paska schodzi także model: para języków, zdjęcie i „Tłumacz” mieszczą
 * się tam w jednym rzędzie, a czwarty kontrolka dokładała drugi — okno płaciło za niego
 * rzędem tekstu. Lista modeli weszła więc do tych samych kropek, a w etykiecie wpisu
 * stoi to, co na szerokim oknie mówi kropla przy selektorze: czy ten model odpowiada.
 */
export function TranslatorApp({ payload }: AppProps) {
  const state = useTranslator();
  const narrow = usePhone();

  const sourceRef = useRef<HTMLTextAreaElement | null>(null);
  const targetRef = useRef<HTMLTextAreaElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const contextRef = useRef<HTMLInputElement | null>(null);
  const [dropping, setDropping] = useState(false);
  /** Czy wiersz kontekstu rozłożył wpis z menu — patrz `contextVisible` niżej. */
  const [contextOpen, setContextOpen] = useState(false);

  useEffect(() => {
    void useTranslator.getState().init();
    const poll = setInterval(() => void useTranslator.getState().refreshStatus(), TRANSLATOR_STATUS_POLL_MS);
    return () => {
      clearInterval(poll);
      stopTranslator();
    };
  }, []);

  // A window opened from a picture or a note carries its text in the payload.
  useEffect(() => {
    const seed = typeof payload.text === 'string' ? payload.text : '';
    if (seed) useTranslator.getState().setSourceText(seed);
  }, [payload.text]);

  // The result follows the model down the pane, unless the person pinned it.
  useEffect(() => {
    const area = targetRef.current;
    if (area && !state.scrollLocked) area.scrollTop = area.scrollHeight;
  }, [state.targetText, state.scrollLocked]);

  // Opened from the menu, the field takes the caret: it is one thing to write.
  useEffect(() => {
    if (contextOpen) contextRef.current?.focus();
  }, [contextOpen]);

  /**
   * The file we will act on: the first picture among whatever was offered, or the
   * first file at all so the store can say why it is not usable. Silence is the
   * one answer that makes a person click the same button twice.
   */
  const pickFile = (files: FileList | null): File | null => {
    if (!files || files.length === 0) return null;
    return Array.from(files).find((file) => file.type.startsWith('image/')) ?? files[0];
  };

  const takeFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = pickFile(event.target.files);
    // Reset first: the same file chosen twice must fire change again.
    event.target.value = '';
    if (file) void state.readPicture(file);
  };

  const pasteText = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text) return;
      const joined = state.sourceText ? `${state.sourceText}\n${text}` : text;
      useTranslator.getState().setSourceText(joined.slice(0, TRANSLATOR_TEXT_MAX));
      sourceRef.current?.focus();
    } catch {
      state.dismissMessage();
      sourceRef.current?.focus();
      // The browser refused: Ctrl+V in the field does the same thing without asking.
    }
  };

  const copy = async (text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Nothing to do but say so — there is no second way to reach the clipboard.
    }
  };

  const onPaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const file = Array.from(event.clipboardData?.files ?? []).find((item) =>
      item.type.startsWith('image/'),
    );
    if (!file) return;
    event.preventDefault();
    void state.readPicture(file);
  };

  const modelChoices = state.providers;
  const currentModel = state.llm ?? state.defaultLlm ?? '';

  /**
   * Wiersz kontekstu kosztuje rząd ekranu, którego chcą obie panele — stoi więc
   * tylko wtedy, gdy coś znaczy: konto już coś w nim ma, albo człowiek właśnie
   * poprosił o niego z menu. `onFocus` w polu dokłada resztę: kasując ostatnią
   * literę nie można stracić pola spod kursora.
   */
  const contextVisible = contextOpen || state.context.trim() !== '';

  const saveDefaultPair = () =>
    state.setDefaultPair(state.source === TRANSLATOR_AUTO ? state.default_source : state.source, state.target);

  /**
   * Na telefonie model nie ma swojego miejsca na ekranie: parę języków, zdjęcie i
   * „Tłumacz” da się upchnąć w jednym rzędzie, a selektor modelu dokładał drugi — i
   * okno płaciło za to rzędem tekstu. Wybór wchodzi więc do tych samych kropek, z
   * odpowiedzią na zapytanie o zdrowie wprost w etykiecie wpisu.
   */
  const modelActions: RowMenuItem[] = narrow
    ? [
        ...modelChoices.map((provider) => ({
          label: `${provider.name} — ${provider.online ? 'dostępny' : 'brak odpowiedzi'}${
            state.llm === provider.alias ? ' ✓' : ''
          }`,
          onSelect: () => state.setLlm(provider.alias),
        })),
        {
          label: `Model domyślny serwisu${state.llm === null ? ' ✓' : ''}`,
          onSelect: () => state.setLlm(null),
        },
      ]
    : [];

  /**
   * Ustawienia okna pod kropkami w pasku. Wpis o kontekście znika, gdy wiersz
   * już wisi na ekranie — menu nie może mieć wpisu, który nic nie zmienia; stan
   * przełączników jest w samej etykiecie, żeby nie trzeba było ich otwierać, żeby
   * sprawdzić, czy stoją.
   */
  const barActions: RowMenuItem[] = [
    ...modelActions,
    ...(contextVisible ? [] : [{ label: 'Kontekst dla tłumacza', onSelect: () => setContextOpen(true) }]),
    {
      label: state.scrollLocked ? 'Auto-przewijanie wyniku: wyłączone' : 'Auto-przewijanie wyniku: włączone',
      onSelect: state.toggleScrollLock,
    },
    { label: 'Zapisz parę jako domyślną', onSelect: saveDefaultPair },
    { label: 'Przywróć parę domyślną', onSelect: state.applyDefaults },
  ];

  /**
   * Czynności lewego pola pod jego własnymi kropkami — wklejenie i kopiowanie ma
   * każdy, ale robi to raz na parę tłumaczeń, a zdjęcie (które zostało na wierzchu)
   * wpada do tego samego pola, więc przełącznik auto-tłumaczenia mieszka przy nim.
   */
  const sourceActions: RowMenuItem[] = [
    { label: 'Wklej ze schowka', onSelect: () => void pasteText() },
    { label: 'Kopiuj tekst źródłowy', onSelect: () => void copy(state.sourceText) },
    {
      label: state.ocr_auto ? 'Tłumacz po odczytaniu zdjęcia: włączone' : 'Tłumacz po odczytaniu zdjęcia: wyłączone',
      onSelect: state.toggleOcrAuto,
    },
    { label: 'Wyczyść pola', onSelect: () => state.clear(), danger: true },
  ];

  const statusClass =
    state.message?.kind === 'success'
      ? `${styles.status} ${styles.statusSuccess}`
      : state.message?.kind === 'error'
        ? `${styles.status} ${styles.statusError}`
        : styles.status;

  return (
    <div className={narrow ? `${styles.app} ${styles.narrow}` : styles.app} data-testid="translator">
      <div className={styles.bar}>
        <div className={styles.pair}>
          <select
            className={styles.select}
            aria-label="Język źródłowy"
            value={state.source}
            onChange={(event) => state.setSource(event.target.value)}
          >
            <option value={TRANSLATOR_AUTO}>Auto wykryj</option>
            {LANGUAGES.map((language) => (
              <option key={language.code} value={language.code}>
                {language.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            className={styles.icon}
            title="Zamień języki i teksty"
            aria-label="Zamień języki i teksty"
            onClick={state.swap}
          >
            ⇄
          </button>

          <select
            className={styles.select}
            aria-label="Język docelowy"
            value={state.target}
            onChange={(event) => state.setTarget(event.target.value)}
          >
            {LANGUAGES.map((language) => (
              <option key={language.code} value={language.code}>
                {language.label}
              </option>
            ))}
          </select>
        </div>

        <span className={styles.barSpacer} />

        {/* Na szerokim oknie model stoi w pasku — tu jest miejsce, a jego kropla
            zdrowia (zielona / czerwona) mówi więcej niż wpis w menu. */}
        {!narrow && (
          <div className={styles.model}>
            <span
              className={modelDot(state, currentModel)}
              title={modelTitle(state, currentModel)}
              aria-hidden="true"
            />
            <select
              className={styles.select}
              aria-label="Model"
              value={currentModel}
              onChange={(event) => state.setLlm(event.target.value || null)}
            >
              {modelChoices.length === 0 && <option value="">—</option>}
              {modelChoices.map((provider) => (
                <option key={provider.alias} value={provider.alias}>
                  {provider.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <RowMenu label="Ustawienia tłumacza" items={barActions} />
      </div>

      {contextVisible && (
        <div className={styles.contextRow} data-testid="context-row">
          <input
            ref={contextRef}
            className={state.context ? `${styles.context} ${styles.contextOn}` : styles.context}
            type="text"
            maxLength={TRANSLATOR_CONTEXT_MAX}
            placeholder="Kontekst dla tłumacza (opcjonalnie)"
            aria-label="Kontekst tłumaczenia"
            value={state.context}
            onChange={(event) => state.setContext(event.target.value)}
            onFocus={() => setContextOpen(true)}
          />
          <button
            type="button"
            className={styles.icon}
            title="Wyczyść kontekst i schowaj ten wiersz"
            aria-label="Wyczyść i ukryj kontekst"
            onClick={() => {
              state.setContext('');
              setContextOpen(false);
            }}
          >
            ✕
          </button>
        </div>
      )}

      <div className={styles.panes}>
        <section
          data-testid="pane-source"
          className={dropping ? `${styles.pane} ${styles.dropping}` : styles.pane}
          onDragOver={(event) => {
            if (Array.from(event.dataTransfer?.types ?? []).includes('Files')) {
              event.preventDefault();
              setDropping(true);
            }
          }}
          onDragLeave={() => setDropping(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDropping(false);
            const file = pickFile(event.dataTransfer?.files ?? null);
            if (file) void state.readPicture(file);
          }}
        >
          <div className={styles.tools}>
            <button
              type="button"
              className={styles.icon}
              title="Zdjęcie — model przepisze tekst"
              aria-label="Wybierz zdjęcie"
              disabled={state.reading}
              onClick={() => fileRef.current?.click()}
            >
              🖼️
            </button>
            <button
              type="button"
              className={styles.icon}
              title="Zrób zdjęcie"
              aria-label="Zrób zdjęcie"
              disabled={state.reading}
              onClick={() => cameraRef.current?.click()}
            >
              📷
            </button>
            <span className={styles.toolsSpacer} />
            {/* Licznik źródła pojechał za zdjęciem, licznik wyniku — za „Tłumacz”:
                oba pola mają dzięki temu tekst od górnej krawędzi do dolnej. */}
            <span className={styles.countInline}>
              {state.sourceText.length} / {TRANSLATOR_TEXT_MAX} znaków
            </span>
            <RowMenu label="Czynności tekstu źródłowego" items={sourceActions} />
          </div>

          {state.picture && (
            <div
              className={
                state.picture.state === 'done'
                  ? `${styles.strip} ${styles.stripDone}`
                  : state.picture.state === 'failed'
                    ? `${styles.strip} ${styles.stripFailed}`
                    : styles.strip
              }
            >
              {state.picture.thumb && <img className={styles.thumb} src={state.picture.thumb} alt="" />}
              <div className={styles.stripMeta}>
                <span className={styles.stripName}>{state.picture.name}</span>
                <span className={styles.stripNote}>{state.picture.note}</span>
              </div>
              <span className={styles.toolsSpacer} />
              <button type="button" className={styles.icon} title="Ukryj podgląd" aria-label="Ukryj podgląd zdjęcia" onClick={state.closePicture}>
                ✕
              </button>
            </div>
          )}

          <textarea
            ref={sourceRef}
            className={styles.area}
            placeholder="Wpisz tekst do przetłumaczenia… albo upuść tutaj zdjęcie"
            maxLength={TRANSLATOR_TEXT_MAX}
            value={state.sourceText}
            onChange={(event) => state.setSourceText(event.target.value)}
            onPaste={onPaste}
            onKeyDown={(event) => {
              if (event.ctrlKey && event.key === 'Enter') {
                event.preventDefault();
                void state.translate();
              }
            }}
          />

        </section>

        <section className={styles.pane}>
          <div className={styles.tools}>
            <button
              type="button"
              className={styles.icon}
              title="Kopiuj tłumaczenie"
              aria-label="Kopiuj tłumaczenie"
              onClick={() => void copy(state.targetText)}
            >
              📋
            </button>
            <span className={styles.toolsSpacer} />
            {/* Licznik wyniku pojechał do tego rzędu: osobny pasek na dole mówił to
                samo i zabierał linijkę tłumaczenia. */}
            <span className={styles.countInline}>{state.targetText.length} znaków</span>
            <button
              type="button"
              className={styles.buttonPrimary}
              onClick={() => void state.translate()}
              disabled={!state.translating && state.sourceText.trim() === ''}
            >
              {state.translating ? 'Anuluj…' : 'Tłumacz'}
            </button>
          </div>

          <textarea
            ref={targetRef}
            className={styles.area}
            placeholder="Tłumaczenie pojawi się tutaj…"
            readOnly
            value={state.targetText}
            aria-label="Tłumaczenie"
          />
        </section>
      </div>

      <div className={statusClass} role="status" aria-live="polite">
        {state.message?.text ?? ''}
      </div>

      <input ref={fileRef} type="file" accept="image/*" hidden onChange={takeFile} />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={takeFile} />
    </div>
  );
}

/** Green / red / grey: answered, did not answer, still unknown. */
function modelDot(state: ReturnType<typeof useTranslator.getState>, alias: string): string {
  if (!alias || !state.statusLoaded) return styles.dot;
  const provider = state.providers.find((item) => item.alias === alias);
  if (!provider) return styles.dot;
  return provider.online ? `${styles.dot} ${styles.dotOn}` : `${styles.dot} ${styles.dotOff}`;
}

function modelTitle(state: ReturnType<typeof useTranslator.getState>, alias: string): string {
  const provider = state.providers.find((item) => item.alias === alias);
  if (!alias || !provider) return 'Model: jeszcze nieznany';
  return `${provider.name} — ${provider.online ? 'dostępny' : 'niedostępny (brak odpowiedzi)'}`;
}
