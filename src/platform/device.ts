/**
 * Control scheme follows the platform's device type (Playgama rule 1.5.4), not the screen:
 * phones and tablets get touch buttons and touch hints, desktops keyboard hints and no buttons.
 */
export const device = { touch: false, type: 'desktop', platform: 'mock' };

/**
 * YouTube Playables forbids the Page Visibility API: pausing there comes only from the SDK
 * (onPause / onResume through the Bridge). Elsewhere a hidden tab also mutes and drops input.
 */
export const usesPageVisibility = () => device.platform !== 'youtube';

export function setDevice(type: string, platform = device.platform) {
  device.platform = platform;
  device.type = type;
  device.touch = type === 'mobile' || type === 'tablet';
}
