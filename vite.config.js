// base './' zorgt dat het spel ook werkt in een submap, zoals op GitHub Pages
// (https://<gebruiker>.github.io/mier-op-de-muur/).
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
});
