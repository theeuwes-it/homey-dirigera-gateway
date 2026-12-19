'use strict';

const DirigeraDevice = require('../DirigeraDevice');
const { batteriesFor } = require('./water-sensor');

module.exports = class DirigeraWaterLeakSensorDevice extends DirigeraDevice {

  async onInit() {
    const device = await this.homey.app.getDevice(this.getData().id);
    await this.updateSettings(device);
    await this.updateEnergy(device);
    await this.updateCapabilities(device);
    this.log(`Dirigera Water Leak sensor ${this.getName()} has been initialized`);
  }

  async updateEnergy(sensor) {
    if (!sensor) {
      return;
    }
    const batteries = batteriesFor(sensor);
    const energy = this.getEnergy() || {};
    if (JSON.stringify(energy.batteries) !== JSON.stringify(batteries)) {
      await this.setEnergy({ ...energy, batteries }).catch(this.error);
    }
  }

  async updateCapabilities(sensor) {
    if (!sensor || !sensor.isReachable) {
      await this.setUnavailable(this.homey.__('water_leak_sensor.unavailable')).catch(this.error);
      return;
    }
    await this.setAvailable().catch(this.error);

    const attributes = sensor.attributes || {};
    if (this.hasCapability('alarm_water') && typeof attributes.waterLeakDetected === 'boolean') {
      await this.setCapabilityValue('alarm_water', attributes.waterLeakDetected).catch(this.error);
    }
    if (this.hasCapability('measure_battery') && Number.isFinite(attributes.batteryPercentage)) {
      await this.setCapabilityValue('measure_battery', attributes.batteryPercentage).catch(this.error);
    }
  }
};
