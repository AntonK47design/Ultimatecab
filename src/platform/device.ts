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

/**
 * iPads in Safari (iPadOS 13+) ask for desktop sites and report themselves as a Mac, so the platform
 * calls them 'desktop'. A "Mac" with a multi-touch screen is an iPad: no Mac has one.
 */
export const isIPadAsMac = () =>
  typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;

export function setDevice(type: string, platform = device.platform) {
  if (type === 'desktop' && isIPadAsMac()) type = 'tablet';
  device.platform = platform;
  device.type = type;
  device.touch = type === 'mobile' || type === 'tablet';
}

/** Any other device misreported as desktop: switch to touch controls on its first touch. */
export function switchToTouch() {
  if (device.touch) return false;
  device.type = 'tablet';
  device.touch = true;
  return true;
}
