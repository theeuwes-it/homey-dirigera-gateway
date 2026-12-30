'use strict';

const Homey = require('homey');
const Dirigera = require('dirigera-simple');
const DirigeraDevice = require("./drivers/DirigeraDevice");
const Utils = require('./utils');

class IkeaDirigeraGatewayApp extends Homey.App {

  /**
   * onInit is called when the app is initialized.
   */
  async onInit() {
    this.log('Ikea Dirigera Gateway App has been initialized');

    this._gatewayConnected = false;

    await (async (args, callback) => {
      try {
        await this.connect();
      } catch (err) {
        this.log(`Error: ${err.message}`);
      }
    })();

    // Re-connect automatically whenever the IP address or access token is
    // (re-)configured on the settings page, instead of requiring a manual
    // app restart. Debounced because the settings page saves several keys
    // in quick succession during the authentication flow.
    this.homey.settings.on('set', (key) => {
      if (key !== 'ipAddress' && key !== 'accessToken') {
        return;
      }
      if (this._reconnectTimeout) {
        this.homey.clearTimeout(this._reconnectTimeout);
      }
      this._reconnectTimeout = this.homey.setTimeout(async () => {
        this.log(`Setting '${key}' changed, reconnecting to DIRIGERA gateway...`);
        try {
          await this.connect();
        } catch (err) {
          this.log(`Error reconnecting: ${err.message}`);
        }
      }, 2000);
    });
  }

  async connect() {
    this._gatewayConnected = false;
    if (this._dirigera != null) {
      this._dirigera.stopListeningForUpdates();
      this._dirigera = null;
    }
    const ipAddress = this.homey.settings.get('ipAddress');
    const accessToken = this.homey.settings.get('accessToken');
    if (!ipAddress || !accessToken) {
      // Fresh install: nothing configured yet. Don't create a client for
      // https://undefined:8443 – pairing would hang on it. The settings
      // listener reconnects once the user has authenticated.
      this.log('DIRIGERA gateway not configured yet');
      return;
    }
    this._dirigera = new Dirigera.Dirigera(ipAddress, accessToken);
    this._gatewayConnected = true;
    this._debugLoggingEnabled = this.homey.settings.get('debugLogging');
    this.log('Connected to DIRIGERA gateway');
    const self = this;
    this._dirigera.startListeningForUpdates(
        async (updateEvent) => {
          if (this._debugLoggingEnabled) {
            this.log(`Update received: ${JSON.stringify(updateEvent)}`);
          }
          try {
            const device = self.getDeviceFromUpdate(updateEvent);
            if (device === null) { return }
            const id = device.getData().id;
            const newStatus = await self.getDevice(updateEvent.data.id).catch(this.handleError);
            if (device instanceof DirigeraDevice && newStatus !== null) {
              if (this._debugLoggingEnabled) {
                this.log(`Updating device ${device.getName()} (${id}) with new status: ${JSON.stringify(newStatus)}`);
              }
              device.updateCapabilities(newStatus);
            }
          } catch (e) {
            this.log(`Error (${updateEvent.data.id}): ${e.message}`);
          }
        },
    );
  }

  getDeviceFromUpdate(updateEvent) {
    const id = updateEvent.data.id;
    const driver = this.getDriverForType(updateEvent.data.type, updateEvent.data.deviceType);
    let device = null;
    if (driver != null) {
      try {
        device = driver.getDevice({
          id: id,
        });
      } catch (e) {
        device = null;
      }
    }
    if (!device && typeof id === 'string' && id.includes('_')) {
      const baseId = id.split('_', 1)[0];
      if (driver != null) {
        try {
          device = driver.getDevice({
            id: baseId,
          });
        } catch (e) {
          device = null;
        }
      }
    }
    return device;
  }

  isGatewayConnected() {
    return this._gatewayConnected;
  }

  getDirigera() {
    return this._dirigera;
  }

  async getDevices(timeout = 30000) {
    if (!this._dirigera) {
      throw new Error('First go to Settings -> Apps -> IKEA DIRIGERA Gateway to configure.');
    }
    // dirigera-simple swallows network errors (it never calls our callback),
    // so guard with a timeout to avoid an endless spinner while pairing.
    const list = await new Promise((resolve) => {
      const timer = this.homey.setTimeout(() => {
        resolve(new Error(`no response from gateway at ${this.homey.settings.get('ipAddress')}`));
      }, timeout);
      this._dirigera.getDeviceList((data) => {
        this.homey.clearTimeout(timer);
        resolve(data);
      });
    });
    if (this._debugLoggingEnabled) {
      this.log(`Device list: ${list instanceof Error ? list.message : JSON.stringify(list)}`);
    }
    return Utils.parseDeviceList(list);
  }

