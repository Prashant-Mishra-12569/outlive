import { defineConfig } from 'wxt';
import { oneSpelling } from '../../packages/ui/one-spelling';
import { EXTENSION_KEY } from '../../packages/ui/src/extension-id';
import { PAGES } from './src/requests';

// Chrome's permission question cannot be clicked by a script. The build for
// automatic tests therefore has localhost allowed from the start. Nothing else
// differs, and it goes to its own folder.
export default defineConfig({
  vite: () => ({ plugins: [oneSpelling()], worker: { plugins: () => [oneSpelling()] } }),
  modules: ['@wxt-dev/module-react'],
  imports: false,
  outDir: 'dist',
  outDirTemplate: '{{browser}}-mv{{manifestVersion}}{{modeSuffix}}',
  manifestVersion: 3,
  manifest: ({ mode }) => {
    const forTests = mode.startsWith('for-tests');
    return {
      name: forTests ? 'Outlive (automatic tests)' : 'Outlive',
      description: 'Move your tokens out of a Stellar passkey wallet after its website is gone.',
      key: EXTENSION_KEY,
      minimum_chrome_version: '122',
      permissions: ['storage'],
      optional_host_permissions: ['https://*/*', 'http://localhost/*'],
      ...(forTests && { host_permissions: ['http://localhost/*'] }),
      externally_connectable: { matches: PAGES },
      action: { default_title: 'Open Outlive' },
    };
  },
});
