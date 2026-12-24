import { useEffect, useState } from 'react';
import { hasExtension, type Extension } from './extension';

/** Is our extension in this browser, and new enough? Undefined while we ask. Looks again when the person comes back to this tab. */
export function useExtension(): Extension | undefined {
  const [there, setThere] = useState<Extension>();
  useEffect(() => {
    let on = true;
    const look = () => void hasExtension().then((is) => { if (on) setThere(is); });
    look();
    addEventListener('focus', look);
    return () => { on = false; removeEventListener('focus', look); };
  }, []);
  return there;
}

/** How to add the extension. It is the same everywhere on our page. */
export function Install({ old = false }: { old?: boolean }) {
  return (
    <ol className="rows">
      {old && <li><span>First take the old one away: open this address in a new tab, find Outlive and press "Remove".<CopyLine text="chrome://extensions" /></span></li>}
      <li><span>Download it. Then open your Downloads folder and unpack the file. On Windows: right-click it, then "Extract All".<a className="button small" href="/outlive-extension.zip" download>Download the extension</a></span></li>
      <li><span>Open a new tab in Chrome and go to this address. Turn on "Developer mode" at the top right.<CopyLine text="chrome://extensions" /></span></li>
      <li><span>Press "Load unpacked" at the top left and choose the folder that you just unpacked. Then come back here.</span></li>
    </ol>
  );
}

/** Chrome does not let a page link to its own settings, so the person pastes the address. */
function CopyLine({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="copy-line"><code>{text}</code><button type="button" className="small" onClick={() => {
      void navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
    }}>{copied ? 'Copied' : 'Copy'}</button></span>
  );
}
