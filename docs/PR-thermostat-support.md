# Upstream PR: thermostat driver (`deviceType=thermostat`)

Use this text for [theeuwes-it/homey-dirigera-gateway](https://github.com/theeuwes-it/homey-dirigera-gateway/issues) (issue or pull request).

## Summary (EN)

DIRIGERA exposes paired thermostats on `GET /v1/devices` with `deviceType: thermostat` (often `type: unknown`). The app did not map this type, so devices never appeared when adding devices from Homey.

This change adds a `thermostat` driver:

- Pairing: all hub devices with `deviceType === 'thermostat'`
- Capabilities: `measure_temperature` ← `currentTemperature`, `target_temperature` ← `thermostatTemperatureSetPoint` (writable via hub API)
- Optional `measure_battery` when `batteryPercentage` is present
- WebSocket updates routed via `getDriverForType(..., 'thermostat')`
- 60s poll fallback for read-only temperature attribute

**Verified on a real hub** with a Plugwise Lisa (Zigbee) paired to DIRIGERA:

- `deviceType=thermostat`, `canReceive`: `customName`, `thermostatTemperatureSetPoint`
- Live values: `currentTemperature`, `thermostatTemperatureSetPoint`

Icons are placeholders (copied from door/window sensor); happy to adjust.

## Samenvatting (NL)

Thermostaten die aan DIRIGERA hangen staan wél in de hub-API (`deviceType: thermostat`), maar de Homey-app had geen driver. Daardoor verschenen ze niet bij “apparaten toevoegen”.

Deze patch voegt een thermostaat-driver toe (meten + setpoint zetten, Flow-kaarten via standaard capabilities). Getest met een Plugwise Lisa op DIRIGERA.

## How to test

1. Install the app build on Homey Pro (Developer Tools → install from folder).
2. Ensure DIRIGERA app settings already have a valid token.
3. **Add device** → **IKEA DIRIGERA Gateway** → driver **Thermostat** → select the thermostat from the list.
4. Change target temperature in Homey and on the physical device / IKEA app; confirm `measure_temperature` updates (websocket or within 60s).

```bash
node --test utils.test.js drivers/thermostat.test.js
```

## Contact

Issue opened by a Homey user who keeps Lisa on DIRIGERA because direct Zigbee pairing on Homey was unstable. Contributions offered under the same GPLv3 license as the project.