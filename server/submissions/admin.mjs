import { openSubmissions } from './store.mjs';
if (!process.env.HEMA_SUBMISSIONS_DB) throw Error('Set HEMA_SUBMISSIONS_DB to a private persistent path');
const store = openSubmissions(process.env.HEMA_SUBMISSIONS_DB);
try {
  const [command, id] = process.argv.slice(2);
  if (command === 'issue') console.log(JSON.stringify(store.issue()));
  else if (command === 'revoke' && /^[a-f0-9]{32}$/.test(id)) store.revoke(id);
  else throw Error('Use issue or revoke <author-id>. The issue key is displayed once; deliver privately.');
} finally { store.close(); }
