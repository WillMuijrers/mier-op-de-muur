# Mier op de Muur

Je bent een mier in een (gescande) slaapkamer en kruipt over de vloer, de muren en het plafond.
De camera zit vast op de kop van de mier, dus de kamer draait mee.

Online spelen: **https://willmuijrers.github.io/mier-op-de-muur/**

## Starten

```bash
npm install
npm run dev
```

Open de link die verschijnt (meestal http://localhost:5173). Door `--host` werkt het ook op een iPad/telefoon in hetzelfde wifi-netwerk.

## Eigen kamer

1. Scan de kamer met Polycam en exporteer als **GLB** (zonder compressie).
2. Zet het bestand in `public/` en noem het `kamer.glb`. Het spel laadt het dan automatisch.
   Of: sleep het .glb-bestand op het spel / klik op "GLB laden".

## Eigen personage

Zet een mensachtig model (rechtop, armen omlaag) in `public/personage.glb`. Het spel maakt er
automatisch een skelet in, zodat het kan lopen, rennen en vliegen.
Dit bestand staat in `.gitignore`: het blijft op je eigen computer en gaat niet online.
Modellen van bestaande personages (uit films, games of strips) mag je meestal niet openbaar verspreiden.

## Besturing

| Toets | Actie |
| --- | --- |
| W / S, pijltjes | kruipen |
| muis (klik eerst in het beeld) | rondkijken en richten |
| klik / spatie | web schieten |
| L | lampen aan/uit |
| A / D | draaien |
| Shift | rennen |
| C | camera op de kop / achter de mier |
| R | terug naar start |

Op touch-apparaten verschijnt een joystick.

## Hoe het werkt

- `src/crawl.js` – de mier die aan alles plakt (raycasts voor binnenhoeken, oppervlak volgen en buitenhoeken)
- `src/main.js` – spel-lus, camera, besturing, HUD
- `src/room.js` – nep-slaapkamer van blokken
- `src/ant.js` – het mierenmodel
- `src/scan.js` – Polycam-GLB laden (met three-mesh-bvh voor snelle raycasts)
- `src/web.js` – webschieter: schieten, erheen vliegen, landen
- `src/character.js` – eigen personage laden, automatisch skelet en loopbeweging
- `src/lights.js` – plafondspots, tafellamp en nachtlampje
- `src/ambience.js` – mist, lichtbundels en zwevende stofjes

Online zetten: `npm run deploy` bouwt het spel en zet het op de branch `gh-pages` (GitHub Pages). Een `public/personage.glb` wordt daarbij altijd weggelaten.

Gebouwd met [three.js](https://threejs.org) r147 en Vite.
