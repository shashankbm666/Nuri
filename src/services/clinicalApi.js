export const CONFIGURED_SEATS = ["R2", "R1", "L1", "L2"];

// ON DELETE SET NULL can leave the previous status and timestamp behind.
export function normalizeSeat(seat) {
  if (seat.status === "occupied" && seat.patient_id === null && seat.job_id == null) {
    return { ...seat, status: "available", assigned_at: null, patient_name: null };
  }
  return seat;
}

// The legacy API has patient readings, not visit-linked readings. Never infer a visit.
export function createReadingLoader(fetcher, onData, onError) {
  let disposed = false;
  let sequence = 0;
  const controller = new AbortController();
  return {
    async load(base, patient) {
      const request = ++sequence;
      try {
        const response = await fetcher(base + '/api/patients/' + encodeURIComponent(patient) + '/readings?limit=50', { signal: controller.signal });
        if (!response.ok) throw new Error('Readings unavailable');
        const json = await response.json();
        if (!disposed && request === sequence) onData(Array.isArray(json.data) ? json.data : []);
      } catch (error) {
        if (!disposed && request === sequence) onError(error);
      }
    },
    dispose() { disposed = true; controller.abort(); },
  };
}

export async function sendRobotCommand(fetcher, base, action, seat, jobId) {
  if (!['dispatch', 'cancel'].includes(action) || !['R1', 'R2', 'L1', 'L2'].includes(seat)) throw new Error('Invalid robot request');
  const response = await fetcher(base + '/api/robot/' + action, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ seat_name: seat, job_id: jobId }),
  });
  if (!response.ok) throw new Error('Robot request rejected');
  const json = await response.json();
  const status = json.status || json.data?.status;
  if (action === 'dispatch' ? !['pending', 'in_progress'].includes(status) : status !== 'waiting_dispatch') {
    throw new Error('Robot did not accept the requested state');
  }
}
