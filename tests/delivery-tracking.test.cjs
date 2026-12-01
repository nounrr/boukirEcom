const test = require('node:test');
const assert = require('node:assert/strict');
require('../scripts/register-project.cjs');
const { isDeliveryToken, etaLabel, sinceLabel, readDeliveryTracking, DeliveryTrackingError } = require('../src/lib/delivery-tracking.ts');

const TOKEN = `12-${'a'.repeat(43)}`;

test('only links signed by the back office are accepted', () => {
  assert.equal(isDeliveryToken(TOKEN), true);
  for (const bad of ['', '12', `0-${'a'.repeat(43)}`, `12-${'a'.repeat(42)}`, `12-${'a'.repeat(43)}x`, `12-${'a'.repeat(40)}/../`]) {
    assert.equal(isDeliveryToken(bad), false, bad);
  }
});

test('time left reads as minutes, "Il arrive" at the door, a dash without an estimate', () => {
  assert.equal(etaLabel({ distance_km: 4.2, eta_minutes: 10, eta_range: [8, 13], nearby: false }), '~10 min');
  assert.equal(etaLabel({ distance_km: 0.1, eta_minutes: 1, eta_range: [1, 4], nearby: true }), 'Il arrive');
  assert.equal(etaLabel(null), '—');
});

test('the page reads the public API and reports an invalid link', async () => {
  const original = global.fetch;
  const calls = [];
  try {
    global.fetch = async (url, init) => {
      calls.push({ url, init });
      return url.endsWith(TOKEN)
        ? { ok: true, status: 200, json: async () => ({ state: 'ended', numero: 'SOR1', delivered: true }) }
        : { ok: false, status: 404, json: async () => ({ message: 'Lien de suivi invalide.' }) };
    };
    assert.deepEqual(await readDeliveryTracking(TOKEN), { state: 'ended', numero: 'SOR1', delivered: true });
    assert.match(calls[0].url, /\/api\/delivery-tracking\/public\/12-a{43}$/);
    assert.equal(calls[0].init.cache, 'no-store');
    await assert.rejects(readDeliveryTracking(`13-${'b'.repeat(43)}`), (e) => e instanceof DeliveryTrackingError && e.status === 404);
  } finally {
    global.fetch = original;
  }
});

test('time on the road reads in minutes, then hours', () => {
  assert.equal(sinceLabel(0), '0 min');
  assert.equal(sinceLabel(45), '45 min');
  assert.equal(sinceLabel(60), '1 h');
  assert.equal(sinceLabel(125), '2 h 05');
  assert.equal(sinceLabel(null), null);
  assert.equal(sinceLabel(-3), null);
});

test('the road is asked again only when the truck moved 200 m or after 3 minutes', () => {
  const { routeIsStale } = require('../src/lib/delivery-route.ts');
  const from = { lat: 35.75, lng: -5.83 };
  assert.equal(routeIsStale(null, from, 0), true);
  const last = { from, at: 0 };
  assert.equal(routeIsStale(last, { lat: 35.7505, lng: -5.83 }, 60000), false); // ~55 m, 1 min
  assert.equal(routeIsStale(last, { lat: 35.7525, lng: -5.83 }, 60000), true); // ~280 m
  assert.equal(routeIsStale(last, from, 3 * 60000), true);
});

test('without Google (no key in tests) there is no road, so the page draws a straight line', async () => {
  const { remainingRoute } = require('../src/lib/delivery-route.ts');
  global.window = { setTimeout, clearTimeout };
  try {
    assert.equal(await remainingRoute({ lat: 35.7, lng: -5.9 }, { lat: 35.75, lng: -5.83 }), null);
  } finally {
    delete global.window;
  }
});
