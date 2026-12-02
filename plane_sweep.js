function compareSweepX(a, b) {
  const difference = a[0] * b[2] - b[0] * a[2];
  return difference < 0n ? -1 : difference > 0n ? 1 : 0;
}

function sweepPoint([x, y, denominator]) {
  return [Number(x) / Number(denominator), Number(y) / Number(denominator)];
}

function formatSweepPoint(point) {
  return `(${point.map(value => Number(value.toFixed(2))).join(", ")})`;
}

function segmentCrossing(a, b) {
  const [ax, ay] = a.left;
  const [bx, by] = b.left;
  const [arx, ary] = a.direction;
  const [brx, bry] = b.direction;
  const dx = bx - ax;
  const dy = by - ay;
  let denominator = arx * bry - ary * brx;
  let t = dx * bry - dy * brx;
  let u = dx * ary - dy * arx;

  if (denominator === 0n) {
    if (u === 0n && a.left[0] <= b.right[0] && b.left[0] <= a.right[0]) {
      throw new Error(`Redraw ${a.label} or ${b.label} so they do not overlap or touch.`);
    }
    return null;
  }
  if (denominator < 0n) {
    denominator = -denominator;
    t = -t;
    u = -u;
  }
  if (t < 0n || t > denominator || u < 0n || u > denominator) return null;
  if (t === 0n || t === denominator || u === 0n || u === denominator) {
    throw new Error(`Redraw ${a.label} or ${b.label} so their crossing is inside both segments.`);
  }
  return [ax * denominator + t * arx, ay * denominator + t * ary, denominator];
}

