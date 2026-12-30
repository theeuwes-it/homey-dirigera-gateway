'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isThermostat } = require('./thermostat/thermostat-device');

test('isThermostat matches DIRIGERA thermostat endpoints', () => {
  assert.equal(isThermostat({ deviceType: 'thermostat', type: 'unknown' }), true);
  assert.equal(isThermostat({ deviceType: 'light' }), false);
  assert.equal(isThermostat(null), false);
});