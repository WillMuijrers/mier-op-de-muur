#!/bin/sh
# Zet het spel online op GitHub Pages: bouwen en de map dist/ naar de branch gh-pages pushen.
# Gebruik: npm run deploy
set -e
cd "$(dirname "$0")/.."

npm run build

# Eigen personage NOOIT online zetten (zie .gitignore)
rm -f dist/personage.glb
if [ -e dist/personage.glb ]; then echo "personage.glb staat nog in dist, gestopt"; exit 1; fi

touch dist/.nojekyll   # GitHub Pages: bestanden niet bewerken, gewoon tonen
REPO=$(git remote get-url origin)

cd dist
rm -rf .git
git init -q -b gh-pages
git add -A
git -c user.name="$(git -C .. config user.name)" -c user.email="$(git -C .. config user.email)" commit -q -m "Site bijwerken"
git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push -f "$REPO" gh-pages
rm -rf .git
echo "Klaar! Over een minuutje staat de nieuwe versie online."
