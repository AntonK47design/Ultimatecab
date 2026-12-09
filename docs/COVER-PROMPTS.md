# Cover-Prompts für Taxi Mayhem

Für Bildgeneratoren wie Midjourney, DALL·E / ChatGPT, Ideogram, Flux oder Leonardo. Die Prompts sind auf Englisch, weil die Modelle damit am besten arbeiten.

**Wichtig:** Die Prompts erzeugen das Bild **ohne Schrift**. Generierte Schrift ist fast immer fehlerhaft. Das Logo `TAXI MAYHEM` kommt danach drauf: Die Datei `docs/media/logo.png` (transparent) einfach oben links oder oben mittig auflegen.

Playgama braucht drei Formate:

| Slot | Größe | Seitenverhältnis |
|---|---|---|
| square | 800 × 800 | 1:1 |
| landscape | 1920 × 1080 | 16:9 |
| portrait | 1080 × 1920 | 9:16 |

## Warum dieses Motiv klickt
- **Ein klares Hauptmotiv:** das gelbe Taxi, riesig, mitten im Chaos. Auch als kleines Vorschaubild von 150 px noch erkennbar.
- **Mayhem auf einen Blick:** Das Taxi fliegt schräg durch eine zerberstende Werbetafel. Darunter spritzt ein Hydrant, Pappkartons, Pylonen, Zeitungen, Hotdogs und Münzen fliegen durch die Luft, Reifenqualm und Funken. Ein Fahrgast schreit vor Begeisterung und hält eine wackelnde Torte. Passanten springen cartoonhaft zur Seite.
- **Dynamik:** schiefe Kamera (Dutch Angle), Froschperspektive, Weitwinkel, Speed-Lines und Bewegungsunschärfe am Rand.
- **Starke Farben aus dem Spiel:** Taxi-Gelb, Pink und Türkis, hoher Kontrast.
- **Lustig statt brutal:** Chaos mit Gegenständen, niemand wird verletzt (Playgama 4.1.1).
- **Wiedererkennung:** der Low-Poly-Stil des Spiels.
- **Freier Platz für das Logo** oben.

## Basis-Prompt (landscape, 16:9)
```
Explosive low-poly 3D video game key art, pure chaos and mayhem. A chunky bright yellow retro New York style taxi cab bursts through a giant neon billboard and flies diagonally towards the camera in a dramatic dutch angle, all four wheels in the air, tyre smoke trailing behind, sparks shooting from the underbody, shattered low-poly billboard pieces and glowing neon fragments raining down. The cab's rear door is half open, a cartoon passenger screams with joy, hair blown back, clutching a wobbling pink birthday cake with frosting flying off. Below on the street: a knocked-over fire hydrant shooting a huge water fountain, traffic cones, cardboard boxes, newspapers, hot dogs, gold coins and dollar bills exploding through the air, a hot dog cart spinning, cartoon pedestrians diving out of the way unharmed with comic surprised faces, other cars swerving with skid marks. Stylised low-poly city crossing with skyscrapers, brownstones and pink and teal neon signs. Warm golden-hour sky, strong rim light on the taxi. Wide-angle low camera, speed lines and motion blur at the edges, freeze-frame action moment. Flat-shaded polygons, toy-like chunky shapes, saturated taxi yellow #FFC21A, hot pink #FF3D7F, teal #1FD1C1, very high contrast, funny and over the top, empty sky area at the top left for a logo, no text, no letters, no logos.
```

## Square (1:1)
```
Explosive low-poly 3D game icon art, a chunky bright yellow retro taxi cab flying straight at the camera out of an exploding cloud of cardboard boxes, traffic cones and dollar bills, slight fish-eye, dutch angle, tyre smoke and sparks, the cab fills most of the frame. A cartoon passenger leans out screaming with joy, a pink birthday cake flying off its plate. A fire hydrant water fountain and neon signs in the blurred background. Flat-shaded polygons, toy-like, saturated yellow, hot pink and teal, strong rim light, very high contrast, simple readable silhouette, funny chaos, space at the top for a logo, no text, no letters, no logos.
```

## Portrait (9:16)
```
Vertical explosive low-poly 3D video game poster, pure mayhem. A chunky bright yellow retro taxi cab launches off a ramp made of a toppled newspaper stand and flies upwards through the frame, seen from far below in a dramatic worm's-eye view with a strong dutch angle, tyre smoke, sparks, shattered neon billboard pieces raining down. A cartoon passenger screams with joy holding a pink birthday cake, frosting flying. Gold coins, dollar bills, hot dogs, traffic cones and cardboard boxes explode around the car, a fire hydrant shoots a water fountain, cartoon pedestrians dive out of the way unharmed. Tall stylised skyscrapers and brownstones lean in from both sides, pink and teal neon signs, string lights snapping. Warm golden-hour sky. Speed lines, motion blur at the edges. Flat-shaded polygons, toy-like, saturated taxi yellow, hot pink and teal, very high contrast, funny and over the top, clear empty sky in the top third for a logo, no text, no letters, no logos.
```

## Negativ-Prompt (falls der Generator einen hat)
```
text, letters, words, watermark, signature, logo, brand names, real car brands, realistic photo, dark, gloomy, night, blood, injury, hurt people, fire, explosion with flames, weapons, police, green arrow, colored rings, static pose, calm scene, empty street, low contrast, extra wheels, deformed car
```

## Midjourney-Varianten
Diese Parameter ans Ende des Prompts anhängen:
- landscape: `--ar 16:9 --style raw --s 250`
- square: `--ar 1:1 --style raw --s 250`
- portrait: `--ar 9:16 --style raw --s 250`

## Regeln (Playgama und unser Spiel)
- **Keine echten Marken** (4.2.3–4.2.5): Werbetafeln und Schilder ohne lesbare Markennamen, das Auto ohne Hersteller-Logo.
- **Keine Gewalt** (4.1.1): Passanten springen zur Seite, niemand wird angefahren.
- **Keine Elemente aus Crazy Taxi:** kein grüner Zielpfeil, keine farbigen Ringe um Fahrgäste, keine bekannten Figuren.
- **KI-Bilder sind erlaubt** (4.3), aber das Cover soll zum Spiel passen. Falls das Ergebnis zu stark vom Low-Poly-Look abweicht, im Prompt „low-poly, flat-shaded“ stärker betonen oder einen Screenshot aus dem Spiel als Bildvorlage mitgeben (Image-Prompt / Referenzbild).

## Checkliste vor dem Hochladen
1. Als 150-px-Vorschau ansehen: Ist das Taxi sofort erkennbar?
2. Das Logo liegt nicht über dem Taxi oder dem Gesicht des Fahrgasts.
3. Genaue Größe exportieren (800×800, 1920×1080, 1080×1920), PNG oder JPEG, höchstens 10 MB.
