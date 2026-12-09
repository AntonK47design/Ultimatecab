# Yellow Rush (Arbeitstitel)

3D-Arcade-Taxispiel im Low-Poly-Stil für Browser (Playgama, YouTube Playables), Handy zuerst.
Vite + TypeScript, Three.js, Rapier (Raycast-Fahrzeug), eigene Web-Audio-Engine.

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

## Struktur

| Ordner | Inhalt |
|---|---|
| `src/config/` | **Alle** Tuning-Werte: Fahrphysik, Kamera, Audio, Farben, Spiel |
| `src/vehicle/` | Taxi (Raycast-Fahrwerk, Drift, Karosserie-Feder), Getriebe, Mesh |
| `src/audio/` | `AudioEngine` (Busse, Ducking, Pause, Lautstärke) und `VehicleAudio` (prozedurale Fahrzeugklänge) |
| `src/camera/` | Verfolgerkamera |
| `src/world/` | Teststrecke, Kollisionsgruppen, Material-Registry |
| `src/input/`, `src/ui/` | Tastatur, Touch-Knöpfe, Overlays, Texte (EN/DE) |
| `src/game/` | Spielschleife (feste 60-Hz-Physik, interpolierte Darstellung) |
| `src/platform/` | Gemeinsame Platform-Schnittstelle (SDKs folgen in Meilenstein 4) |
| `src/debug/` | lil-gui-Panel, nur im Dev-Modus oder mit `?debug` |

Meilenstein-Notizen: [`docs/`](docs/).
