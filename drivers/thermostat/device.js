'use strict';

const DirigeraDevice = require('../DirigeraDevice');

const SETPOINT_MIN = 5;
const SETPOINT_MAX = 35;

module.exports = class DirigeraThermostatDevice extends DirigeraDevice {

  async onInit() {
    this._instanceId = this.getData().id;
    const device = await this.homey.app.getDevice(this._instanceId);
    await this.updateSettings(device);
    this._realId = device ? device.id : this._instanceId;

    if (device != null && typeof device.attributes?.batteryPercentage === 'number'
        && !this.hasCapability('measure_battery')) {
      await this.addCapability('measure_battery').catch(this.error);
    }

    this.updateCapabilities(device);

    this.registerCapabilityListener('target_temperature', async (value) => {
      const setpoint = Math.min(SETPOINT_MAX, Math.max(SETPOINT_MIN, Number(value)));
      const dirigera = this.homey.app.getDirigera();
      if (this.isDebugLoggingEnabled()) {
        this.log(`${this.getName()} - target_temperature: ${setpoint}`);
      }
      dirigera.setAttribute(this._realId, { thermostatTemperatureSetPoint: setpoint });
    });

    this._pollInterval = this.homey.setInterval(async () => {
      try {
        const freshDevice = await this.homey.app.getDevice(this._instanceId);
        this.updateCapabilities(freshDevice);
      } catch (err) {
        this.error('Poll refresh failed:', err);
      }
    }, 60000);

    this.log(`Dirigera Thermostat ${this.getName()} has been initialized`);
  }

  async onUninit() {
    if (this._pollInterval) {
      this.homey.clearInterval(this._pollInterval);
    }
  }

  updateCapabilities(device) {
    if (device == null) {
      return;
    }

    if (device.isReachable) {
      this.setAvailable().catch(this.error);
    } else {
      this.setUnavailable(this.homey.__('thermostat.unavailable')).catch(this.error);
    }

    const attributes = device.attributes || {};
    if (typeof attributes.currentTemperature === 'number' && this.hasCapability('measure_temperature')) {
      this.setCapabilityValue('measure_temperature', attributes.currentTemperature).catch(this.error);
    }
    if (typeof attributes.thermostatTemperatureSetPoint === 'number' && this.hasCapability('target_temperature')) {
      this.setCapabilityValue('target_temperature', attributes.thermostatTemperatureSetPoint).catch(this.error);
    }
    if (typeof attributes.batteryPercentage === 'number' && this.hasCapability('measure_battery')) {
      this.setCapabilityValue('measure_battery', attributes.batteryPercentage).catch(this.error);
    }
  }
};