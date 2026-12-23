const $ = (id) => document.getElementById(id);
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const say = (text) => { $('out').textContent = text; };
const origin = (site) => (site === 'localhost' ? 'http://localhost/*' : `https://${site}/*`);

$('allow').onclick = async () => {
  const ok = await chrome.permissions.request({ origins: [origin($('site').value.trim())] });
  say(ok ? 'Allowed. Now press 2.' : 'Not allowed. Nothing was read.');
};

$('use').onclick = async () => {
  const site = $('site').value.trim();
  // A deleted site can still get an answer from its host, such as 404. Only a
  // page that really loads means that the site is alive.
  const answer = await fetch(origin(site).replace('/*', site === 'localhost' ? ':4173/' : '/'), { cache: 'no-store' })
    .then((r) => r, () => undefined);
  const alive = answer?.ok === true;
  try {
    const c = await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rpId: site,
        userVerification: 'required',
      },
    });
    const auth = new Uint8Array(c.response.authenticatorData);
    const want = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(site)));
    const right = hex(auth.slice(0, 32)) === want;
    const verified = (auth[32] & 4) === 4;
    say([
      right && verified && !alive ? 'PASS' : 'FAIL',
      `site is up: ${alive ? 'yes, stop it first' : `no, ${answer ? `its host answers ${answer.status}` : 'nothing answers'}`}`,
      `signed for the dead site: ${right ? 'yes' : 'no'}`,
      `finger or PIN checked: ${verified ? 'yes' : 'no'}`,
      `signed from: ${JSON.parse(new TextDecoder().decode(c.response.clientDataJSON)).origin}`,
      `passkey: ${c.id}`,
    ].join('\n'));
  } catch (e) {
    say(`FAIL\n${e.name}: ${e.message}`);
  }
};
