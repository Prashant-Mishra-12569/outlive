import { useEffect, useRef, useState } from 'react';
import type { MoneyNetwork } from '@outlive/ui';
import { WrongNetwork } from './varial';

/** What to do again when the wallet app shows the right network. */
interface Waiting { network: MoneyNetwork; again: () => void }

/**
 * `caught` looks at an error. When the wallet app was on the wrong network, it shows the steps and does the same
 * again after the person has switched. Then it says true, and nobody has to explain the error.
 */
export function useNetworkSwitch() {
  const [waiting, setWaiting] = useState<Waiting>();
  return {
    /** Nothing else may start while this waits, or it would go on later with something that the person has changed. */
    waits: waiting ? `Waiting for “${waiting.network.inVarial}” in Varial…` : '',
    stop: () => setWaiting(undefined),
    caught: (e: unknown, again: () => void) => {
      if (!(e instanceof WrongNetwork)) return false;
      setWaiting({ network: e.need, again });
      return true;
    },
    steps: waiting && <SwitchNetwork network={waiting.network} onStop={() => setWaiting(undefined)} onRight={() => { setWaiting(undefined); waiting.again(); }} />,
  };
}

/** A website cannot change the network of a wallet app. So we say how, watch for it, and go on by ourselves. */
function SwitchNetwork({ network, onRight, onStop }: { network: MoneyNetwork; onRight: () => void; onStop: () => void }) {
  const go = useRef(onRight);
  useEffect(() => { go.current = onRight; });
  useEffect(() => {
    let on = true;
    const look = async () => {
      const right = await import('./new-wallet').then((m) => m.showsNetwork(network)).catch(() => false);
      if (!on) return;
      if (right) go.current();
      else setTimeout(() => { if (on) void look(); }, 1200);
    };
    void look();
    return () => { on = false; };
  }, [network]);
  return (
    <div className="warning" role="alert">
      <h2>Switch Varial to “{network.inVarial}”</h2>
      <p>Open Varial and choose “{network.inVarial}”. Then this page goes on by itself.</p>
      <details>
        <summary>Where do I find it?</summary>
        <p className="soft">Varial is at the top right of Chrome, or behind the puzzle piece. Press the name of the network near the top of its window, or look in its settings for “Network”. No website can change it for you.</p>
      </details>
      <button className="quiet" onClick={onStop}>Stop</button>
    </div>
  );
}
