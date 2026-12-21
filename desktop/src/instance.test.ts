import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isGoogleMapsDirections, isOperationsNavigation, operationsURL } from './instance.js';

test('a release targets the operations page of a specific HTTPS instance', () => {
  assert.equal(
    operationsURL('https://city.example.com:8443').href,
    'https://city.example.com:8443/operacje',
  );
  assert.throws(() => operationsURL('http://localhost:1235'));
  assert.throws(() => operationsURL('https://login@example.test'));
  assert.throws(() => operationsURL('https://city.example.com/dashboard'));
  assert.throws(() => operationsURL('https://city.example.com/?untrusted=true'));
});

test('development HTTP is restricted to loopback', () => {
  assert.equal(operationsURL('http://localhost:1235', true).pathname, '/operacje');
  assert.throws(() => operationsURL('http://city.example.com', true));
});

test('window navigation stays on the operations route of the configured origin', () => {
  const entry = operationsURL('https://city.example.com');
  assert.ok(isOperationsNavigation('https://city.example.com/operacje/', entry));
  assert.ok(!isOperationsNavigation('https://city.example.com/dashboard/mieszkaniec', entry));
  assert.ok(!isOperationsNavigation('https://other.example.com/operacje', entry));
  assert.ok(!isOperationsNavigation('blob:https://city.example.com/operacje', entry));
});

test('only Google Maps directions may open in the external browser', () => {
  assert.ok(
    isGoogleMapsDirections(
      'https://www.google.com/maps/dir/?api=1&origin=My+Location&destination=50.06,19.94',
    ),
  );
  const withCredentials = new URL('https://www.google.com/maps/dir/?api=1');
  withCredentials.username = 'user';
  for (const url of [
    'http://www.google.com/maps/dir/?api=1',
    'https://www.google.com.example.test/maps/dir/?api=1',
    'https://www.google.com@example.test/maps/dir/?api=1',
    withCredentials.href,
    'https://www.google.com:8443/maps/dir/?api=1',
    'https://www.google.com/url?q=https://example.test',
    'https://www.google.com/maps/dir/../../url?q=https://example.test',
    'file:///maps/dir/',
    'maps/dir/',
  ]) {
    assert.ok(!isGoogleMapsDirections(url), url);
  }
});
