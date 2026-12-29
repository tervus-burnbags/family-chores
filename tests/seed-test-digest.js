// tests/seed-test-digest.js
// Seeds the TEST Firebase database with sample daily digest records.
// Never touches the real family database.
//
//   node tests/seed-test-digest.js

const { initializeApp } = require('firebase/app');
const { getAuth, signInAnonymously } = require('firebase/auth');
const { getDatabase, ref, set } = require('firebase/database');

const FAMILY_CODE = process.env.FAMILY_CODE || 'TESTFAM1';

const firebaseConfig = {
  apiKey: "AIzaSyADHbvgo1HAj8aAIIh-gKcYg0Ly5GPkwTE",
  authDomain: "family-hub-test-8f868.firebaseapp.com",
  databaseURL: "https://family-hub-test-8f868-default-rtdb.firebaseio.com",
  projectId: "family-hub-test-8f868",
  storageBucket: "family-hub-test-8f868.firebasestorage.app",
  messagingSenderId: "1035088793252",
  appId: "1:1035088793252:web:153a55fdc8957787526031"
};

const days = {
  '2026-12-28': {
    date: '2026-12-28',
    generatedAt: Date.UTC(2026, 11, 28, 11, 30, 0),
    quiet: ['schools'],
    items: {
      dig_prev00000001: {
        id: 'dig_prev00000001',
        order: 0,
        topic: 'charlotte',
        headline: 'Previous day Charlotte transit update',
        summary: 'City council reviewed bus corridor upgrades for the coming quarter. Final votes are set for mid-January.',
        url: 'https://example.com/clt-transit',
        source: 'WFAE',
        publishedAt: '2026-12-28'
      }
    }
  },
  '2026-12-29': {
    date: '2026-12-29',
    generatedAt: Date.UTC(2026, 11, 29, 11, 32, 0),
    quiet: ['schools', 'bengals'],
    items: {
      dig_world0000001: {
        id: 'dig_world0000001',
        order: 0,
        topic: 'world',
        headline: 'Global trade agreement reaches final draft',
        summary: 'Negotiators finalized tariff reductions across twelve participating nations. Ratification votes begin in February.',
        url: 'https://example.com/world-trade',
        source: 'AP News',
        publishedAt: '2026-12-29',
        more: [{ source: 'BBC <b>', url: 'https://example.org/trade' }, { source: 'Bad link', url: 'javascript:alert(1)' }]
      },
      dig_ai0000000001: {
        id: 'dig_ai0000000001',
        order: 1,
        topic: 'ai',
        headline: 'New open-weights reasoning model benchmarks released',
        summary: 'Researchers published a compact model matching larger systems on coding tasks. Weights are available under an Apache license.',
        url: 'https://example.com/ai-model',
        source: 'Ars Technica',
        publishedAt: '2026-12-29',
        update: true
      },
      dig_escape000001: {
        id: 'dig_escape000001',
        order: 2,
        topic: 'ai',
        headline: '<script>alert("xss")</script> & "quoted" headline',
        summary: 'Summary with <b>tags</b> must render literally.',
        url: 'javascript:alert(1)',
        source: '<i>SafeSource</i>',
        publishedAt: '2026-12-28'
      },
      dig_gators000001: {
        id: 'dig_gators000001',
        order: 3,
        topic: 'gators',
        headline: 'Gators basketball tops conference rival 78-71',
        summary: 'Florida held a late seven-point lead behind strong perimeter defense. They travel next on Saturday at 4 PM on ESPN.',
        url: 'https://example.com/gators-win',
        source: 'ESPN',
        publishedAt: '2026-12-28'
      }
    }
  }
};

async function seed() {
  const app = initializeApp(firebaseConfig);
  await signInAnonymously(getAuth(app));
  const db = getDatabase(app);
  await set(ref(db, `families/${FAMILY_CODE}/digest`), { days, feedback: null });
  console.log(`Seeded ${Object.keys(days).length} digest days for family: ${FAMILY_CODE}`);
  process.exit(0);
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
