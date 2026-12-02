# Plane Sweep Visualizer

I built this for CSCI 716 to show what changes as a sweep line moves across a set of line segments.

## Try the example

Open [index.html](index.html) in a browser. The four example segments are already on the grid when the page opens. There's nothing to install.

Use **Next** and **Previous** to move one event at a time. The queue shows what's coming up, and the active list shows which segments currently meet the sweep line, from top to bottom. **Reset** takes you back to the beginning of the run.

Watch what happens with A and B. The sweep queues their crossing, then cancels it at step 3 when C comes between them. When C ends at step 5, A and B become neighbors again. At step 6, they cross at (5.5, 5.3) and swap places in the active list.

## Draw your own segments

Click **Clear** to start with an empty grid, then click two grid points for each segment. **Load Example** restores the four original segments. Different segments
can have endpoints in the same column at different heights. Two points in
the same column draw a vertical segment. When events share a column, the
sweep handles crossings between nonvertical segments first, then vertical
segments, ends, and starts. A vertical event reports all crossings along
that segment without changing the active order. For a quick
test, draw (1, 1) to (7, 7) and (2, 6) to (8, 0). The sweep updates after each completed segment. Use
**Next** to find the crossing at (4, 4). If a segment makes the drawing invalid,
the page explains why and pauses playback until you fix it. **Undo** removes the last endpoint
in progress or the last completed segment. **Clear** empties the drawing.

## How the code fits together

- [plane_sweep.js](plane_sweep.js) runs the algorithm and saves a snapshot after each event. It uses integer grid coordinates for endpoints and exact arithmetic to compare event positions.
- [app.js](app.js) defines the example and uses the snapshots to update the SVG, queue, active list, and pseudocode highlight.
- [trace.json](trace.json) contains the saved Python run for comparison.
