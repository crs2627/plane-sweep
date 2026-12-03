"use strict";

const ui = {
  scene: document.querySelector("#scene"),
  axes: document.querySelector("#axes-layer"),
  segments: document.querySelector("#segments-layer"),
  sweep: document.querySelector("#sweep-layer"),
  intersections: document.querySelector("#intersections-layer"),
  labels: document.querySelector("#labels-layer"),
  currentEvent: document.querySelector("#current-event"),
  intersectionCount: document.querySelector("#intersection-count"),
  eventQueue: document.querySelector("#event-queue"),
  activeOrder: document.querySelector("#active-order"),
  explanation: document.querySelector("#explanation-text"),
  prediction: document.querySelector("#prediction"),
  predictionText: document.querySelector("#prediction-text"),
  predictionChoices: document.querySelector("#prediction-choices"),
  predictionFeedback: document.querySelector("#prediction-feedback"),
  neighborChecks: document.querySelector("#neighbor-checks"),
  neighborCheckButtons: document.querySelector("#neighbor-check-buttons"),
  crossingMath: document.querySelector("#crossing-math"),
  mathIntro: document.querySelector("#math-intro"),
  mathEquations: document.querySelector("#math-equations"),
  mathSolution: document.querySelector("#math-solution"),
  mathDifference: document.querySelector("#math-difference"),
  mathOrder: document.querySelector("#math-order"),
  previousButton: document.querySelector("#previous-button"),
  nextButton: document.querySelector("#next-button"),
  resetButton: document.querySelector("#reset-button"),
  stepCount: document.querySelector("#step-count"),
  exampleButton: document.querySelector("#example-button"),
  drawingStatus: document.querySelector("#drawing-status"),
  grid: document.querySelector("#grid-layer"),
  drawing: document.querySelector("#drawing-layer"),
  undoButton: document.querySelector("#undo-button"),
  clearButton: document.querySelector("#clear-button"),
};

let trace = null;
let stepIndex = 0;
const predictedPairs = new Map();
let labels = new Map();
const customSegments = [];
let firstEndpoint = null;
let cursor = [0, 0];

const plot = { left: 55, bottom: 470, scale: 36, maxX: 13, maxY: 11 };

function toScreen([x, y]) {
  // SVG y increases downward
  return [plot.left + x * plot.scale, plot.bottom - y * plot.scale];
}

function svgElement(tag, attributes, text) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }
  if (text !== undefined) element.textContent = text;
  return element;
}

function drawAxes() {
  ui.axes.replaceChildren();
  const [left, bottom] = toScreen([0, 0]);
  const [right] = toScreen([plot.maxX, 0]);
  const [, top] = toScreen([0, plot.maxY]);
  ui.axes.append(
    svgElement("line", { x1: left, y1: bottom, x2: right, y2: bottom, stroke: "#888" }),
    svgElement("line", { x1: left, y1: bottom, x2: left, y2: top, stroke: "#888" }),
    svgElement("text", { x: right + 15, y: bottom + 5 }, "x"),
    svgElement("text", { x: left - 5, y: top - 15 }, "y"),
  );
  for (let x = 0; x <= plot.maxX; x++) {
    const [sx] = toScreen([x, 0]);
    ui.axes.append(
      svgElement("line", { x1: sx, y1: bottom, x2: sx, y2: bottom + 5, stroke: "#888" }),
      svgElement("text", { x: sx, y: bottom + 23, "text-anchor": "middle" }, x),
    );
  }
  for (let y = 1; y <= plot.maxY; y++) {
    const [, sy] = toScreen([0, y]);
    ui.axes.append(
      svgElement("line", { x1: left - 5, y1: sy, x2: left, y2: sy, stroke: "#888" }),
      svgElement("text", { x: left - 10, y: sy + 5, "text-anchor": "end" }, y),
    );
  }
}

function segmentDistance(x, y, { x1, y1, x2, y2 }) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const projection = ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy);
  const t = Math.max(0, Math.min(1, projection));
  return Math.hypot(x - x1 - t * dx, y - y1 - t * dy);
}

