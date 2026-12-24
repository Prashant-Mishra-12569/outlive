import { Pill } from '@outlive/ui';
import { Install, useExtension } from './Install';
import { SECURITY } from './links';
import { isPhone } from './NeedsComputer';
import { SendLink } from './SendLink';

/** The person pressed "look again", and the page loaded again. */
const lookedAgain = () => (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'reload';

/** The page behind "Get the extension" at the top of every page. */
export function GetExtension() {
  const is = useExtension(), there = is === 'ready', old = is === 'old', phone = isPhone();
  return (
    <section className="sheet">
      <h1>{there ? 'The Outlive extension is ready' : old ? 'Your Outlive extension is too old' : 'Get the Outlive extension'}</h1>
      {there ? (
        <>
          <Pill is="works">It is in this browser</Pill>
          <p className="soft">You can start a rescue now. You need the passkey of your old wallet, and a new wallet for your tokens.</p>
          <a className="button main" href="/rescue">Rescue a wallet</a>
          <details><summary>Add it again, or get the newest version</summary>
            <Install old />
          </details>
        </>
      ) : (
        <>
          {old && <p className="warning">This page needs the new one. Nothing is lost, it takes about a minute.</p>}
          <p className="soft">A passkey opens only on the website that made it. When that website is gone, this extension can still ask for your passkey.</p>
          {phone ? (
            <>
              <p className="warning">Phone browsers cannot run it. Open this page in Chrome on a computer. Your passkey can stay on this phone.</p>
              <SendLink path="/extension" />
            </>
          ) : (
            <>
              <Install old={old} />
              {is === 'missing' && lookedAgain() && <p className="warning" role="status">We still cannot find it. On the page of step 2, is Outlive in the list, and is it switched on? In step 3, choose the folder that holds the file "manifest.json".</p>}
              <button onClick={() => location.reload()}>I added it, look again</button>
            </>
          )}
          <a className="button quiet" href="/try">Try a rescue without the extension</a>
        </>
      )}
      <p className="soft">It is not in the Chrome store yet, so it needs these steps. It starts without permission for any website, and you can remove it afterwards.</p>
      <a className="button quiet" href={SECURITY}>How we keep it safe</a>
    </section>
  );
}
