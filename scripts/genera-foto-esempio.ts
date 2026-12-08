/**
 * Crea foto finte di stanze (disegni semplici, scuri come uno scatto col telefono)
 * per provare il banco con il modello finto, senza usare foto vere dei clienti.
 *
 * Uso: npm run foto-esempio  →  cartella foto-esempio/<stanza>/
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { RADICE } from '../src/config.js';

const L = 1600;
const A = 1200;

const PARETI = ['#e9e1d3', '#dfe6e8', '#efe7da', '#e5e0ea'];
const PAVIMENTI = ['#9a7350', '#b48b62', '#8c8f93', '#c9b79c'];

function stanzaBase(i: number, interno: string): string {
  const parete = PARETI[i % PARETI.length];
  const pavimento = PAVIMENTI[i % PAVIMENTI.length];
  return `<svg width="${L}" height="${A}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="cielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fb8de"/><stop offset="1" stop-color="#dfeaf3"/></linearGradient>
  </defs>
  <rect width="${L}" height="${A}" fill="#cfc8bb"/>
  <polygon points="0,0 300,180 300,860 0,${A}" fill="#d6cfc2"/>
  <polygon points="${L},0 ${L - 300},180 ${L - 300},860 ${L},${A}" fill="#d9d2c5"/>
  <rect x="300" y="180" width="${L - 600}" height="680" fill="${parete}"/>
  <polygon points="0,${A} 300,860 ${L - 300},860 ${L},${A}" fill="${pavimento}"/>
  <polygon points="0,0 300,180 ${L - 300},180 ${L},0" fill="#f1eee8"/>
  <rect x="${560 + (i % 3) * 60}" y="260" width="360" height="300" fill="url(#cielo)" stroke="#ffffff" stroke-width="18"/>
  <line x1="${740 + (i % 3) * 60}" y1="260" x2="${740 + (i % 3) * 60}" y2="560" stroke="#ffffff" stroke-width="10"/>
  <polygon points="60,1040 60,220 200,300 200,935" fill="#8a6a4a" stroke="#5b4330" stroke-width="6"/>
  ${interno}
</svg>`;
}

const ARREDI: Record<string, (i: number) => string> = {
  camera: (i) => `
    <rect x="${520 + i * 20}" y="640" width="560" height="200" rx="10" fill="#f4f1ec" stroke="#b9b2a6" stroke-width="4"/>
    <rect x="${520 + i * 20}" y="560" width="560" height="90" rx="8" fill="#7d6a58"/>
    <rect x="${1120 + i * 10}" y="700" width="120" height="120" fill="#a0846a"/>
    <circle cx="${1180 + i * 10}" cy="670" r="34" fill="#f6e6b8"/>`,
  soggiorno: (i) => `
    <rect x="${480 + i * 25}" y="660" width="640" height="170" rx="24" fill="#5d6f7a"/>
    <rect x="${480 + i * 25}" y="610" width="640" height="80" rx="20" fill="#6f828d"/>
    <rect x="${640 + i * 25}" y="900" width="320" height="70" rx="6" fill="#a37b55"/>
    <rect x="1180" y="420" width="40" height="420" fill="#3c3c3c"/>`,
  cucina: (i) => `
    <rect x="330" y="600" width="${900 - i * 30}" height="260" fill="#ece9e3" stroke="#9e9a92" stroke-width="4"/>
    <rect x="330" y="580" width="${900 - i * 30}" height="26" fill="#6e6a64"/>
    <rect x="330" y="200" width="${900 - i * 30}" height="40" fill="#ece9e3"/>
    <rect x="${700 - i * 10}" y="600" width="160" height="10" fill="#c0c0c0"/>
    <rect x="1000" y="640" width="140" height="200" fill="#d6d3cd" stroke="#9e9a92" stroke-width="4"/>`,
  bagno: (i) => `
    <rect x="${380 + i * 20}" y="620" width="520" height="220" rx="40" fill="#fbfbfb" stroke="#bfc4c7" stroke-width="5"/>
    <rect x="1000" y="560" width="200" height="140" rx="10" fill="#fbfbfb" stroke="#bfc4c7" stroke-width="5"/>
    <rect x="1040" y="330" width="120" height="180" fill="#cfe1ea" stroke="#9fb2bb" stroke-width="6"/>
    <rect x="300" y="180" width="${L - 600}" height="680" fill="none" stroke="#cdd5d8" stroke-width="2" stroke-dasharray="40 40"/>`,
};

function esterno(i: number): string {
  return `<svg width="${L}" height="${A}" xmlns="http://www.w3.org/2000/svg">
  <defs><linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fa9d4"/><stop offset="1" stop-color="#d9e7f2"/></linearGradient></defs>
  <rect width="${L}" height="${A}" fill="url(#c)"/>
  <rect x="0" y="880" width="${L}" height="320" fill="#6d8f4e"/>
  <rect x="${360 + i * 30}" y="420" width="860" height="470" fill="#efe3cf" stroke="#b9a684" stroke-width="6"/>
  <polygon points="${320 + i * 30},430 ${790 + i * 30},200 ${1260 + i * 30},430" fill="#9b4a35"/>
  <rect x="${460 + i * 30}" y="520" width="160" height="150" fill="#5a7891" stroke="#fff" stroke-width="10"/>
  <rect x="${960 + i * 30}" y="520" width="160" height="150" fill="#5a7891" stroke="#fff" stroke-width="10"/>
  <rect x="${720 + i * 30}" y="660" width="140" height="230" fill="#6b4a33"/>
  <circle cx="200" cy="760" r="140" fill="#4f7a3a"/><rect x="185" y="840" width="30" height="80" fill="#5b4330"/>
</svg>`;
}

async function main(): Promise<void> {
  const cartella = path.join(RADICE, 'foto-esempio');
  let totale = 0;
  for (const stanza of [...Object.keys(ARREDI), 'esterno']) {
    mkdirSync(path.join(cartella, stanza), { recursive: true });
    for (let i = 0; i < 3; i++) {
      const svg = stanza === 'esterno' ? esterno(i) : stanzaBase(i, ARREDI[stanza](i));
      const file = path.join(cartella, stanza, `${stanza}-${String(i + 1).padStart(2, '0')}.jpg`);
      // Scuro e un po' caldo, come una foto fatta col telefono a luce artificiale.
      await sharp(Buffer.from(svg)).modulate({ brightness: 0.72, saturation: 0.9 }).tint('#ffe2c4').jpeg({ quality: 85 }).toFile(file);
      totale++;
    }
  }
  console.log(`Create ${totale} foto finte in ${cartella}`);
  console.log('Prova il banco con:  npm run banco -- --foto foto-esempio --modello mock --preset tutti');
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