function placeSegmentLabel(segment, lines, placed) {
  const { x1, y1, x2, y2, label } = segment;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy);
  const halfWidth = 5 * label.length + 3;
  const halfHeight = 10;
  const clearance = Math.hypot(halfWidth, halfHeight) + 3;
  let best;

  for (const offset of [clearance, clearance + 10, clearance + 20]) {
    for (const t of [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9]) {
      const anchorX = x1 + t * dx;
      const anchorY = y1 + t * dy;
      for (const side of [1, -1]) {
        const x = anchorX + side * offset * dy / length;
        const y = anchorY - side * offset * dx / length;
        if (x - halfWidth < plot.left || x + halfWidth > plot.left + plot.maxX * plot.scale
            || y - halfHeight < plot.bottom - plot.maxY * plot.scale || y + halfHeight > plot.bottom) continue;

        const overlaps = placed.filter(other =>
          Math.abs(x - other.x) < halfWidth + other.halfWidth
          && Math.abs(y - other.y) < 2 * halfHeight).length;
        const nearLines = lines.filter(line => line !== segment && (
          segmentDistance(x, y, line) < clearance
          || segmentDistance(anchorX, anchorY, line) < 5
          || segmentDistance((x + anchorX) / 2, (y + anchorY) / 2, line) < 5
        )).length;
        const score = overlaps * (lines.length + 1) + nearLines;
        const position = { x, y, anchorX, anchorY, halfWidth, score };
        if (score === 0) return position;
        if (!best || score < best.score) best = position;
      }
    }
  }
  return best ?? { x: (x1 + x2) / 2, y: (y1 + y2) / 2, halfWidth };
}

function drawSegments(records, snapshot) {
  const active = new Set(snapshot.active_after);
  const affected = new Set(snapshot.event?.segment_ids ?? []);
  ui.segments.replaceChildren();
  ui.labels.replaceChildren();
  const lines = records.map(segment => {
    const [x1, y1] = toScreen(segment.start);
    const [x2, y2] = toScreen(segment.end);
    return { ...segment, x1, y1, x2, y2 };
  });
  const placed = [];
  for (const segment of lines) {
    const { x1, y1, x2, y2 } = segment;
    const color = affected.has(segment.id) ? "#b45309"
      : active.has(segment.id) ? "#1455b5" : "#777";
    const group = svgElement("g", { id: `segment-${segment.id}` });
    group.append(
      svgElement("title", {}, `${segment.label}: (${segment.start}) to (${segment.end})`),
      svgElement("line", { x1, y1, x2, y2, class: "neighbor-highlight", "aria-hidden": "true" }),
      svgElement("line", { x1, y1, x2, y2, class: "prediction-highlight", "aria-hidden": "true" }),
      svgElement("line", { x1, y1, x2, y2, stroke: color, "stroke-width": affected.has(segment.id) ? 3 : 2 }),
      svgElement("circle", { cx: x1, cy: y1, r: 3, fill: color }),
      svgElement("circle", { cx: x2, cy: y2, r: 3, fill: color }),
    );
    ui.segments.append(group);
    const position = placeSegmentLabel(segment, lines, placed);
    placed.push(position);
    if (position.anchorX !== undefined) {
      ui.labels.append(svgElement("line", {
        x1: position.anchorX, y1: position.anchorY, x2: position.x, y2: position.y,
        stroke: color, "stroke-width": 1.2, "stroke-dasharray": "2 2",
        "pointer-events": "none", "aria-hidden": "true",
      }));
    }
    ui.labels.append(svgElement("text", {
      x: position.x, y: position.y, "text-anchor": "middle",
      "dominant-baseline": "central", class: "segment-label",
    }, segment.label));
  }
}

function eventText(event) {
  const names = event.segment_ids.map(id => labels.get(id)).join("/");
  if (event.type === "vertical") return `vertical: ${names} at x = ${event.point[0]}`;
  return `${event.type}: ${names} at ${formatSweepPoint(event.point)}`;
}

