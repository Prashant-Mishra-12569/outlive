import { useState } from 'react';

/** Phone browsers cannot run the extension. This says so before anyone starts, and gives a way to go on. */
export const isPhone = () => /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

export function NeedsComputer({ onGoOn }: { onGoOn: () => void }) {
  const [said, setSaid] = useState('');
  const send = async () => {
    const url = `${location.origin}/rescue`;
    try {
      if (navigator.share) await navigator.share({ title: 'Outlive', text: 'Open this on a computer, in Chrome', url });
      else { await navigator.clipboard.writeText(url); setSaid('The link is copied. Send it to yourself.'); }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setSaid(`Open this address on your computer: ${url}`);
    }
  };
  return (
    <section className="computer">
      <h1>The rescue needs a computer</h1>
      <p className="soft">Phone browsers cannot run our extension yet. Your passkey is safe where it is, and you will use this phone in a moment.</p>
      <div className="sheet">
        <h2>Do this next</h2>
        <ol className="rows">
          <li>Open Outlive in Chrome on a computer</li>
          <li>Add the rescue extension there</li>
          <li>When Chrome shows a code, scan it with this phone. Turn on Bluetooth on both</li>
        </ol>
        <button className="main" onClick={() => void send()}>Send the link to myself</button>
        {said && <p className="good" role="status">{said}</p>}
      </div>
      <a className="button" href="/try">Try it here with a test wallet</a>
      <button onClick={onGoOn}>I am on a computer</button>
    </section>
  );
}
