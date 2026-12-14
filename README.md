# Taxi Mayhem

3D-Arcade-Taxispiel im Low-Poly-Stil für Browser (Playgama, YouTube Playables), Handy zuerst.
Vite + TypeScript, Three.js, Rapier (Raycast-Fahrzeug), Web Audio mit CC0-Aufnahmen (`public/sfx`, Quellen in `public/sfx/CREDITS.md`).

**Spielen:** https://antonk47design.github.io/Ultimatecab/ (Tuning-Panel: `?debug` anhängen).
Jeder Push auf den Entwicklungs-Branch baut und veröffentlicht die Seite automatisch (`.github/workflows/pages.yml`).

## Starten

```bash
npm install
npm run dev        # Entwicklungsserver, Debug-Panel aktiv
npm run build      # Produktions-Build nach dist/
npm run preview    # Build lokal ansehen (mit ?debug für das Tuning-Panel)
```

Am Handy testen: `npm run dev` zeigt eine Netzwerk-Adresse (`--host`); Handy im selben WLAN, Querformat.

## Steuerung (Plattformregeln Playgama und YouTube Playables)

Alle Eingaben laufen auf dieselben Aktionen (Gas, Bremse, Lenken, Hupe), `src/input/Input.ts`:

- **Tastatur:** WASD oder Pfeiltasten über `KeyboardEvent.code` (gilt für jedes Tastaturlayout), Leertaste hupt, **P** pausiert. Esc ist nicht belegt. Pfeiltasten und Leertaste scrollen die Seite nicht.
- **Maus** (Pflicht bei YouTube): linke Taste halten = Gas, rechte = Bremse/rückwärts, links oder rechts der Bildmitte zeigen = Lenken (nur bei gedrückter Taste). Kein Kontextmenü.
- **Touch:** Multi-Touch-Knöpfe mit Daumen-Rutschen, Abstand zu Rand und Kamera-Aussparung, kein Zoom per Doppeltipp.
- Der **Gerätetyp** der Plattform entscheidet, nicht die Bildschirmgröße: Handy und Tablet bekommen Touch-Knöpfe und Touch-Hinweise, der PC Tasten- und Maushinweise und keine Knöpfe.
- **Hoch- und Querformat** werden beide unterstützt (keine feste Ausrichtung).
- Bei Werbung, Plattform-Pause, Tab-Wechsel und Fokusverlust werden alle gedrückten Eingaben verworfen.
- Vibration lässt sich in den Einstellungen abschalten.

Werbung, Ranglisten, Käufe, Analytics, Sprache und YouTube-Regeln: siehe [`docs/PLATFORM.md`](docs/PLATFORM.md).

## Struktur

| Ordner | Inhalt |
|---|---|
| `src/config/` | **Alle** Tuning-Werte: Fahrphysik, Kamera, Audio, Farben, Spiel |
| `src/vehicle/` | Fahrzeug (Raycast-Fahrwerk, Drift, Karosserie-Feder), Getriebe, Modelle (Yellow Cab, London-Taxi, Vespa), Schäden |
| `src/audio/` | `AudioEngine` (Busse, Ducking, Pause, Lautstärke), `Samples` (lädt die Aufnahmen), `VehicleAudio`, `GameSfx`, `Voices`, `Ambience`, `Music` |
| `src/camera/` | Verfolgerkamera |
| `src/world/` | Stadt (Stadtteile, Wahrzeichen, Tunneltore, Kreisel, Brücken mit Unterführung, Mittelinseln und abgerundete Ecken in `RoadFeatures.ts`; Straßennetz aus Knoten, Straßen und Blöcken in `RoadNet.ts`, gezeichnete Netze aller vier Stadtteile in `src/config/networks.ts`, im Hafen mit Kanal, Hafenbecken, Klappbrücke und Piers), Verkehr, Passanten, Requisiten, Kollisionsgruppen |
| `src/passengers/` | Fahrgäste, Wünsche (Eilig, Torte, Party, Tourist, Schlafender Opa), Fahrpreis |
| `src/input/`, `src/ui/` | Tastatur, Touch-Knöpfe, Overlays, Texte (EN/DE) |
| `src/game/` | Spielschleife (feste 60-Hz-Physik, interpolierte Darstellung), Karriere, Ranglisten, Speichern |
| `src/platform/` | Playgama Bridge (YouTube Playables läuft über Playgama): Speicher, Werbung, Pause, Ranglisten |
| `src/debug/` | lil-gui-Panel, nur im Dev-Modus oder mit `?debug` |

Meilenstein-Notizen: [`docs/`](docs/).
