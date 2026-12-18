'use strict';

const Utils = require('../../utils');
const DirigeraDriver = require('../DirigeraDriver');
const { isWaterSensor } = require('./water-sensor');

module.exports = class DirigeraWaterLeakSensorDriver extends DirigeraDriver {

  async onPairListDevices() {
    if (!this.homey.app.isGatewayConnected()) {
      throw new Error(this.homey.__('water_leak_sensor.gateway_not_configured'));
    }

    const devices = await this.homey.app.getDevices();
    const sensors = new Map();
    for (const device of devices) {
      if (!isWaterSensor(device)) {
        continue;
      }

      const attributes = device.attributes || {};
      const id = this.getIdFromDevice(device);
      if (!sensors.has(id)) {
        sensors.set(id, {
          data: { id },
          name: attributes.customName || attributes.model || 'KLIPPBOK',
          capabilities: ['alarm_water', 'measure_battery'],
        });
      }
    }
    return Array.from(sensors.values()).sort(Utils._compareHomeyDevice);
  }
};