  async getDevice(id) {
    const devices = await this.getDevices();
    return Utils.selectDirigeraDevice(devices, id);
  }

  /*
   * @returns DirigeraDriver
   */
  async getRelatedDevices(relationId) {
    const devices = await this.getDevices();
    return devices.filter(device => device.id === relationId || device.relationId === relationId);
  }

  getDriverForType(type, deviceType) {
    let driverId = null;
    switch (type) {
      case 'light':
        driverId = 'light';
        break;
      case 'outlet':
        driverId = 'outlet';
        break;
      case 'blinds':
        driverId = 'roller-blind';
        break;
      case 'sensor':
        if (deviceType === 'motionSensor') {
          driverId = 'motion-sensor';
        }
        if (deviceType === 'openCloseSensor') {
          driverId = 'door-window-sensor';
        }
        if (deviceType === 'environmentSensor') {
          driverId = 'air-quality-sensor';
        }
        break;
    }
    // Matter based sensors (MYGGSPRAY) are reported as an occupancySensor plus a
    // separate lightSensor, and are not always announced with the 'sensor' type.
    if (deviceType === 'electricalSensor') {
      driverId = 'outlet';
    }
    if (deviceType === 'occupancySensor' || deviceType === 'lightSensor') {
      driverId = 'motion-sensor';
    }
    // BADRING (Zigbee) and KLIPPBOK (Matter) water leak sensors.
    if (deviceType === 'waterSensor') {
      driverId = 'water-leak-sensor';
    }
    // IKEA LILJEBAGGE and third-party Zigbee thermostats paired with DIRIGERA (e.g. Plugwise Lisa).
    if (deviceType === 'thermostat') {
      driverId = 'thermostat';
    }
    if (driverId != null) {
      return this.homey.drivers.getDriver(driverId);
    }
    return null;
  }

  async discover(timeout = 10000) {
    return new Promise((resolve) => {
      let discover = null;
      let timer = null;
      const finish = (data) => {
        clearTimeout(timer);
        if (discover && discover.mdns) {
          try {
            discover.mdns.destroy();
          } catch (e) {
            // ignore
          }
        }
        resolve(data);
      };
      try {
        discover = new Dirigera.Discover((data) => {
          finish(data);
        });
        // mdns-server emits 'error' when it can't bind to an interface (e.g. EADDRNOTAVAIL on an
        // IPv6 address). Without a listener that crashes the app.
        discover.mdns.on('error', (err) => {
          this.error('Discovery error', err);
          finish(null);
        });
        discover.mdns.on('warning', (err) => {
          this.log('Discovery warning', err && err.message);
        });
      } catch (err) {
        this.error('Discovery failed', err);
        finish(null);
        return;
      }
      timer = setTimeout(() => finish(null), timeout);
    });
  }

  /**
   * Only authenticates against the gateway configured on the settings page;
   * callers can't supply a target address themselves.
   */
  async startAuthenticationProcess() {
    this._authenticate = null; // drop any previous flow
    const ipAddress = Utils.parseGatewayAddress(this.homey.settings.get('ipAddress'));
    if (ipAddress === null) {
      return {success: false, error: 'Invalid IP address. Please enter the local IPv4 address of your DIRIGERA Gateway, e.g. 192.168.1.10'};
    }
    this._authenticate = new Dirigera.AuthenticateV2(ipAddress);
    const self = this;
    return new Promise((resolve) => {
      self._authenticate.listener = {
        hubNotFound() {
          resolve({success: false, error: 'Hub was not found. Please check the IP address'});
          self._authenticate = null; // cleanup
        },
        pairingError(error) {
          resolve({success: false, error: error});
          self._authenticate = null; // cleanup
        },
        codeReceived() {
          resolve({success: true})
        }
      };
      self._authenticate.startAuthProcess();
    });
  }

  async getAccessToken() {
    if (this._authenticate == null) {
      return {success: false, error: 'Authentication flow not started. Please restart the flow.'};
    }
    const self = this;
    return new Promise((resolve) => {
      self._authenticate.listener = {
        pairingError(error) {
          resolve({success: false, error: error});
        },
        pairingSucceeded(result) {
          resolve({success: true, result: result});
          self._authenticate = null; // cleanup
        }
      };
      self._authenticate.checkForAccessCode();
    })
  }

  updateDebugging(debugging) {
    this._debugLoggingEnabled = debugging;
    if (debugging) {
      this.log("Debug logging enabled");
    } else {
      this.log("Debug logging disabled");
    }
  }

  handleError(error) {
    this.log(`Error: ${error}`)
  }
}
module.exports = IkeaDirigeraGatewayApp;
