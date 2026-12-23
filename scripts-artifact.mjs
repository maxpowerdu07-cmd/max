// The page of the claude.ai artifact, from the single-file build: the same document, with the description
// that claude.ai searches. It is published whole (doctype, viewport, styles, script), as built.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const SEARCH = 'Logiciel de coordination sécurité pour un navire en cale sèche. Plans des ponts et profil du navire dessinés au trait, avec les zones à risque, vue 3D du navire et maquette de tuyauterie. On y suit permis de travail, tests de gaz, fire watch, entrées en zone, équipes et coûts, sur ordinateur, tablette et téléphone, de nuit ou de jour. Démonstration : navire, personnes et chiffres fictifs. Proche d’un tableau de permis (permit to work, dry dock safety board).';
const html = readFileSync('dist-artifact/index.html', 'utf8');
// The bundled script holds "<title>" and "<head>" strings too (the report export builds an HTML file):
// the document's own come first.
const at = html.indexOf('</title>') + 8;
if (!/^<!doctype html>/i.test(html) || at < 8 || at > html.indexOf('<script') || !html.includes('id="root"')) throw new Error('Unexpected build layout');
if (SEARCH.length >= 600 || SEARCH.includes('"')) throw new Error('The search description must stay under 600 characters, without double quotes');
mkdirSync('artifact', { recursive: true });
writeFileSync('artifact/drydock-safety-ios.html', html.slice(0, at) + `\n    <meta name="claude:search" content="${SEARCH}" />` + html.slice(at));
console.log('artifact/drydock-safety-ios.html', (html.length / 1024).toFixed(0) + ' KB');
