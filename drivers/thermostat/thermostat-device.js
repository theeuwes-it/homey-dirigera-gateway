'use strict';

function isThermostat(device) {
  return Boolean(device) && device.deviceType === 'thermostat';
}

module.exports = { isThermostat };