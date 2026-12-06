// Piping systems, keyed by the prefix of the line name (BW-101 → BW).
// `sensitive`: the line carries a flammable or pressurised oil, so hot work on it or near it
// needs it drained, cleaned and locked out first. Colours follow the usual ISO 14726 families.
export const SYSTEMS = {
  BW: { fr: 'Ballast', en: 'Ballast water', color: '#34a853' },
  FO: { fr: 'Combustible', en: 'Fuel oil', color: '#9c6b3c', sensitive: true },
  HFO: { fr: 'Combustible lourd', en: 'Heavy fuel oil', color: '#7a4e2a', sensitive: true },
  DO: { fr: 'Gazole', en: 'Diesel oil', color: '#b5834a', sensitive: true },
  MGO: { fr: 'Gazole marine', en: 'Marine gas oil', color: '#b5834a', sensitive: true },
  LO: { fr: 'Huile de graissage', en: 'Lube oil', color: '#d4a017', sensitive: true },
  HY: { fr: 'Huile hydraulique', en: 'Hydraulic oil', color: '#e8b923', sensitive: true },
  HO: { fr: 'Huile hydraulique', en: 'Hydraulic oil', color: '#e8b923', sensitive: true },
  TO: { fr: 'Huile thermique', en: 'Thermal oil', color: '#c46a1d', sensitive: true },
  FG: { fr: 'Gaz combustible', en: 'Fuel gas', color: '#e5c100', sensitive: true },
  FW: { fr: 'Eau douce', en: 'Fresh water', color: '#0a84ff' },
  SW: { fr: 'Eau de mer', en: 'Sea water', color: '#1fae8f' },
  FF: { fr: 'Incendie', en: 'Fire fighting', color: '#ff453a' },
  BG: { fr: 'Assèchement', en: 'Bilge', color: '#8e8e93' },
  CA: { fr: 'Air comprimé', en: 'Compressed air', color: '#8ecbff' },
  SA: { fr: 'Air de service', en: 'Service air', color: '#8ecbff' },
  ST: { fr: 'Vapeur', en: 'Steam', color: '#c7c7cc' },
  SE: { fr: 'Eaux usées', en: 'Sewage', color: '#6d6d72' },
  EX: { fr: 'Échappement', en: 'Exhaust', color: '#636366' },
};

const OTHER_COLOR = '#aeaeb2';

// Name, colour and sensitivity of a system code, also for codes the table does not know.
export function systemInfo(code) {
  const s = SYSTEMS[code];
  if (s) return { code, ...s, sensitive: !!s.sensitive };
  return { code, fr: code || 'Autre', en: code || 'Other', color: OTHER_COLOR, sensitive: false };
}

// A system written in the model as a code ("FO") or a name ("Fuel oil", "Combustible") → its code.
export function systemCode(value) {
  if (value == null || value === '') return null;
  const raw = String(value).trim(), up = raw.toUpperCase();
  if (SYSTEMS[up]) return up;
  const k = raw.toLowerCase();
  for (const [code, s] of Object.entries(SYSTEMS)) if (s.fr.toLowerCase() === k || s.en.toLowerCase() === k) return code;
  return raw;
}
