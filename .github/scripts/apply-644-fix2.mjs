import { readFileSync, writeFileSync } from 'node:fs';
const file = 'src/routes/_tabs.sessions.tsx';
const s = readFileSync(file, 'utf8');
const oldS = `    if (
      radiusRecovery &&
      (onWidenRadius || onShowAllDistances) &&
      shouldOfferRadiusRecovery({`;
const newS = `    if (
      radiusRecovery &&
      radiusKm != null &&
      (onWidenRadius || onShowAllDistances) &&
      shouldOfferRadiusRecovery({`;
const n = s.split(oldS).length - 1;
if (n !== 1) {
  console.error('expected 1 match, got ' + n);
  process.exit(1);
}
writeFileSync(file, s.replace(oldS, newS));
console.log('applied typecheck fix');
