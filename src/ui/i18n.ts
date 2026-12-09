/** All UI strings, English first, German second. */
const strings = {
  en: {
    rotate: 'Please rotate your phone',
    tapToStart: 'Tap or press any key to start the engine',
    paused: 'Paused',
    resumeHint: 'Esc / P to continue',
    controlsHint: 'W/↑ gas · S/↓ brake & reverse · A/D steer · Space horn · R reset',
    driftHint: 'Drift: tap brake while steering at speed, keep the gas down',
    controlsHintTouch: 'Left: steer · Right: GAS and BRAKE (hold BRAKE to reverse)',
    driftHintTouch: 'Drift: steer, tap BRAKE, keep GAS down',
  },
  de: {
    rotate: 'Bitte Handy drehen',
    tapToStart: 'Tippen oder Taste drücken, um den Motor zu starten',
    paused: 'Pause',
    resumeHint: 'Esc / P zum Weiterfahren',
    controlsHint: 'W/↑ Gas · S/↓ Bremse & Rückwärts · A/D Lenken · Leertaste Hupe · R Zurücksetzen',
    driftHint: 'Drift: bei Tempo lenken und Bremse antippen, Gas halten',
    controlsHintTouch: 'Links: Lenken · Rechts: GAS und BREMSE (BREMSE halten = rückwärts)',
    driftHintTouch: 'Drift: lenken, BREMSE antippen, GAS halten',
  },
} as const;

export type StringKey = keyof (typeof strings)['en'];
const lang: keyof typeof strings = navigator.language?.toLowerCase().startsWith('de') ? 'de' : 'en';

export function t(key: StringKey): string {
  return strings[lang][key] ?? strings.en[key];
}
