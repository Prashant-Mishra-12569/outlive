/** The day we last opened Phoenix's website by hand. A browser cannot read another website, so this is not live. */
export const CHECKED = '25 December 2026';

/** Only what we saw ourselves, with the day. Phoenix's own website always comes first. */
export function PhoenixSite() {
  return (
    <>
      <p className="soft">
        <b>Try Phoenix’s own website first.</b> Use our page if it does not work for you. Their website was paused on 22 and 23 December 2026. It is back.
        {' '}On {CHECKED} we opened it without a wallet, and its Pools page listed no pools for us. Its contracts still answer.
      </p>
      <a className="button small" href="https://app.phoenix-hub.io" target="_blank" rel="noreferrer">Open Phoenix’s website</a>
    </>
  );
}
