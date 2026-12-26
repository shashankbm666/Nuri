import test from "node:test";
import assert from "node:assert/strict";
import { normalizeSeat } from "../src/services/clinicalApi.js";

test("only seats with a patient count as occupied after patient deletion", () => {
  const orphan = { status: "occupied", patient_id: null, job_id: null, assigned_at: "old" };
  const active = { status: "occupied", patient_id: 42, job_id: 17 };
  const seats = [orphan, orphan, active, { status: "available", patient_id: null }].map(normalizeSeat);
  assert.deepEqual(seats.filter(s => s.status === "occupied"), [active]);
  assert.equal(seats[0].assigned_at, null);
  for (const seat of [{ ...active, job_id: null }, { ...orphan, status: "maintenance" }, { status: "occupied" }]) {
    assert.equal(normalizeSeat(seat), seat);
  }
});
