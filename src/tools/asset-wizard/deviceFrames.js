// The editor, the exported React app and the HTML snapshot share one drawing surface per device.
export const DEVICES = { desktop: 1100, tablet: 768, phone: 390 };
export const DEVICE_RATIOS = { desktop: '16 / 10', tablet: '3 / 4', phone: '390 / 844' };
export const DEVICE_QUERIES = { tablet: '(max-width: 900px)', phone: '(max-width: 600px)' };

export function responsiveBoardCss(selector) {
  const frame = device => `${selector}{max-width:${DEVICES[device]}px;aspect-ratio:${DEVICE_RATIOS[device]}}`;
  return `${selector}{width:100%;margin-inline:auto}${frame('desktop')}@media${DEVICE_QUERIES.tablet}{${frame('tablet')}}@media${DEVICE_QUERIES.phone}{${frame('phone')}}`;
}