function renderList(element, items) {
  element.replaceChildren();
  for (const text of items) {
    const item = document.createElement("li");
    item.textContent = text;
    element.append(item);
  }
}

function renderCrossingMath(snapshot) {
  const event = snapshot?.event;
  ui.crossingMath.hidden = event?.type !== "intersection" && event?.type !== "vertical";
  if (ui.crossingMath.hidden) {
    ui.crossingMath.open = false;
    return;
  }

  if (event.type === "vertical") {
    const [id] = event.segment_ids;
    const { label, start: [x, bottom], end: [, top] } =
      trace.segments.find(segment => segment.id === id);
    ui.mathIntro.textContent = `${label} lies on x = ${x}, from y = ${bottom} to y = ${top}. ` +
      `The sweep searches the active order for heights in this range. Substituting x = ${x} into a segment’s equation gives its height.`;
    const reports = snapshot.actions.filter(action => action.type === "report");
    renderList(ui.mathEquations, reports.map(({ segment_ids: [, otherId], point }) => {
      const { label: otherLabel, start: [leftX, leftY], end: [rightX, rightY] } =
        trace.segments.find(segment => segment.id === otherId);
      const dx = rightX - leftX;
      const dy = rightY - leftY;
      const numerator = leftY * dx + dy * (x - leftX);
      const value = numerator % dx === 0 ? numerator / dx : `${numerator}/${dx}`;
      const rounded = point.some(coordinate => Number(coordinate.toFixed(2)) !== coordinate);
      return `${otherLabel}: y = ${leftY} + (${dy}/${dx})(${x} − ${leftX}) = ${value}. Intersection at ${formatSweepPoint(point)}${rounded ? " (rounded)" : ""}.`;
    }));
    ui.mathSolution.textContent = reports.length ? "" : "No active segment crosses within this y-range.";
    ui.mathDifference.textContent = "";
    ui.mathOrder.textContent = "The plane sweep reports these points without changing the active order.";
    return;
  }

  ui.mathIntro.textContent = "Find each line’s slope, then use either endpoint to write its equation.";
  const lines = event.segment_ids.map(id => {
    const { label, start: [x, y], end: [endX, endY] } =
      trace.segments.find(segment => segment.id === id);
    const dx = endX - x;
    const dy = endY - y;
    return { label, x, endX, dx, dy, interceptNumerator: y * dx - dy * x };
  });
  renderList(ui.mathEquations, lines.map(({ label, dx, dy, interceptNumerator }) =>
    `${label}: ${dx}y = ${dy}x ${interceptNumerator < 0 ? "−" : "+"} ${Math.abs(interceptNumerator)}`));

  const [a, b] = lines;
  const coefficient = a.dy * b.dx - b.dy * a.dx;
  const constant = b.interceptNumerator * a.dx - a.interceptNumerator * b.dx;
  const point = formatSweepPoint(event.point);
  const rounded = event.point.some(value => Number(value.toFixed(2)) !== value);
  ui.mathSolution.textContent =
    `Set the two heights equal and clear the denominators. That gives ${coefficient}x = ${constant}, ` +
    `so x = ${constant}/${coefficient}. Substituting into either line gives the intersection at ${point}${rounded ? " (rounded)" : ""}.`;

  ui.mathSolution.textContent +=
    ` The intersection lies inside both segments because its x-coordinate is between ${a.x} and ${a.endX} ` +
    `for ${a.label}, and between ${b.x} and ${b.endX} for ${b.label}.`;

  const denominator = a.dx * b.dx;
  const offset = constant < 0 ? `+ ${-constant}` : `− ${constant}`;
  const leftSign = coefficient > 0 ? "negative" : "positive";
  const rightSign = coefficient > 0 ? "positive" : "negative";
  ui.mathDifference.textContent =
    `Subtract ${b.label}’s height from ${a.label}’s: (${coefficient}x ${offset})/${denominator}. ` +
    `That is (${coefficient}/${denominator}) × (x − (${constant}/${coefficient})). ` +
    `The difference is ${leftSign} just before the intersection, zero at the intersection, and ${rightSign} just after it.`;

  const pairOrder = order => order.filter(id => event.segment_ids.includes(id))
    .map(id => labels.get(id)).join(" above ");
  ui.mathOrder.textContent =
    `Before the intersection, ${pairOrder(snapshot.active_before)}. After the intersection, ${pairOrder(snapshot.active_after)}.`;
}

