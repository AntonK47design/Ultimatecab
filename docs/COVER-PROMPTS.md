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
- **Ein klares Hauptmotiv:** das gelbe Taxi, groß, im Sprung, leicht schräg zur Kamera. Das ist auch als kleines Vorschaubild von 150 px noch erkennbar.
- **Bewegung und Übermut:** Das Taxi fliegt über eine Rampe, Münzen und Geldscheine wirbeln, ein Fahrgast jubelt mit einer Torte im Arm. Das zeigt sofort: chaotisch, lustig, Geld verdienen.
- **Starke Farben aus dem Spiel:** Taxi-Gelb, Pink und Türkis vor einem warmen Abendhimmel. Hoher Kontrast, keine düsteren Töne.
- **Wiedererkennung:** der Low-Poly-Stil des Spiels, damit das Cover hält, was es verspricht.
- **Freier Platz für das Logo:** oben, damit Logo und Taxi sich nicht überdecken.

## Basis-Prompt (landscape, 16:9)
```
Low-poly 3D video game key art, a chunky bright yellow retro New York style taxi cab jumping high through the air off a wooden ramp, three-quarter front view, tilted dynamically towards the camera, filling the right half of the image. A cheerful cartoon passenger leans out of the rear window, laughing and holding a pink birthday cake that is just about to slide off. Gold coins and green dollar bills burst out behind the car, small sparks and motion streaks. Below: a busy stylised city crossing with low-poly brownstone and skyscraper buildings, glowing fictional neon billboards in hot pink and teal, string lights across the street, a few low-poly pedestrians jumping out of the way, cartoon-style. Warm golden-hour sky with soft pink clouds, sun behind the buildings creating rim light on the taxi. Flat-shaded polygons, toy-like, clean chunky shapes, saturated colours: taxi yellow #FFC21A, hot pink #FF3D7F, teal #1FD1C1. High contrast, crisp edges, playful and energetic, mobile game cover, empty sky area at the top left for a logo, no text, no letters, no logos.
```

## Square (1:1)
```
Low-poly 3D mobile game icon art, a chunky bright yellow retro taxi cab flying towards the camera over a ramp, big and centred, taking up most of the frame, slight fish-eye perspective. A happy cartoon passenger waves from the window holding a pink birthday cake, gold coins and dollar bills flying around the car. Blurred low-poly city street with pink and teal neon signs in the background, warm sunset sky. Flat-shaded polygons, toy-like, saturated yellow, hot pink and teal, strong rim light, high contrast, simple readable silhouette, space at the top for a logo, no text, no letters, no logos.
```

## Portrait (9:16)
```
Vertical low-poly 3D video game poster, a chunky bright yellow retro taxi cab leaping off a ramp in the lower half of the image, seen from below at a dramatic angle, a cheerful cartoon passenger holding a pink birthday cake leaning out of the window, gold coins and dollar bills exploding upward. Tall stylised low-poly skyscrapers and brownstones rising on both sides, glowing fictional neon billboards in hot pink and teal, string lights across the street, low-poly pedestrians jumping aside. Warm golden-hour sky. Flat-shaded polygons, toy-like, saturated taxi yellow, hot pink and teal, high contrast, energetic and funny, clear empty sky in the top third for a logo, no text, no letters, no logos.
```

## Negativ-Prompt (falls der Generator einen hat)
```
text, letters, words, watermark, signature, logo, brand names, real car brands, realistic photo, dark, gloomy, night, blood, injury, violence, crash victims, guns, green arrow, colored rings, blurry, low contrast, cluttered, extra wheels, deformed car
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
