'use strict';

const Utils = require('../../utils');
const DirigeraDriver = require('../DirigeraDriver');
const { isThermostat } = require('./thermostat-device');

module.exports = class DirigeraThermostatDriver extends DirigeraDriver {

  async onInit() {
    this.log('IKEA Dirigera Thermostat Driver has been initialized');
  }

  async onPairListDevices() {
    if (!this.homey.app.isGatewayConnected()) {
      throw new Error(this.homey.__('thermostat.gateway_not_configured'));
    }

    const devices = await this.homey.app.getDevices();
    const thermostats = new Map();
    for (const device of devices) {
      if (!isThermostat(device)) {
        continue;
      }
      const attributes = device.attributes || {};
      const id = this.getIdFromDevice(device);
      if (thermostats.has(id)) {
        continue;
      }
      const capabilities = ['measure_temperature', 'target_temperature'];
      if (typeof attributes.batteryPercentage === 'number') {
        capabilities.push('measure_battery');
      }
      thermostats.set(id, {
        data: { id },
        capabilities,
        name: attributes.customName || attributes.model || 'Thermostat',
      });
    }
    return Array.from(thermostats.values()).sort(Utils._compareHomeyDevice);
  }
};