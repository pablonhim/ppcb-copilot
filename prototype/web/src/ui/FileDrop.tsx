/**
 * The upload dropzone — a real drop target, a real button, and a real
 * validator.
 *
 * It used to be a dashed rectangle with a sentence in it. The server has always
 * accepted a genuine upload (`filename` + `contentBase64`); neither client ever
 * sent one, so every "upload" was really a pick from the sample corpus, and the
 * rectangle advertised something that could not be done.
 *
 * Three things it has to get right beyond drag and drop:
 *
 *  1. REFUSE BEFORE ENCODING. Reading a 50 MB file to base64 takes real time and
 *     memory, and posting it takes more. The size, the name and the extension
 *     are checked against the limits the SERVER served, in the server's own
 *     wording, before a byte is read.
 *  2. STAY REACHABLE WITHOUT A MOUSE. Dropping a file is not the only way in:
 *     the zone is a button, focusable, and Enter or Space opens the picker.
 *  3. SAY WHAT IS ATTACHED. Once a file is chosen the zone stops advertising and
 *     reports the name and size, with a way to take it back off.
 */
import { useCallback, useId, useRef, useState } from 'react';
import { T } from '../shell/adminI18n';

export interface UploadOptions {
  maxBytes: number;
  maxFilenameChars: number;
  extensions: string[];
  samples: string[];
}

export interface PickedFile { filename: string; contentBase64: string; bytes: number }

export const prettyBytes = (n: number): string => (n >= 1048576
  ? `${(n / 1048576).toFixed(1)} MB`
  : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * PPCBank's own upload rules, quoted from the CBS check dialog in the user guide
 * it supplied, and the same three saveUpload() enforces. Staff are already
 * trained on this wording, so the form uses it rather than inventing its own.
 */
export function rejectReason(file: File, o: UploadOptions): string | null {
  const dot = file.name.lastIndexOf('.');
  const ext = dot < 0 ? '' : file.name.slice(dot).toLowerCase();
  if (!o.extensions.includes(ext)) {
    return `${ext || 'that'} is not a readable format — ${o.extensions.join(', ')} only`;
  }
  if (file.name.length > o.maxFilenameChars) {
    return `file name is ${file.name.length} characters — the limit is ${o.maxFilenameChars}`;
  }
  if (/[^\w.\- ()]/.test(file.name)) {
    return 'file name contains special characters — use letters, digits, spaces, dot, hyphen, '
      + 'underscore and brackets only';
  }
  if (file.size > o.maxBytes) {
    return `file is ${prettyBytes(file.size)} — the limit is ${o.maxBytes / 1048576} MB`;
  }
  if (file.size === 0) return 'that file is empty';
  return null;
}

/** FileReader rather than arrayBuffer + btoa: btoa on a 50 MB string overflows. */
export function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(new Error('the file could not be read'));
    r.onload = () => {
      const url = String(r.result || '');
      const comma = url.indexOf(',');
      resolve(comma < 0 ? '' : url.slice(comma + 1));
    };
    r.readAsDataURL(file);
  });
}

export function FileDrop({ options, picked, onPick, onClear, disabled }: {
  options: UploadOptions;
  picked: PickedFile | null;
  onPick: (f: PickedFile) => void;
  onClear: () => void;
  disabled?: boolean;
}) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  /* dragenter/dragleave fire for every child element the pointer crosses, so a
   * boolean flickers. Counting entries and exits is what keeps the highlight on
   * while the pointer moves across the text inside the zone. */
  const depth = useRef(0);

  const take = useCallback(async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const why = rejectReason(file, options);
    if (why) { setError(why); return; }
    setReading(true);
    try {
      onPick({ filename: file.name, contentBase64: await readAsBase64(file), bytes: file.size });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setReading(false); }
  }, [options, onPick]);

  const open = () => { if (!disabled) input.current?.click(); };

  const dropProps = {
    onDragEnter: (e: React.DragEvent) => {
      e.preventDefault(); depth.current += 1; if (!disabled) setOver(true);
    },
    onDragOver: (e: React.DragEvent) => {
      // Without preventDefault here the browser navigates to the file instead.
      e.preventDefault();
      if (!disabled) e.dataTransfer.dropEffect = 'copy';
    },
    onDragLeave: (e: React.DragEvent) => {
      e.preventDefault(); depth.current -= 1; if (depth.current <= 0) { depth.current = 0; setOver(false); }
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault(); depth.current = 0; setOver(false);
      if (disabled) return;
      // Only ever the first: the form is one revision of one document.
      void take(e.dataTransfer.files?.[0]);
    },
  };

  const cls = `dropzone${over ? ' over' : ''}${picked ? ' has' : ''}`;

  return (
    <>
      <input ref={input} id={inputId} type="file" hidden accept={options.extensions.join(',')}
        onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ''; }} />

      {picked ? (
        <div className={cls} {...dropProps}>
          <span className="fic" aria-hidden="true">📄</span>
          <span className="fnm">{picked.filename}<br />
            <span className="fsz">{prettyBytes(picked.bytes)} · READY TO SUBMIT · A CONTENT HASH IS
              {' '}COMPUTED ON UPLOAD (EC-07)</span>
          </span>
          <button type="button" className="drop-x" onClick={open}>{T('Replace')}</button>
          <button type="button" className="drop-x" onClick={() => { setError(null); onClear(); }}>Remove</button>
        </div>
      ) : (
        <div className={cls} {...dropProps}
          role="button" tabIndex={disabled ? -1 : 0}
          aria-label="Drop a document here, or press Enter to browse"
          onClick={open}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } }}>
          {reading ? <>Reading the file…</> : (
            <>
              ⬆ &nbsp;<b>Drop a document here</b> or click to browse —
              {' '}{options.extensions.join(', ')} · max {options.maxBytes / 1048576} MB<br />
              <span className="mono" style={{ fontSize: '9.5px' }}>
                A CONTENT HASH IS COMPUTED ON UPLOAD — A DUPLICATE IS WARNED, NOT DOUBLE-INDEXED (EC-07)
                {' '}· OR PICK FROM THE SAMPLE CORPUS BELOW
              </span>
            </>
          )}
          {error ? <div className="drop-err">{error}</div> : null}
        </div>
      )}
      {picked && error ? <div className="drop-err">{error}</div> : null}
    </>
  );
}
