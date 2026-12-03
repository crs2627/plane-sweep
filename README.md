# Plane Sweep Visualizer

I built this for CSCI 716 to show how a sweep line finds intersections between line segments.

## Try the example

Open the [live demo](https://crs2627.github.io/plane-sweep/) or open [index.html](index.html) in your browser. The four example segments are already on the grid. Click **Next** to start stepping through the events. Use **Previous** to go back one step or **Reset** to go back to the beginning.

Keep an eye on the event queue and the active segment list. The queue shows what the sweep is set to process next, and the active list shows the nonvertical segments in order from top to bottom.

At step 2, the sweep adds the intersection between A and B to the queue. At step 3, C comes between them in the active list, so the sweep takes their intersection out of the queue. When C ends at step 5, A and B become neighbors again and the intersection goes back into the queue. At step 6, they cross at (5.5, 5.3) and swap places in the active list.

## Draw your own segments

Click **Clear**, then click two grid points to draw a segment. Pick two points in the same column to draw a vertical segment. The sweep updates each time you finish a segment.

For a quick example, draw a segment from (1, 1) to (7, 7) and another from (2, 6) to (8, 0). Click **Next** until the sweep reports the intersection at (4, 4).

If the drawing breaks one of the rules shown under **Drawing rules**, the page explains the problem. Use **Undo** to remove your first point if you're still drawing, or to remove the last completed segment. **Load Example** brings back the original four segments.

## How the code fits together

- [plane_sweep.js](plane_sweep.js) runs the sweep and saves the state after each event. It uses exact arithmetic to order events.
- [app.js](app.js) handles drawing and playback. It uses the saved states to update the plot, queue, active list, and pseudocode highlighting.
- [trace.json](trace.json) contains a saved run from the Python version for comparison.
