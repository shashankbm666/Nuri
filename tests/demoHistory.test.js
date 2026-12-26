import test from "node:test";
import assert from "node:assert/strict";
import { buildDemoQueue, randomDemoQueue, randomPatientHistory, patientDemo } from "../src/services/demoQueue.js";
import { summarizeHistory, interpretHistory, readingValue } from "../src/services/readingTrends.js";
import { reportName } from "../src/services/reportName.js";

test("all demo scenarios have five dated readings and distinct interpretations", () => {
  const expected = [/heart rate rose each time/, /Temperature fell twice/, /returned/, /repeated exactly/];
  for (const [index, patient] of buildDemoQueue().entries()) {
    const lines = summarizeHistory(patient.demoReadings);
    assert.equal(lines.length, 3);
    assert.ok(lines.every(line => line.values.length === 5));
    assert.match(interpretHistory(lines).takeaway, expected[index]);
  }
});

test("random doctor readings preserve their patterns without exceeding 100% oxygen", () => {
  let queue = buildDemoQueue();
  const original = new Map(queue.map(p => [p.id, summarizeHistory(p.demoReadings).map(l => l.delta)]));
  for (let i = 0; i < 100; i++) {
    const next = randomDemoQueue(queue);
    assert.equal(new Set(next.map(p => p.name)).size, next.length);
    for (const [index, patient] of next.entries()) {
      const { demoReadings, name, ...identity } = patient;
      const { demoReadings: before, ...priorIdentity } = queue[index];
      assert.ok(!queue.some(p => p.name === name));
      assert.deepEqual({ ...identity, name: priorIdentity.name }, priorIdentity);
      demoReadings.forEach((row, j) => {
        for (const key of ["heart_rate", "spo2", "temperature"]) {
          assert.notEqual(row[key], before[j][key]);
        }
      });
      assert.ok(patient.demoReadings.every(row => row.spo2 <= 100));
      assert.deepEqual(summarizeHistory(patient.demoReadings).map(l => l.delta), original.get(patient.id));
    }
    queue = next;
  }
});

test("randomizing each visit keeps the selected slot but changes every vital", () => {
  let queue = buildDemoQueue();
  for (let i = 0; i < 100; i++) {
    const old = patientDemo(queue).visits;
    queue = randomPatientHistory(queue);
    const { visits, profile } = patientDemo(queue);
    assert.equal(new Set(visits.map(v => reportName(v, profile))).size, 5);
    for (const key of ["heart_rate", "spo2", "temperature"]) {
      assert.equal(new Set(visits.map(v => v[key])).size, 5);
      visits.forEach((v, j) => {
        assert.equal(v.id, old[j].id);
        assert.notEqual(v[key], old[j][key]);
        assert.equal(v.source, "demo");
        assert.equal(v.reading_at, v.timestamp);
      });
    }
  }
});

test("invalid readings never become zeros or bridge a gap", () => {
  for (const raw of [null, undefined, NaN, Infinity, false, "", " ", "0x63", -1, 0, 101]) {
    assert.equal(readingValue(raw, "spo2"), null);
  }
  assert.equal(readingValue("98.00", "spo2"), 98);
  const rows = buildDemoQueue()[0].demoReadings;
  rows[1].temperature = null;
  rows[2].heart_rate = null;
  assert.deepEqual(summarizeHistory(rows).map(l => l.values.length), [2, 5]);
});

test("insufficient, unordered, future or mixed-source readings yield no inference", () => {
  const [first, second] = buildDemoQueue()[0].demoReadings;
  for (const rows of [[], [first], [second, first], [first, first],
    [{...first, timestamp: "bad"}, second], [{...first, timestamp: "2999-01-01"}, second],
    [first, {...second, source: "manual"}]]) {
    assert.equal(interpretHistory(summarizeHistory(rows)), null);
  }
  assert.match(interpretHistory(summarizeHistory([first,second])).takeaway, /One comparison/);
});