function renderNeighborChecks(actions = []) {
  const checks = actions.filter(action => action.type === "check");
  ui.neighborChecks.hidden = checks.length === 0;
  ui.neighborCheckButtons.replaceChildren();

  const buttons = checks.map(check => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = check.segment_ids.map(id => labels.get(id)).join(" / ");
    return button;
  });

  function selectCheck(index) {
    const pair = checks[index].segment_ids;
    for (const segment of ui.segments.children) {
      segment.classList.toggle("checked-neighbor", pair.some(id => segment.id === `segment-${id}`));
    }
    buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(i === index)));
  }

  buttons.forEach((button, index) => {
    button.addEventListener("click", () => selectCheck(index));
    ui.neighborCheckButtons.append(button);
  });
  if (buttons.length) selectCheck(0);
}

function pairLabel(pair) {
  return pair.map(id => labels.get(id)).join(" / ");
}

function renderPrediction() {
  predictedPairs.clear();
  ui.predictionChoices.replaceChildren();
  ui.predictionFeedback.textContent = "";
  const next = trace?.snapshots[stepIndex + 1];
  const checks = next?.actions.filter(action => action.type === "check") ?? [];
  // A start at the top or bottom adds an obvious pair. An interior start,
  // an end that closes a gap, or a swap with outside neighbors is worth a guess.
  ui.prediction.hidden = checks.length === 0 ||
    (next.event.type === "start" && checks.length < 2);
  if (ui.prediction.hidden) {
    ui.predictionText.textContent = "";
    return;
  }

  const names = next.event.segment_ids.map(id => labels.get(id));
  const [first, second] = names;
  const count = checks.length === 1 ? "Pick one pair." : "Pick two pairs.";
  const questions = {
    start: `When ${first} joins the active list, which pairs will the sweep check?`,
    end: `When ${first} leaves the active list, which pair will the sweep check?`,
    intersection: `After ${first} and ${second} swap places, which ${checks.length === 1 ? "pair" : "pairs"} will the sweep check?`,
  };
  ui.predictionText.textContent = `${questions[next.event.type]} ${count}`;

  const options = new Map(checks.map(({ segment_ids: pair }) => [pair.join(","), pair]));
  const correctCount = options.size;
  const ids = [...new Set([...checks.flatMap(check => check.segment_ids), ...next.event.segment_ids])]
    .sort((a, b) => a - b);
  // Include the actual checks and up to three other pairs involved in this event.
  for (let i = 0; i < ids.length && options.size < correctCount + 3; i++) {
    for (let j = i + 1; j < ids.length && options.size < correctCount + 3; j++) {
      const pair = [ids[i], ids[j]];
      options.set(pair.join(","), pair);
    }
  }
  const choices = [...options.values()].sort(([a, b], [c, d]) => a - c || b - d);
  for (const pair of choices) {
    const key = pair.join(",");
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = pairLabel(pair);
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => {
      if (predictedPairs.has(key)) predictedPairs.delete(key);
      else predictedPairs.set(key, pair);
      button.setAttribute("aria-pressed", String(predictedPairs.has(key)));
      const previewIds = new Set([...predictedPairs.values()].flat().map(id => `segment-${id}`));
      for (const segment of ui.segments.children) {
        segment.classList.toggle("predicted-neighbor", previewIds.has(segment.id));
      }
    });
    ui.predictionChoices.append(button);
  }
}

