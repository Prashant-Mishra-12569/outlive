// The screen of Tea Caddy, a small test wallet. wallet.js does the work.
import { balance, canLogIn, canReceive, isAddress, logIn, logOut, makeWallet, sendXlm } from './wallet.js';

const $ = (id) => document.getElementById(id);
const link = (hash) => `https://stellar.expert/explorer/testnet/tx/${hash}`;
const say = (text, wrong = false, where = 'status') => { $(where).textContent = text; $(where).classList.toggle('problem', wrong); };
const xlm = (n) => `${n / 10_000_000n}.${String(n % 10_000_000n).padStart(7, '0')}`.replace(/\.?0+$/, '');
const mark = (step, state) => { delete $(step).dataset.now; delete $(step).dataset.done; if (state) $(step).dataset[state] = ''; };
let holds = 0n;

/** What went wrong, in plain words. The first error often hides inside another one. */
function why(error) {
  const all = [];
  for (let e = error; e && all.length < 6; e = e.cause) all.push(`${e.name}: ${e.message}`);
  const text = all.join('\n');
  if (/NotAllowedError|AbortError|TimeoutError/.test(text)) return 'the passkey was not used. Nothing happened, so you can try again.';
  if (/WalletProvenance|WalletOwnership|WalletCode/.test(text)) return 'we do not know this passkey here. Log in with the browser that made the wallet, within 7 days.';
  if (/not found on-chain/.test(text)) return 'we cannot find this wallet on Stellar testnet. Check your internet and try again.';
  if (/CONSTRAINT|NotSupportedError|AUTHENTICATOR/i.test(text)) return 'this device cannot keep a passkey. Try another browser, or use your phone.';
  if (/fetch|network|timed out|timeout|status code|NOT_FOUND|TRY_AGAIN/i.test(text)) return 'Stellar testnet did not answer. Check your internet and try again.';
  return error.message;
}

async function showBalance(address) {
  holds = await balance(address);
  $('balance').textContent = `${xlm(holds)} XLM`;
}

async function open({ address, createTx, fundTx }) {
  await showBalance(address);
  $('address').textContent = address;
  Object.assign($('wallet').dataset, { createTx, ...(fundTx && { fundTx }) });
  $('create-link').href = link(createTx);
  if (fundTx) $('fund-link').href = link(fundTx);
  $('fund-link').hidden = !fundTx;
  $('start').hidden = true;
  $('wallet').hidden = false;
  document.documentElement.dataset.open = '';
  $('holds').focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

const buttons = () => document.querySelectorAll('#actions button');
/** One thing at a time, and every failure ends in words and a button that works again. */
async function run(work) {
  buttons().forEach((b) => { b.disabled = true; });
  try { await work(); } catch (e) {
    $('steps').hidden = true;
    say(`That did not work: ${why(e)}`, true);
  } finally { buttons().forEach((b) => { b.disabled = false; }); }
}

$('make').onclick = () => run(async () => {
  mark('step-passkey', 'now'); mark('step-create'); mark('step-fill');
  $('steps').hidden = false;
  say('Your browser asks for your passkey now.');
  const made = await makeWallet({
    onPasskey: () => {
      mark('step-passkey', 'done'); mark('step-create', 'now'); mark('step-fill', 'now');
      say('Thank you. This takes about 10 seconds.');
    },
    onCreated: () => mark('step-create', 'done'),
    onFilled: () => mark('step-fill', 'done'),
  });
  await open(made);
  say('Your wallet is ready.');
});

$('login').onclick = () => run(async () => {
  $('steps').hidden = true;
  say('Your browser asks for your passkey now.');
  await open(await logIn());
  say('Welcome back. Your wallet is ready.');
});

$('logout').onclick = async () => {
  await logOut();
  location.reload();
};

$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('address').textContent);
    $('copy').textContent = 'Copied';
  } catch {
    // Some browsers say no. Then the address is at least selected.
    getSelection().selectAllChildren($('address'));
    $('copy').textContent = 'Selected';
  }
  setTimeout(() => { $('copy').textContent = 'Copy'; }, 2000);
};

/** Says what is wrong with the form, or nothing. */
function checkForm(to, amount) {
  if (!isAddress(to)) return ['to', 'This is not a Stellar address. It starts with G or C and has 56 characters.'];
  if (to === $('address').textContent) return ['to', 'This is your own address. Type another one.'];
  if (!/^\d{1,9}(\.\d{1,7})?$/.test(amount) || !/[1-9]/.test(amount)) return ['amount', 'Type an amount, for example 10 or 2.5'];
  const [whole, part = ''] = amount.split('.');
  if (BigInt(whole + part.padEnd(7, '0')) > holds) return ['amount', `You have ${xlm(holds)} XLM. Type a smaller amount.`];
  return undefined;
}

$('send').onsubmit = async (event) => {
  event.preventDefault();
  const tell = (text, wrong) => say(text, wrong, 'send-status');
  const to = $('to').value.trim();
  const amount = $('amount').value.trim().replace(',', '.');
  const wrong = checkForm(to, amount);
  if (wrong) { tell(wrong[1], true); $(wrong[0]).focus(); return; }
  const fields = [...$('send').elements, $('logout')];
  fields.forEach((f) => { f.disabled = true; });
  try {
    tell('Your browser asks for your passkey now.');
    if (!await canReceive(to)) { tell('This address is not on Stellar testnet yet, so it cannot receive XLM.', true); return; }
    const hash = await sendXlm(to, amount, () => tell('Sending it. This takes about 5 seconds.'));
    await showBalance($('address').textContent);
    const see = Object.assign(document.createElement('a'), { href: link(hash), target: '_blank', rel: 'noopener', textContent: 'See the transaction' });
    tell(`You sent ${amount} XLM. `);
    $('send-status').append(see);
    $('send').reset();
  } catch (e) {
    tell(`That did not work: ${why(e)}`, true);
  } finally { fields.forEach((f) => { f.disabled = false; }); }
};

// Money can also move while this page is in the background.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !$('wallet').hidden) showBalance($('address').textContent).catch(() => {});
});

if (canLogIn) {
  $('login').hidden = false;
  $('make').classList.remove('main');
  $('make').textContent = 'Make a new wallet';
}
if (globalThis.PublicKeyCredential) $('actions').hidden = false;
else say('This browser cannot use passkeys here. Please open this page in a new Chrome, Edge, Safari or Firefox.', true);
