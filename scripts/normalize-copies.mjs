import {readFileSync} from 'node:fs';
import {normalizeCopy} from '../web/open-model.mjs';
const entries = JSON.parse(readFileSync(0,'utf8'));
process.stdout.write(JSON.stringify(entries.map(({doi, work}) => normalizeCopy(doi, work))));
