import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const base = pathToFileURL('extension/').href;
const { version } = JSON.parse(readFileSync('extension/manifest.json', 'utf8'));

// Supply the Firefox runtime messages before each page loads its own script.
function page(name, runtime) {
  const html = readFileSync(`extension/${name}.html`, 'utf8');
  const head = `<head><base href="${base}"><script>${runtime}</script>`;
  writeFileSync(join(process.env.TMP, `${name}.html`), html.replace('<head>', head));
}

page('setup', `
  const host = { installed: false, error: 'Host not installed', version: '${version}', bluetooth: false };
  const browser = { runtime: {
    sendMessage: async () => host
  } };
`);

const codes = {};
for (const cmd of ['create', 'get']) {
  codes[cmd] = execFileSync('qrencode', ['-t', 'SVG', '-l', 'H', '-o', '-', `Phone Passkeys demo: ${cmd}`], { encoding: 'utf8' });
}

page('dialog', `
  const codes = ${JSON.stringify(codes)};
  let update;
  const browser = { runtime: { connect: () => ({
    onMessage: { addListener(listener) { update = listener; } },
    onDisconnect: { addListener() {} }
  }) } };
  function request(cmd) {
    update({ type: 'update', cmd, rpId: 'shop.example', state: 'waiting', qrSvg: codes[cmd] });
    return document.getElementById('qr-img').decode();
  }
`);
