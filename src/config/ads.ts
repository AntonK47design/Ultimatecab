/** When the game asks for an interstitial: only at a round end, and only after enough driving. */
export const adsConfig = {
  /** seconds of driving before the first interstitial request */
  firstAfterPlay: 300,
  /** seconds of driving between two interstitial requests */
  betweenPlay: 240,
};