function renderSnapshot() {
  const snapshot = trace.snapshots[stepIndex];
  renderPrediction();
  highlightPseudocode(snapshot.event?.type ?? "initial", snapshot.actions);
  drawSegments(trace.segments, snapshot);
  renderNeighborChecks(snapshot.actions);
  ui.sweep.replaceChildren();
  ui.intersections.replaceChildren();
  if (snapshot.sweep_x !== null) {
    const [x, bottom] = toScreen([snapshot.sweep_x, 0]);
    const [, top] = toScreen([0, plot.maxY]);
    ui.sweep.append(svgElement("line", {
      x1: x, y1: top, x2: x, y2: bottom, stroke: "#555",
      "stroke-dasharray": "6 4",
    }));
  }
  for (const point of snapshot.intersections) {
    const [cx, cy] = toScreen(point);
    ui.intersections.append(svgElement("circle", { cx, cy, r: 4, fill: "#14733c" }));
  }
  if (snapshot.event) {
    const [cx, cy] = toScreen(snapshot.event.point);
    ui.intersections.append(svgElement("circle", {
      cx, cy, r: 7, fill: "none", stroke: "#b45309", "stroke-width": 2,
    }));
  }
  ui.currentEvent.textContent = snapshot.event ? eventText(snapshot.event) : "None";
  ui.intersectionCount.textContent = String(snapshot.intersections.length);
  renderList(ui.eventQueue, snapshot.pending_events.map(eventText));
  renderList(ui.activeOrder, snapshot.active_after.map(id => labels.get(id)));
  document.querySelector("#queue-empty").hidden = snapshot.pending_events.length > 0;
  document.querySelector("#status-empty").hidden = snapshot.active_after.length > 0;
  ui.explanation.textContent = snapshot.explanation;
  renderCrossingMath(snapshot);
  ui.stepCount.textContent = `Step ${stepIndex} of ${trace.snapshots.length - 1}`;
  ui.nextButton.disabled = stepIndex === trace.snapshots.length - 1;
  ui.previousButton.disabled = stepIndex === 0;
  ui.resetButton.disabled = stepIndex === 0;
}

function highlightPseudocode(kind, actions = []) {
  const descriptions = {
    initial: "Setup",
    start: "Start event",
    end: "End event",
    intersection: "Intersection event",
    vertical: "Vertical segment",
  };
  for (const block of Object.keys(descriptions)) {
    const element = document.querySelector(`#code-${block}`);
    element.classList.toggle("current-code", block === kind);
    if (block === kind) element.setAttribute("aria-current", "step");
    else element.removeAttribute("aria-current");
  }
  const actionTypes = new Set(actions.map(action => action.type));
  const actionLines = {
    "active-order": ["insert", "remove", "swap"].some(action => actionTypes.has(action)),
    verify: kind === "intersection",
    "crossing-report": kind === "intersection" && actionTypes.has("report"),
    "vertical-report": kind === "vertical" && actionTypes.has("report"),
  };
  for (const action of ["insert", "remove", "swap", "cancel", "check", "schedule", "range"]) {
    actionLines[action] = actionTypes.has(action);
  }
  for (const [line, highlighted] of Object.entries(actionLines)) {
    document.querySelector(`#code-${line}`).classList.toggle("current-code", highlighted);
  }
  document.querySelector("#pseudocode-status").textContent = descriptions[kind] ?? "Complete a valid drawing to highlight an event.";
}

function loadTrace(data) {
  if (data.version !== 1 || !Array.isArray(data.segments)
      || !Array.isArray(data.snapshots) || data.snapshots.length === 0) {
    throw new Error("Expected a version 1 trace with segments and snapshots.");
  }
  trace = data;
  labels = new Map(trace.segments.map(segment => [segment.id, segment.label]));
  stepIndex = 0;
  renderSnapshot();
}

ui.previousButton.addEventListener("click", () => {
  if (trace && stepIndex > 0) {
    stepIndex--;
    renderSnapshot();
  }
});

