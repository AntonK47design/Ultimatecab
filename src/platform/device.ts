/**
 * Control scheme follows the platform's device type (Playgama rule 1.5.4), not the screen:
 * phones and tablets get touch buttons and touch hints, desktops keyboard hints and no buttons.
 */
export const device = { touch: false, type: 'desktop' };

export function setDevice(type: string) {
  device.type = type;
  device.touch = type === 'mobile' || type === 'tablet';
}
