import { VARIAL } from './varial';

/** Somebody runs this page on their own computer, because the online one is gone. The wallet app does not sign there at first. */
export function OwnComputer() {
  if (location.protocol === 'https:') return null;
  return (
    <details>
      <summary>{VARIAL} says that this page is not secure?</summary>
      <p className="soft">This page runs on your own computer, so it has no certificate. In Varial open Settings, Security, Advanced settings, and switch on “Connect to domain without SSL certificate”. Switch it off again when you are finished.</p>
    </details>
  );
}
