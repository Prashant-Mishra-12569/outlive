import { createRoot } from 'react-dom/client';
import { Page } from '@outlive/ui';
import { App } from '../../src/App';

createRoot(document.getElementById('root')!).render(<Page><App /></Page>);
