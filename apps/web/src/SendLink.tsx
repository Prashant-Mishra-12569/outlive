import { useState } from 'react';

/** A phone cannot go on here, so the person sends the page to their computer. */
export function SendLink({ path }: { path: string }) {
  const [said, setSaid] = useState('');
  const send = async () => {
    const url = `${location.origin}${path}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Outlive', text: 'Open this on a computer, in Chrome', url });
      else { await navigator.clipboard.writeText(url); setSaid('The link is copied. Send it to yourself.'); }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setSaid(`Open this address on your computer: ${url}`);
    }
  };
  return (
    <>
      <button className="main" onClick={() => void send()}>Send the link to myself</button>
      {said && <p className="good" role="status">{said}</p>}
    </>
  );
}