function runPlaneSweep(segments) {
  const queue = [];
  const active = [];
  const pending = new Map();
  const result = [];
  const snapshots = [];
  const reportedPairs = new Set();
  const endpoints = new Set();
  const ids = new Set();
  const labels = new Map();

  const records = segments.map(({ id, label, start, end }) => {
    if (!Number.isSafeInteger(id) || ids.has(id)) {
      throw new Error("Segments must have unique integer IDs.");
    }
    ids.add(id);
    labels.set(id, label);
    for (const point of [start, end]) {
      if (!Array.isArray(point) || point.length !== 2 || !point.every(Number.isSafeInteger)) {
        throw new Error("Place segment endpoints on integer grid points.");
      }
    }
    if (start[0] === end[0]) {
      throw new Error(`Give ${label} two endpoints with different x-coordinates.`);
    }
    const [left, right] = start[0] < end[0] ? [start, end] : [end, start];
    for (const point of [left, right]) {
      const key = point.join(",");
      if (endpoints.has(key)) {
        throw new Error(`Two segments share the endpoint (${point.join(", ")}).`);
      }
      endpoints.add(key);
    }
    return { id, label, start: [...left], end: [...right] };
  });

  for (const record of records) {
    const left = [...record.start.map(BigInt), 1n];
    const right = [...record.end.map(BigInt), 1n];
    const segment = {
      id: record.id, label: record.label, left, right,
      direction: [right[0] - left[0], right[1] - left[1]],
    };
    queue.push(
      { type: "start", point: left, segments: [segment] },
      { type: "end", point: right, segments: [segment] },
    );
  }

  // Swap crossing neighbors before changing which segments are active at x.
  const eventPriority = { intersection: 0, end: 1, start: 2 };
  const sortQueue = () => queue.sort((a, b) => {
    const order = compareSweepX(a.point, b.point) ||
      eventPriority[a.type] - eventPriority[b.type];
    if (order !== 0) return order;
    // At a shared x and event type, process higher points first.
    const height = b.point[1] * a.point[2] - a.point[1] * b.point[2];
    return height < 0n ? -1 : height > 0n ? 1 : 0;
  });
  const activeIds = () => active.map(segment => segment.id);
  const pairIds = (a, b) => [a.id, b.id].sort((first, second) => first - second);
  const names = ids => ids.map(id => labels.get(id)).join("/");
  const eventRecord = event => ({
    type: event.type,
    point: sweepPoint(event.point),
    segment_ids: event.segments.map(segment => segment.id),
  });

  function snapshot(event, before, actions, explanation) {
    snapshots.push({
      step: snapshots.length,
      event: event ? eventRecord(event) : null,
      sweep_x: event ? sweepPoint(event.point)[0] : null,
      active_before: before,
      active_after: activeIds(),
      pending_events: queue.map(eventRecord),
      intersections: [...result],
      actions,
      explanation,
    });
  }

  sortQueue();
  snapshot(null, [], [], "Queue all segment endpoints. No segments are active yet.");

  while (queue.length) {
    const event = queue.shift();
    const before = activeIds();
    const actions = [];
    const sentences = [];
    const [a, b] = event.segments;

    function record(type, details, sentence) {
      actions.push({ type, ...details });
      sentences.push(sentence);
    }

    function cancel(first, second) {
      if (!first || !second) return;
      const segmentIds = pairIds(first, second);
      const key = segmentIds.join(",");
      const crossing = pending.get(key);
      if (!crossing) return;
      pending.delete(key);
      queue.splice(queue.indexOf(crossing), 1);
      record("cancel", { segment_ids: segmentIds, point: sweepPoint(crossing.point) },
        `Cancel the queued crossing of ${names(segmentIds)}; they are no longer neighbors.`);
    }

    function checkNeighbors(first, second) {
      if (!first || !second) return;
      const segmentIds = pairIds(first, second);
      const key = segmentIds.join(",");
      const pair = names(segmentIds);
      if (pending.has(key)) {
        record("check", { segment_ids: segmentIds, result: "already_scheduled" },
          `Check neighbors ${pair}: their crossing is already queued.`);
        return;
      }
      const point = segmentCrossing(first, second);
      const order = point ? compareSweepX(point, event.point) : 0;
      const outcome = !point ? "no_intersection" : (order < 0 || reportedPairs.has(key)) ? "past_intersection" : "intersection";
      const descriptions = {
        no_intersection: "no intersection within both segments",
        past_intersection: "their intersection is behind the sweep",
        intersection: "an intersection exists",
      };
      const coordinates = point ? sweepPoint(point) : null;
      record("check", { segment_ids: segmentIds, point: coordinates, result: outcome },
        `Check neighbors ${pair}: ${descriptions[outcome]}.`);
      if (!point || outcome === "past_intersection") return;

      // An isolated interior crossing is already queued just before its x.
      // Finding a new one at the current x indicates a multi-segment contact.
      if (order === 0) {
        throw new Error("Redraw the segments so no more than two meet at a point.");
      }
      const crossing = {
        type: "intersection", point,
        segments: first.id < second.id ? [first, second] : [second, first],
      };
      pending.set(key, crossing);
      queue.push(crossing);
      record("schedule", { segment_ids: segmentIds, point: coordinates },
        `Schedule the crossing of ${pair} at ${formatSweepPoint(coordinates)}.`);
    }

    if (event.type === "start") {
      const [x, y] = event.point;
      const below = active.findIndex(segment => {
        const [dx, dy] = segment.direction;
        const [leftX, leftY] = segment.left;
        return (y - leftY) * dx > (x - leftX) * dy;
      });
      const index = below < 0 ? active.length : below;
      active.splice(index, 0, a);
      record("insert", { segment_ids: [a.id] }, `Insert ${a.label} into the active order.`);
      const above = active[index - 1];
      const next = active[index + 1];
      cancel(above, next);
      checkNeighbors(above, a);
      checkNeighbors(a, next);
    } else if (event.type === "end") {
      const index = active.indexOf(a);
      const above = active[index - 1];
      const below = active[index + 1];
      cancel(above, a);
      cancel(a, below);
      active.splice(index, 1);
      record("remove", { segment_ids: [a.id] }, `Remove ${a.label} from the active order.`);
      checkNeighbors(above, below);
    } else {
      const segmentIds = pairIds(a, b);
      pending.delete(segmentIds.join(","));
      const indexA = active.indexOf(a);
      const indexB = active.indexOf(b);
      if (indexA < 0 || indexB < 0 || Math.abs(indexA - indexB) !== 1) {
        throw new Error("A queued crossing must have two active neighbors.");
      }
      const index = Math.min(indexA, indexB);
      const upper = active[index];
      const lower = active[index + 1];
      const above = active[index - 1];
      const below = active[index + 2];
      cancel(above, upper);
      cancel(lower, below);
      active.splice(index, 2, lower, upper);
      record("swap", { segment_ids: segmentIds }, `Swap ${names(segmentIds)} in the active order.`);
      const point = sweepPoint(event.point);
      reportedPairs.add(segmentIds.join(","));
      result.push(point);
      record("report", { point }, `Report the intersection at ${formatSweepPoint(point)}.`);
      checkNeighbors(above, lower);
      checkNeighbors(upper, below);
    }

    sortQueue();
    snapshot(event, before, actions, sentences.join(" "));
  }
  return { version: 1, segments: records, snapshots, result };
}
