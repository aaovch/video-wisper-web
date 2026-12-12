import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
export function readTestSource(path,encoding='utf8') {
 const actual=existsSync(path)?path:join('scripts/test-fixtures/archived',path.replace(/^src\/lib\/data\//,''));
 return readFileSync(actual,encoding);
}
