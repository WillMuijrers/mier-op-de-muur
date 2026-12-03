# Mier op de Muur

Browsergame (three.js r147 + Vite, plain JS modules, geen framework). Speler is een mier die over elk oppervlak van een 3D-gescande kamer (Polycam GLB) kruipt; camera zit op de kop.

- Draaien: `npm run dev`. Bouwen: `npm run build`.
- Eenheden zijn meters; Y is omhoog (glTF-standaard).
- Kern-mechaniek staat in `src/crawl.js` (`Crawler.step`). Houd die los van rendering.
- three is vastgezet op 0.147.0: daarna veranderen kleurbeheer (`outputEncoding` → `outputColorSpace`) en lichtsterktes. Bij upgraden beide aanpassen.
- UI-teksten zijn Nederlands. Doelgroep: kinderen/studenten, dus houd code leesbaar en commentaar in het Nederlands.
- Debuggen in de browserconsole: `window.mier` (crawler, scene, camera, spawn).