ui.nextButton.addEventListener("click", () => {
  if (trace && stepIndex < trace.snapshots.length - 1) {
    const showAnswer = !ui.prediction.hidden;
    const guess = new Map(predictedPairs);
    stepIndex++;
    renderSnapshot();
    if (showAnswer) {
      const { event, actions } = trace.snapshots[stepIndex];
      const actual = actions.filter(action => action.type === "check").map(action => action.segment_ids);
      const pairs = actual.map(pairLabel).join(" and ");
      const correct = guess.size === actual.length && actual.every(pair => guess.has(pair.join(",")));
      const names = event.segment_ids.map(id => labels.get(id));
      let reason;
      if (event.type === "start") {
        const neighbors = actual.map(pair => labels.get(pair.find(id => id !== event.segment_ids[0])));
        reason = `${names[0]} is now between ${neighbors.join(" and ")}.`;
      } else if (event.type === "end") {
        reason = `Removing ${names[0]} closed the gap between ${actual[0].map(id => labels.get(id)).join(" and ")}.`;
      } else {
        reason = `${names.join(" and ")} swapped places. They stayed neighbors with each other, so the sweep only checked the new pairs on the outside.`;
      }
      const response = correct ? "Correct! " : guess.size
        ? `You picked ${[...guess.values()].map(pairLabel).join(" and ")}. ` : "";
      ui.predictionFeedback.textContent = `${response}The sweep checked ${pairs}. ${reason}`;
    }
  }
});

ui.resetButton.addEventListener("click", () => {
  if (trace) {
    stepIndex = 0;
    renderSnapshot();
  }
});

const exampleSegments = [
  { id: 0, label: "A", start: [0, 2], end: [10, 8] },
  { id: 1, label: "B", start: [1, 8], end: [11, 2] },
  { id: 2, label: "C", start: [2, 5], end: [4, 5] },
  { id: 3, label: "D", start: [3, 10], end: [12, 10] },
];

function drawGrid() {
  const [left, bottom] = toScreen([0, 0]);
  const [right, top] = toScreen([plot.maxX, plot.maxY]);
  for (let x = 0; x <= plot.maxX; x++) {
    const [sx] = toScreen([x, 0]);
    ui.grid.append(svgElement("line", { x1: sx, y1: top, x2: sx, y2: bottom }));
  }
  for (let y = 0; y <= plot.maxY; y++) {
    const [, sy] = toScreen([0, y]);
    ui.grid.append(svgElement("line", { x1: left, y1: sy, x2: right, y2: sy }));
  }
}

function drawMarkers() {
  ui.drawing.replaceChildren();
  if (firstEndpoint) {
    const [cx, cy] = toScreen(firstEndpoint);
    ui.drawing.append(svgElement("circle", { cx, cy, r: 5, fill: "#1455b5" }));
  }
  if (document.activeElement === ui.scene) {
    const [cx, cy] = toScreen(cursor);
    ui.drawing.append(svgElement("circle", {
      cx, cy, r: 8, fill: "none", stroke: "#1455b5", "stroke-width": 2,
    }));
  }
}

function showDrawingWithoutPlayback(message) {
  trace = null;
  renderPrediction();
  drawSegments(customSegments, { active_after: [] });
  renderNeighborChecks();
  ui.sweep.replaceChildren();
  ui.intersections.replaceChildren();
  ui.currentEvent.textContent = "None";
  ui.intersectionCount.textContent = "0";
  renderList(ui.eventQueue, []);
  renderList(ui.activeOrder, []);
  document.querySelector("#queue-empty").hidden = false;
  document.querySelector("#status-empty").hidden = false;
  ui.previousButton.disabled = true;
  ui.nextButton.disabled = true;
  ui.resetButton.disabled = true;
  ui.stepCount.textContent = "";
  ui.explanation.textContent = message;
  renderCrossingMath(null);
  highlightPseudocode(null);
}

