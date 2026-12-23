import { useId, useState } from 'react';
import './address-box.css';

const FORM = /^[GC][A-Z2-7]{55}$/;

/** What is wrong with this text, in plain words. Undefined means that it has the form of an address. */
export function wrongWith(text: string, ifSite = 'Press “Rescue a passkey wallet” below, and use it there.'): string | undefined {
  if (FORM.test(text)) return undefined;
  if (!text) return 'Paste an address first. It starts with G or C.';
  if (/^S[A-Z2-7]{55}$/.test(text)) return 'This is a secret key. Never paste it into a website. We removed it and sent it nowhere.';
  if (/^\S+\.[a-z]{2,}(\/\S*)?$/i.test(text)) return `This is the name of a website. ${ifSite}`;
  return 'A Stellar address starts with G or C and has 56 letters and numbers. Copy it again.';
}

export function AddressBox({ button, onAsk, busy, ifSite }: { button: string; onAsk: (address: string) => string | void; busy?: boolean; ifSite?: string }) {
  const [text, setText] = useState(''), [said, setSaid] = useState<{ right: boolean; text: string }>();
  const help = useId();
  return (
    <form className="ask" noValidate onSubmit={(e) => {
      e.preventDefault();
      if (busy) return;
      const address = text.trim(), wrong = wrongWith(address, ifSite);
      if (address.startsWith('S') && wrong?.startsWith('This is a secret')) setText('');
      const answer = wrong ? undefined : onAsk(address);
      setSaid(wrong ? { right: false, text: wrong } : answer ? { right: true, text: answer } : undefined);
    }}>
      <input aria-label="Stellar address" aria-describedby={help} aria-invalid={(said && !said.right) || undefined} placeholder="Paste a Stellar address" value={text} autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={(e) => { setText(e.target.value); setSaid(undefined); }} />
      <button className="main" aria-disabled={busy || undefined}>{busy ? 'Looking…' : button}</button>
      <p id={help} role="status" className={said ? (said.right ? 'right' : 'wrong') : 'soft'}>{said?.text ?? 'Free to look. No sign-in, no wallet needed.'}</p>
    </form>
  );
}
