import type { MaskedEmail } from '../core/types';
import { AliasRow } from './components/AliasRow';
import { Footer } from './components/Footer';
import './App.css';

// STUB DATA for milestone 1. Replaced by the cached list from storage in milestone 2.
const NOW = new Date();
const SAMPLE: MaskedEmail = {
  id: 'sample',
  email: 'github.k3m9x@fastmail.com',
  state: 'enabled',
  forDomain: 'https://github.com',
  description: 'Work account',
  lastMessageAt: new Date(NOW.getTime() - 2 * 86_400_000).toISOString(),
  createdAt: '2025-03-12T10:00:00Z',
  createdBy: 'sample',
  url: null,
};

export function App() {
  return (
    <div className="popup">
      <main className="popup__list">
        <ul className="popup__rows">
          <AliasRow alias={SAMPLE} now={NOW} />
        </ul>
      </main>
      <Footer syncText="Synced 1 min ago" />
    </div>
  );
}
