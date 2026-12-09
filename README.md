# Ember Hollow

Ein rundenbasiertes Roguelite für den Browser, am Desktop und auf dem Handy spielbar. Als Glutklinge steigst du in die Glutsenke unter der erloschenen Stadt Varn hinab, so tief du kannst. Der Tod ist endgültig.

**Spielen:** https://danielsaam.github.io/ember-hollow/

## Auf dem Handy installieren

- **Android (Chrome):** Seite öffnen, Menü ⋮ → „App installieren“ bzw. „Zum Startbildschirm hinzufügen“.
- **iPhone (Safari):** Seite öffnen, Teilen-Symbol → „Zum Home-Bildschirm“.

Danach startet das Spiel im Vollbild und funktioniert auch offline.

## Steuerung

| Aktion | Tasten |
| --- | --- |
| Bewegen / Angreifen | Pfeiltasten, WASD, Numpad |
| Diagonal | Q, E, Z (oder Y), C, Numpad 7/9/1/3 |
| Fähigkeiten | 1–5 (frei belegbare Leiste) |
| Talente | T oder „Talente“ im Heldenbogen |
| Heiltrank | H |
| Warten | Leertaste |
| Treppe hinab | Enter |
| Maus / Touch | Feld antippen: automatisch hinlaufen (stoppt bei Gegnern, Schaden oder Loot) oder angreifen |
| Wischen (Handy) | ein Schritt in die Richtung, auch diagonal |
| Auf dich tippen | warten, auf der Treppe hinabsteigen |
| Fähigkeit gedrückt halten | Beschreibung anzeigen |
| Karte | M oder Minikarte antippen zum Vergrößern; im Menü ein-/ausblendbar |
| ☰ Menü / Esc | Pause: Weiter, Ins Lager (Lauf wird gespeichert), Lauf aufgeben, Musik/Ton |
| Loot | Drüberlaufen hebt auf; im Rucksack antippen zum Anlegen, × zum Wegwerfen |

## Entwicklung

```bash
npm install
npm run dev      # lokaler Server mit Hot Reload
npm run build    # statischer Build nach dist/
```

Jeder Push auf `main` baut das Spiel per GitHub Action und veröffentlicht es auf GitHub Pages.

**Technik:** TypeScript, Vite, [rot.js](https://ondras.github.io/rot.js/) (Dungeon-Generierung, Sichtfeld, Pfadfindung), Canvas mit selbst gezeichneter 8×8-Pixelgrafik (`src/sprites.ts`). Fortschritt zwischen Läufen liegt im localStorage.

## Roadmap

- [x] Prototyp: prozedurale Dungeons, eine Klasse mit 4 Fähigkeiten und Cooldowns, rundenbasierter Kampf, Tod und Neustart
- [x] Prozedurale düstere Ambient-Musik und Soundeffekte (Web Audio)
- [x] Pause-Menü, automatisches Speichern und Fortsetzen von Läufen
- [x] Minikarte mit Treppe, Loot, Tränken und sichtbaren Gegnern
- [x] Sichtbare Ausrüstung an der Spielfigur (Waffe, Helm, Rüstung, Amulett), Helm-Slot
- [x] Charakterbildschirm mit Attributpunkten (Stärke, Ausdauer, Geschick, Wille)
- [x] 4 Biome (Aschenkeller, Moorgrotten, Glutschmiede, Die Leere) mit Bossen, 16 Gegnertypen mit eigenen Mechaniken, Elite-Gegner, Giftsumpf, Lava, Fallen und Schreine mit Segen
- [x] Offene Welt: Oberwelt rund um Varn mit Händler, Gasthaus und Auftragstafel, 4 frei wählbare Hauptdungeons (3 Ebenen + Boss, Gefahr steigt mit jedem Sieg), 3 Nebendungeons mit Wächter, Sieg nach der Leere
- [x] Talentbäume: 3 Bäume pro Klasse mit aktiven und passiven Talenten (je bis Rang 5), frei belegbare Leiste mit 5 Plätzen
- [x] Ausrüstung und Loot: 8 Slots (Waffe, Helm, Rüstung, Handschuhe, Stiefel, Amulett, 2 Ringe), 50 Grundgegenstände, 9 Affixe (u. a. Ausweichen, Regeneration, Dornen), 4 Seltenheiten
- [x] Meta-Progression: Glutsplitter, Lager mit 6 dauerhaften Verbesserungen, freischaltbare Klassen Funkenweber und Aschenwächter
