# Meilenstein 1 – Fahrgefühl-Prototyp

## Was ist neu

- **Teststrecke**: große Fläche mit 5 Rampen (klein, Kicker, große Sprungschanze mit Landerampe, seitliche Rampe),
  Treppe mit Plattform und Abbruchkante, lange Wand zum Entlangschrammen, Betonblöcke, Kegel-Slalom,
  Kistenpyramide, Mülltonnen, Hydranten, Schilder, Glasscheiben, Bodenwellen sowie Kopfsteinpflaster, Gras und Metallplatte.
  Alle losen Objekte fliegen physikalisch weg.
- **Fahrphysik** (`src/vehicle/Taxi.ts`): Raycast-Fahrwerk auf Rapier mit weicher Federung (1,4 Hz, Dämpfung 0,3),
  erhöhtem Schwerpunkt und Stabilisator. Darüber liegt eine sichtbare Karosserie-Feder (Neigung bis 9°, Nicken, Einfedern),
  die zwei- bis dreimal nachwippt. Die Lenkung baut sich in 0,2 s auf und kehrt in 0,15 s zurück, der Einschlag sinkt
  von 35° auf 12° bei Höchsttempo. Die Eingabe selbst ist nie verzögert.
- **Drift**: Bei Tempo lenken und Bremse antippen senkt den Grip hinten auf 55 %, Gas halten hält den Drift.
  Ein Regler hält den Driftwinkel bei ~40° (kein Eindrehen), das Tempo bleibt erhalten. Lenkung loslassen zieht das Taxi gerade,
  danach kehrt der Grip weich zurück (kein Schnappen).
- **Sprünge, Kollisionen, Rückstellung**: kaum Kontrolle in der Luft, sichtbares Durchfedern bei der Landung, Abprallen mit Wackeln.
  Ein sanftes Stabilisierungsmoment hält Überschläge selten. Liegt das Taxi trotzdem 2 s auf Dach oder Seite, stellt es sich selbst auf.
- **4-Gang-Automatik** mit Drehzahleinbruch und kurzem Zugkraftverlust beim Schalten (Taxi nickt sichtbar).
- **Steuerung**: WASD/Pfeile, Leertaste Hupe, Esc/P Pause, R Zurücksetzen (Testhilfe).
  Touch: zwei Lenkknöpfe links (je 20 % Breite), Gas groß rechts, Bremse daneben. Daumen-Rutschen zwischen den Knöpfen,
  Multi-Touch, Aufleuchten und kurze Vibration. Hinweis „Bitte Handy drehen“ im Hochformat.
- **Sound** (alles synthetisiert, 0 KB Audio-Dateien): Motor aus Sägezahn-, Rechteck- und Rauschanteilen mit gasabhängigem Filter,
  Schaltklacken, zufällige Fehlzündungen beim Gaswegnehmen, Reifenquietschen nach Schlupf (auch Anfahren und Vollbremsung),
  Rollgeräusch je Untergrund (Asphalt, Pflaster, Gras, Metall), Federungs-Poltern und Federquietschen, Aufprall per Modalsynthese
  je Material (Blech, Glas, Holz, Plastik, Hydrant, Beton, nie zweimal gleich), Schleifgeräusch an Wänden, zweitönige Hupe.
  AudioEngine mit vier Bussen, Kompressor, Ducking, PannerNode-Helfer, Start erst nach erster Eingabe,
  Pause bei Tab-Wechsel und Pause-Menü, gespeicherte Lautstärken für Musik und Effekte.
- **Kamera**: Federnde Verfolgerkamera mit Gier-Nachziehen (0,25 s), Blickpunkt wandert in Lenkrichtung, Sichtfeld 60°→75°,
  Wackeln bei Aufprall und Landung, bleibt beim Abheben zurück, rückt vor Wänden heran, dreht nach 1 s Rückwärtsfahrt mit.
- **Debug-Panel** (lil-gui) mit allen Werten aus Fahrphysik, Karosserie, Kamera und Audio; Werte live änderbar,
  Knopf „Werte in Konsole ausgeben“ zum Übernehmen in `src/config/`. Statuszeile mit fps, Draw Calls, Dreiecken, km/h, Gang, Drehzahl.
- **Leistung**: dynamische Auflösung (senkt die Pixeldichte bei < 50 fps), aktuell ~40–220 Draw Calls je nach Blickrichtung, < 4k Dreiecke.

## So testest du

1. `npm install && npm run dev`, im Browser öffnen, einmal klicken oder eine Taste drücken (startet den Ton).
2. **Am Handy**: Netzwerk-Adresse aus der Konsole öffnen, quer halten. Für das Panel `?debug` anhängen, falls du den Build testest.
3. Prüfliste:
   - Anfahren: Motor dreht hoch, hörbare Schaltvorgänge, Heck geht leicht in die Knie.
   - Vollbremsung: Nase taucht ein und wippt nach, Reifen quietschen.
   - Kurve bei Tempo: Karosserie legt sich deutlich (bis ~9°) und schwingt beim Gegenlenken nach.
   - Drift: W halten, A oder D halten, S kurz antippen. Lenkung loslassen beendet den Drift.
   - Große Schanze (links vorne, hinter der kleinen Rampe), Treppe (rechts), Bodenwellen (links hinten), Kopfsteinpflaster und Gras (hinten).
   - An der langen Wand (links) entlangschrammen, in Kisten, Kegel, Hydranten und Glasscheiben fahren.
   - Mit geschlossenen Augen: Beschleunigen, Schalten, Driften, Springen, Landen, Schrammen sollten unterscheidbar sein.

## Abweichungen und offene Punkte

- **Kamera-Startwerte**: 7,5 m hinter und 3,2 m über dem Taxi, Blick 0,5 m über dem Dach (Brief: 6 m / 3 m / 1 m).
  Mit den Brief-Werten, gemessen ab Fahrzeugmitte, schnitt der untere Bildrand am Handy das Heck ab. Im Panel umstellbar.
- **Download-Größe**: Der Build ist 4,9 MB (1,8 MB gzip), fast alles das als Base64 eingebettete Rapier-WASM
  (`rapier3d-compat`). Vor Meilenstein 4 die Grenzen von Playgama/YouTube prüfen; Option: nicht-kompatible Rapier-Variante
  mit separater, komprimierter `.wasm`-Datei.
- **Ziel 60 fps auf Mittelklasse-Android**: in der Desktop-Testumgebung (Software-Rendering) 53–60 fps.
  Auf echtem Gerät noch nicht gemessen – bitte am Handy prüfen (Statuszeile mit `?debug`).
- Fehlzündungen sind zufällig (55 % beim Gaswegnehmen über ~62 % Drehzahl); einstellbar in `src/config/audio.ts`.
- Getestet wurde automatisiert mit Headless-Chromium (Fahren, Schalten, Sprung, Drift ein/aus, Bremsen, Rückwärts, Handy-Layout).
  Das Fahrgefühl selbst muss am Gerät abgestimmt werden.
