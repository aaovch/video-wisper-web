// Owner-side CLI. The worker capability is generated on the workstation.
import { readFileSync, statSync } from 'node:fs';
import { openSubmissions } from './store.mjs';
const database = process.env.HEMA_SUBMISSIONS_DB;
if (!database || !statSync(database).isFile()) throw Error('Missing submissions database');
const {id,title,url} = JSON.parse(readFileSync(0,'utf8'));
const store = openSubmissions(database);
try { store.registerLocal(id,title,url); } finally { store.close(); }
