const { isIPv4 } = require('node:net');

class Utils {
    /**
     * Validate a user-supplied gateway address. The DIRIGERA gateway lives on
     * the local network, so only a plain private (RFC 1918) IPv4 address is
     * accepted: no hostnames, ports, paths, loopback or public addresses.
     *
     * @returns {string|null} the trimmed address, or null when not allowed
     */
    static parseGatewayAddress(address) {
        if (typeof address !== 'string') {
            return null;
        }
        const ip = address.trim();
        if (!isIPv4(ip)) {
            return null;
        }
        const [a, b] = ip.split('.').map(Number);
        const isPrivate = a === 10
            || (a === 172 && b >= 16 && b <= 31)
            || (a === 192 && b === 168);
        return isPrivate ? ip : null;
    }

    static _compareHomeyDevice(a, b) {
        if (a.name < b.name) {
            return -1;
        }
        if (a.name > b.name) {
            return 1;
        }
        return 0;
    }

    /**
     * The gateway answers /v1/devices with an array. Anything else (e.g. an
     * `{error: ...}` object on a 401 or an Error from a failed request) means
     * we can't list devices; throw a readable error instead of handing a
     * non-array to the drivers.
     */
    static parseDeviceList(response) {
        if (Array.isArray(response)) {
            return response;
        }
        let reason = 'unexpected response';
        if (response instanceof Error) {
            reason = response.message;
        } else if (response && typeof response === 'object') {
            reason = response.error || response.message || JSON.stringify(response);
        } else if (response !== undefined && response !== null) {
            reason = String(response);
        }
        throw new Error(`Could not get the device list from the DIRIGERA gateway (${reason}). Check the IP address and re-authenticate in Settings -> Apps -> IKEA DIRIGERA Gateway.`);
    }

    /**
     * MYGGSPRAY is split into occupancySensor + lightSensor that share a
     * relationId. Prefer occupancy (isDetected) and overlay illuminance from
     * the light endpoint so Homey gets motion and lux on one device.
     */
    static selectDirigeraDevice(devices, id) {
        const matches = devices.filter((device) => device.id === id || device.relationId === id);
        if (matches.length === 0) {
            return null;
        }
        const occupancy = matches.find((device) => (
            device.deviceType === 'occupancySensor' || device.deviceType === 'motionSensor'
        ));
        const water = matches.find((device) => device.deviceType === 'waterSensor');
        const light = matches.find((device) => device.deviceType === 'lightSensor');
        const primary = occupancy || water || matches[0];
        if (!light || light === primary) {
            return primary;
        }
        return {
            ...primary,
            attributes: {
                ...light.attributes,
                ...primary.attributes,
            },
        };
    }
}

module.exports = Utils;
