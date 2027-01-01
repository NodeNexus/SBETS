// Gets the two files of a release ready: sbets.apk and update.json, which the installed apps read.
// node android/describe-update.mjs "First line of what is new" "Second line"
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), notes = process.argv.slice(2).join('\n');
const { version } = JSON.parse(readFileSync(join(here, '../package.json'), 'utf8'));
const built = JSON.parse(readFileSync(join(here, 'app/build/outputs/apk/release/output-metadata.json'), 'utf8')).elements[0];
if (built.versionName !== version) throw new Error(`The app is ${built.versionName}, package.json says ${version}. Build it again.`);
if (!notes) throw new Error('Say what is new.');

const apk = readFileSync(join(here, 'app/build/outputs/apk/release', built.outputFile)), out = join(here, 'build/release');
mkdirSync(out, { recursive: true });
copyFileSync(join(here, 'app/build/outputs/apk/release', built.outputFile), join(out, 'sbets.apk'));
const update = { versionCode: built.versionCode, versionName: version, apkUrl: `https://github.com/NodeNexus/SBETS/releases/download/v${version}/sbets.apk`, sha256: createHash('sha256').update(apk).digest('hex'), size: apk.length, releaseNotes: notes };
writeFileSync(join(out, 'update.json'), `${JSON.stringify(update, null, 2)}\n`);
console.log(update, `\nReady in ${out}`);
