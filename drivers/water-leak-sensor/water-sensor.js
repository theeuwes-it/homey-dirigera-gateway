'use strict';

// BADRING (Zigbee) and KLIPPBOK (Matter over Thread) are both reported by
// DIRIGERA as deviceType 'waterSensor' with a waterLeakDetected attribute.
const BADRING_PRODUCT_CODE = 'E2202';

function isWaterSensor(device) {
  return Boolean(device) && device.deviceType === 'waterSensor';
}

// KLIPPBOK takes 2 x AAA (the driver's default), BADRING a single AAA.
function batteriesFor(device) {
  const attributes = (device && device.attributes) || {};
  if (attributes.productCode === BADRING_PRODUCT_CODE || /^BADRING(?:\s|$)/i.test(attributes.model || '')) {
    return ['AAA'];
  }
  return ['AAA', 'AAA'];
}

module.exports = { isWaterSensor, batteriesFor };
