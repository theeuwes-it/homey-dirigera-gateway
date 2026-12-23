'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const Utils = require('./utils');

test('MYGGSPRAY lookup by relationId prefers occupancy isDetected and keeps lux', () => {
  const relationId = 'abc';
  const devices = [
    {
      id: `${relationId}_1`,
      relationId,
      deviceType: 'lightSensor',
      attributes: { illuminance: 12, customName: 'light' },
    },
    {
      id: `${relationId}_2`,
      relationId,
      deviceType: 'occupancySensor',
      attributes: { isDetected: true, customName: 'Liiketunnistin' },
    },
  ];
  const selected = Utils.selectDirigeraDevice(devices, relationId);
  assert.equal(selected.deviceType, 'occupancySensor');
  assert.equal(selected.attributes.isDetected, true);
  assert.equal(selected.attributes.illuminance, 12);
  assert.equal(selected.attributes.customName, 'Liiketunnistin');
});

test('lookup by occupancy endpoint id still returns occupancy', () => {
  const relationId = 'abc';
  const devices = [
    { id: `${relationId}_1`, relationId, deviceType: 'lightSensor', attributes: { illuminance: 1 } },
    { id: `${relationId}_2`, relationId, deviceType: 'occupancySensor', attributes: { isDetected: false } },
  ];
  const selected = Utils.selectDirigeraDevice(devices, `${relationId}_2`);
  assert.equal(selected.deviceType, 'occupancySensor');
  assert.equal(selected.attributes.isDetected, false);
});

test('parseDeviceList returns the array from the gateway', () => {
  const devices = [{ id: 'a' }];
  assert.equal(Utils.parseDeviceList(devices), devices);
});

test('parseDeviceList throws a readable error for an error response', () => {
  assert.throws(() => Utils.parseDeviceList({ error: 'Unauthorized' }), /Unauthorized/);
  assert.throws(() => Utils.parseDeviceList(new Error('no response from gateway')), /no response from gateway/);
  assert.throws(() => Utils.parseDeviceList(undefined), /Could not get the device list/);
});

test('water sensor lookup by relationId prefers the waterSensor endpoint', () => {
  const relationId = 'leak';
  const devices = [
    { id: `${relationId}_1`, relationId, deviceType: 'unknown', attributes: {} },
    { id: `${relationId}_2`, relationId, deviceType: 'waterSensor', attributes: { waterLeakDetected: true } },
  ];
  const selected = Utils.selectDirigeraDevice(devices, relationId);
  assert.equal(selected.id, `${relationId}_2`);
  assert.equal(selected.attributes.waterLeakDetected, true);
});

test('parseGatewayAddress accepts private IPv4 addresses', () => {
  for (const ip of ['10.0.0.5', '172.16.0.1', '172.31.255.254', '192.168.1.10']) {
    assert.equal(Utils.parseGatewayAddress(ip), ip);
  }
  assert.equal(Utils.parseGatewayAddress(' 192.168.1.10 '), '192.168.1.10');
});

test('parseGatewayAddress rejects anything that is not a private IPv4 address', () => {
  const rejected = [
    undefined, null, '', 42, {}, ['192.168.1.10'],
    'example.com', 'localhost', '::1',
    '8.8.8.8', '127.0.0.1', '0.0.0.0', '169.254.169.254', '172.15.0.1', '172.32.0.1', '192.169.1.1',
    '192.168.1', '192.168.1.256', '192.168.1.010', '3232235786',
    '192.168.1.10:80', '192.168.1.10/path', '192.168.1.10@example.com', 'https://192.168.1.10',
  ];
  for (const address of rejected) {
    assert.equal(Utils.parseGatewayAddress(address), null, String(address));
  }
});
