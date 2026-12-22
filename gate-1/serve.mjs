// A tiny "wallet website" that you will switch off. Run: node gate-1/serve.mjs
import { createServer } from 'node:http';

const page = `<!doctype html><meta charset="utf-8"><title>Wallet that will die</title>
<style>body{font:18px/1.5 system-ui;max-width:520px;margin:12vh auto;padding:0 20px}button{font:inherit;padding:12px 18px}</style>
<h1>Wallet that will die</h1><p>Make a passkey here. Then stop this site.</p>
<button id="make">Make a passkey</button><p id="out" role="status"></p>
<script>
make.onclick = async () => {
  try {
    const c = await navigator.credentials.create({ publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { id: location.hostname, name: 'Wallet that will die' },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'outlive-test', displayName: 'Outlive test' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' } } });
    out.textContent = 'Passkey made: ' + c.id.slice(0, 12) + '… Now press Ctrl+C in the terminal.';
  } catch (e) { out.textContent = e.name + ': ' + e.message; }
};
</script>`;

const port = Number(process.env.PORT ?? 4173);
createServer((_, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(page);
}).listen(port, 'localhost', () => console.log(`Open http://localhost:${port} and make a passkey`));
