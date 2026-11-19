# Plane Sweep Visualizer

I built this for CSCI 716 to show what changes as a sweep line moves across a set of line segments.

## Try the example

Open [index.html](index.html) in a browser. The four-segment example runs in JavaScript when the page opens. There's nothing to install.

Click **Next** to process one event at a time. The queue shows what's coming up, and the active list shows which segments currently meet the sweep line, from top to bottom. **Reset** takes you back to the beginning of the run.

Watch what happens with A and B. The sweep queues their crossing, then cancels it at step 3 when C comes between them. When C ends at step 5, A and B become neighbors again. At step 6, they cross at (5.5, 5.3) and swap places in the active list.

## How the code fits together

- [plane_sweep.js](plane_sweep.js) runs the algorithm and saves a snapshot after each event. It uses integer grid coordinates for endpoints and exact arithmetic to compare event positions.
- [app.js](app.js) defines the example and uses the snapshots to update the SVG, queue, active list, and pseudocode highlight.
- [trace.json](trace.json) contains the saved run from my Python implementation. You can open it with **Load trace** to compare it with the JavaScript run.
