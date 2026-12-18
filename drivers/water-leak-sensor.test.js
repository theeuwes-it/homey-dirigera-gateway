'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const fs = require('node:fs');
const path = require('node:path');

// The SDK is provided by Homey at runtime. Keep gateway/network access outside
// these tests, while exercising the real app, base classes, driver and device.
const sdk = { App: class {}, Driver: class {}, Device: class {} };
const originalLoad = Module._load;
let App;
let Driver;
let Device;
let loadError;
try {
  Module._load = function load(request, ...args) {
    if (request === 'homey') return sdk;
    if (request === 'dirigera-simple') return {};
    return originalLoad.call(this, request, ...args);
  };
  App = require('../app');
  try {
    Driver = require('./water-leak-sensor/driver');
    Device = require('./water-leak-sensor/device');
  } catch (error) {
    loadError = error;
  }
} finally {
  Module._load = originalLoad;
}
const { isWaterSensor, batteriesFor } = require('./water-leak-sensor/water-sensor');

// KLIPPBOK is a Matter device: one endpoint `<relationId>_1` of deviceType
// 'waterSensor', with the same attributes DIRIGERA uses for BADRING.
function klippbok(overrides = {}) {
  return {
    id: 'klippbok_1',
    relationId: 'klippbok',
    type: 'sensor',
    deviceType: 'waterSensor',
    isReachable: true,
    attributes: {
      customName: 'Dishwasher',
      model: 'KLIPPBOK water leakage sensor',
      productCode: 'E2493',
      batteryPercentage: 87,
      waterLeakDetected: false,
    },
    capabilities: { canSend: [], canReceive: ['customName'] },
    ...overrides,
  };
}

// Shape of a real BADRING as reported by DIRIGERA.
function badring(overrides = {}) {
  return {
    id: 'badring_1',
    type: 'sensor',
    deviceType: 'waterSensor',
    isReachable: true,
    attributes: {
      customName: 'HWR Water Leak',
      model: 'BADRING Water Leakage Sensor',
      productCode: 'E2202',
      batteryPercentage: 15,
      waterLeakDetected: false,
    },
    capabilities: { canSend: [], canReceive: ['customName'] },
    ...overrides,
  };
}

function translate(language, key) {
  const value = (locale) => key.split('.').reduce((current, part) => current && current[part], locale);
  const filename = path.join(__dirname, '..', 'locales', `${language}.json`);
  const locale = fs.existsSync(filename) ? JSON.parse(fs.readFileSync(filename, 'utf8')) : {};
  return value(locale) || value(require('../locales/en.json')) || key;
}

function driverFor(devices, connected = true, language = 'en') {
  assert.ok(Driver, `Water leak driver must load: ${loadError}`);
  const driver = new Driver();
  driver.homey = { __: (key) => translate(language, key), app: {
    isGatewayConnected: () => connected,
    getDevices: async () => devices,
  } };
  return driver;
}

function deviceFor(sensor = klippbok(), language = 'en') {
  assert.ok(Device, `Water leak device must load: ${loadError}`);
  const device = new Device();
  const readings = {};
  const errors = [];
  device.energy = { batteries: ['AAA', 'AAA'] };
  device.getData = () => ({ id: 'klippbok' });
  device.getName = () => 'Dishwasher';
  device.hasCapability = (id) => ['alarm_water', 'measure_battery'].includes(id);
  device.setCapabilityValue = async (id, value) => { readings[id] = value; };
  device.getEnergy = () => device.energy;
  device.setEnergy = async (energy) => { device.energy = energy; device.energyWrites = (device.energyWrites || 0) + 1; };
  device.setAvailable = async () => { device.available = true; };
  device.setUnavailable = async (message) => {
    device.available = false;
    device.unavailableMessage = message;
  };
  device.setSettings = async (settings) => { device.settings = settings; };
  device.error = (error) => { errors.push(error); };
  device.log = () => {};
  device.homey = { __: (key) => translate(language, key), app: { getDevice: async () => sensor } };
  return { device, readings, errors };
}

test('KLIPPBOK pairs by relationId with leak and battery capabilities', async () => {
  const list = await driverFor([klippbok()]).onPairListDevices();
  assert.deepEqual(list, [{
    data: { id: 'klippbok' },
    name: 'Dishwasher',
    capabilities: ['alarm_water', 'measure_battery'],
  }]);
});