function updateDrawingControls(message) {
  ui.undoButton.disabled = customSegments.length === 0 && firstEndpoint === null;
  ui.clearButton.disabled = ui.undoButton.disabled;
  ui.drawingStatus.textContent = message;
  drawMarkers();
}

function refreshSweep(message) {
  updateDrawingControls(message);
  if (customSegments.length === 0) {
    showDrawingWithoutPlayback("Draw a segment to see the plane sweep events.");
    return;
  }

  let nextTrace;
  try {
    nextTrace = runPlaneSweep(customSegments);
  } catch (error) {
    const feedback = `${error.message} Use Undo to remove the last segment.`;
    showDrawingWithoutPlayback(feedback);
    ui.drawingStatus.textContent = feedback;
    return;
  }
  loadTrace(nextTrace);
}

function loadExample() {
  customSegments.splice(0, customSegments.length, ...exampleSegments);
  firstEndpoint = null;
  refreshSweep("Example loaded. Click Next to step through the plane sweep algorithm or edit the drawing.");
}

function placeEndpoint(point) {
  const [x, y] = point;
  if (firstEndpoint?.[0] === x && firstEndpoint[1] === y) {
    ui.drawingStatus.textContent = "Choose a different grid point for the second endpoint.";
    drawMarkers();
    return;
  }
  if (customSegments.some(({ start, end }) =>
    (start[0] === x && start[1] === y) || (end[0] === x && end[1] === y))) {
    ui.drawingStatus.textContent = `(${x}, ${y}) is already an endpoint. Choose another point.`;
    drawMarkers();
    return;
  }
  if (!firstEndpoint) {
    firstEndpoint = point;
    updateDrawingControls(`First endpoint at (${x}, ${y}). Choose the second endpoint.`);
    return;
  }
  const id = customSegments.length;
  const label = id < 26 ? String.fromCharCode(65 + id) : `S${id + 1}`;
  customSegments.push({ id, label, start: firstEndpoint, end: point });
  firstEndpoint = null;
  refreshSweep(`Added ${label}. Click Next to step through the plane sweep algorithm or draw another segment.`);
}

ui.scene.addEventListener("click", event => {
  const matrix = ui.scene.getScreenCTM();
  if (!matrix) return;
  const point = ui.scene.createSVGPoint();
  point.x = event.clientX;
  point.y = event.clientY;
  const svgPoint = point.matrixTransform(matrix.inverse());
  const x = Math.round((svgPoint.x - plot.left) / plot.scale);
  const y = Math.round((plot.bottom - svgPoint.y) / plot.scale);
  if (x < 0 || x > plot.maxX || y < 0 || y > plot.maxY) return;
  cursor = [x, y];
  placeEndpoint(cursor);
});

ui.scene.addEventListener("keydown", event => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    placeEndpoint(cursor);
    return;
  }
  const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowDown: [0, -1], ArrowUp: [0, 1] };
  if (!Object.hasOwn(moves, event.key)) return;
  event.preventDefault();
  const [dx, dy] = moves[event.key];
  cursor = [
    Math.min(plot.maxX, Math.max(0, cursor[0] + dx)),
    Math.min(plot.maxY, Math.max(0, cursor[1] + dy)),
  ];
  ui.drawingStatus.textContent = `Grid point (${cursor.join(", ")}). Press Enter to place an endpoint.`;
  drawMarkers();
});

ui.scene.addEventListener("focus", drawMarkers);
ui.scene.addEventListener("blur", drawMarkers);
ui.exampleButton.addEventListener("click", loadExample);
ui.undoButton.addEventListener("click", () => {
  if (firstEndpoint) firstEndpoint = null;
  else customSegments.pop();
  refreshSweep("Choose the first endpoint.");
});
ui.clearButton.addEventListener("click", () => {
  customSegments.length = 0;
  firstEndpoint = null;
  refreshSweep("Choose the first endpoint.");
});

drawAxes();
drawGrid();
loadExample();
