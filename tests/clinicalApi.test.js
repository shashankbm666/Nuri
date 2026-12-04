import test from 'node:test';
import assert from 'node:assert/strict';
import { createReadingLoader, sendRobotCommand } from '../src/services/clinicalApi.js';
const ok = data => ({ ok: true, json: async () => ({data}) });

test('late response from the previous patient is discarded even if transport ignores abort', async () => {
 let finishA; const seen = [];
 const a = createReadingLoader(() => new Promise(resolve => { finishA = resolve; }), data => seen.push(data), assert.fail);
 const pending = a.load('', 'dummy-a'); a.dispose();
 const b = createReadingLoader(async () => ok([{id: 'reading-b'}]), data => seen.push(data), assert.fail);
 await b.load('', 'dummy-b'); finishA(ok([{id: 'reading-a'}])); await pending;
 assert.deepEqual(seen, [[{id: 'reading-b'}]]); b.dispose();
});
test('older polls cannot overwrite a newer response', async () => {
 const pending = []; const seen = [];
 const loader = createReadingLoader(() => new Promise(resolve => pending.push(resolve)), data => seen.push(data), assert.fail);
 const first = loader.load('', 'dummy-a'); const second = loader.load('', 'dummy-a');
 pending[1](ok([{id: 2}])); await second; pending[0](ok([{id: 1}])); await first;
 assert.deepEqual(seen, [[{id: 2}]]); loader.dispose();
});
test('HTTP failures are errors and empty readings clear the view', async () => {
 const values=[]; const errors=[]; let response={ok:false};
 const loader=createReadingLoader(async()=>response,d=>values.push(d),e=>errors.push(e));
 await loader.load('', 'dummy-a'); assert.equal(errors.length,1); assert.equal(values.length,0);
 response=ok([]); await loader.load('', 'dummy-a'); assert.deepEqual(values,[[]]); loader.dispose();
});
test('dispatch and recall use the old API with seat_name and require acceptance', async () => {
 const requests=[]; const fetcher=async(url,options)=>{requests.push({url,...options});return {ok:true,json:async()=>({status:url.endsWith("cancel")?"waiting_dispatch":"pending"})};};
 await sendRobotCommand(fetcher, '', 'dispatch', 'R1'); await sendRobotCommand(fetcher, '', 'cancel', 'R1');
 assert.deepEqual(requests.map(r=>r.url), ['/api/robot/dispatch','/api/robot/cancel']);
 for(const r of requests){assert.equal(r.method,'POST');assert.deepEqual(JSON.parse(r.body),{seat_name:'R1'});}
 await assert.rejects(sendRobotCommand(async()=>({ok:false}),'','dispatch','R1'));
 await assert.rejects(sendRobotCommand(async()=>{throw Error('offline');},'','cancel','R1'));
 await assert.rejects(sendRobotCommand(fetcher,'','invalid','R1'));
 assert.equal(requests.length,2);
});