test('pairing lists every water sensor once, BADRING included, and nothing else', async () => {
  const list = await driverFor([
    klippbok(),
    klippbok({ id: 'klippbok_2' }),
    badring(),
    klippbok({ id: 'unnamed_1', relationId: 'unnamed', attributes: { model: 'KLIPPBOK water leakage sensor', customName: '' } }),
    { id: 'contact', type: 'sensor', deviceType: 'openCloseSensor', attributes: {} },
    { id: 'lamp', type: 'light', deviceType: 'light', attributes: {} },
  ]).onPairListDevices();
  assert.deepEqual(list.map((item) => item.data.id), ['klippbok', 'badring_1', 'unnamed']);
  assert.equal(list[2].name, 'KLIPPBOK water leakage sensor');
});

test('pairing gives setup guidance when the gateway is not configured', async () => {
  await assert.rejects(driverFor([], false).onPairListDevices(), /Settings/);
  await assert.rejects(driverFor([], false, 'sv').onPairListDevices(), /Inställningar.*Appar/);
});

test('initialization loads leak state, battery and diagnostic settings', async () => {
  const { device, readings } = deviceFor();
  await device.onInit();
  assert.deepEqual(readings, { alarm_water: false, measure_battery: 87 });
  assert.equal(device.available, true);
  assert.equal(JSON.parse(device.settings.attributes).productCode, 'E2493');
});

test('a leak raises alarm_water and clears it again when dry', async () => {
  const { device, readings } = deviceFor();
  await device.updateCapabilities(klippbok({ attributes: { waterLeakDetected: true, batteryPercentage: 86 } }));
  assert.deepEqual(readings, { alarm_water: true, measure_battery: 86 });
  await device.updateCapabilities(klippbok({ attributes: { waterLeakDetected: false } }));
  assert.equal(readings.alarm_water, false);
  assert.equal(readings.measure_battery, 86);
});

test('missing or malformed values never replace valid readings', async () => {
  const { device, readings } = deviceFor();
  await device.updateCapabilities(klippbok({ attributes: { waterLeakDetected: true, batteryPercentage: 50 } }));
  await device.updateCapabilities(klippbok({ attributes: { waterLeakDetected: 'yes', batteryPercentage: null } }));
  await device.updateCapabilities(klippbok({ attributes: {} }));
  assert.deepEqual(readings, { alarm_water: true, measure_battery: 50 });
});

test('an unreachable or missing sensor becomes unavailable and recovers', async () => {
  const { device } = deviceFor(null, 'sv');
  await device.onInit();
  assert.equal(device.available, false);
  assert.equal(device.unavailableMessage, 'Enheten är tillfälligt otillgänglig.');
  await device.updateCapabilities(klippbok());
  assert.equal(device.available, true);
  await device.updateCapabilities(klippbok({ isReachable: false }));
  assert.equal(device.available, false);
});

test('KLIPPBOK keeps 2 x AAA; BADRING is switched to a single AAA', async () => {
  const k = deviceFor(klippbok()).device;
  await k.onInit();
  assert.deepEqual(k.energy.batteries, ['AAA', 'AAA']);
  assert.equal(k.energyWrites, undefined);

  const b = deviceFor(badring()).device;
  await b.onInit();
  assert.deepEqual(b.energy.batteries, ['AAA']);
  await b.onInit();
  assert.equal(b.energyWrites, 1);
});

test('battery and type helpers', () => {
  assert.deepEqual(batteriesFor(badring({ attributes: { model: 'BADRING Water Leakage Sensor' } })), ['AAA']);
  assert.deepEqual(batteriesFor({ attributes: {} }), ['AAA', 'AAA']);
  assert.deepEqual(batteriesFor(undefined), ['AAA', 'AAA']);
  assert.equal(isWaterSensor(klippbok()), true);
  assert.equal(isWaterSensor({ deviceType: 'openCloseSensor' }), false);
  assert.equal(isWaterSensor(null), false);
});

test('waterSensor events route to the water leak driver, with or without the sensor type', () => {
  const app = new App();
  app.homey = { drivers: { getDriver: (id) => id } };
  assert.equal(app.getDriverForType('sensor', 'waterSensor'), 'water-leak-sensor');
  assert.equal(app.getDriverForType(undefined, 'waterSensor'), 'water-leak-sensor');
  assert.equal(app.getDriverForType('sensor', 'openCloseSensor'), 'door-window-sensor');
});

test('a KLIPPBOK endpoint event finds the device paired under its relationId', () => {
  const app = new App();
  const paired = { getData: () => ({ id: 'klippbok' }) };
  app.homey = { drivers: { getDriver: (driverId) => {
    assert.equal(driverId, 'water-leak-sensor');
    return { getDevice: (data) => {
      if (data.id !== 'klippbok') throw new Error('not found');
      return paired;
    } };
  } } };
  assert.equal(app.getDeviceFromUpdate({ data: klippbok({ attributes: { waterLeakDetected: true } }) }), paired);
});
