# Following a saved track

Open **En route → Bike computer → Navigation → Start GPS** with a route loaded. In German the path is **Unterwegs → Fahrradcomputer → Navigation → GPS starten**. A trip without a departure date works too. Open the app online once so its offline files are installed. Navigation needs no additional maps or model download.

The diagram faces north. The large dot is your position. Arrows mark the planned direction. Turns come from bends in the track. A bend can be a curve in the same road, and a fork can go straight ahead. Check the actual signs. A track gap ends the instructions for that section.

## What the warnings mean

- **Check course** appears when the distance exceeds both 45 m and twice the reported accuracy. **Off route** uses the existing 300 m limit. The earlier warning clears within 25 m or the reported accuracy, whichever is larger.
- The bearing and straight-line distance refer to a point on the track. There may be a river or another obstacle in between. The dashed line shows your recent ride, with its own approximate length. It can help you retrace a detour. The view keeps at most 180 samples. If the trail is interrupted or you start away from the track, there may be no dashed line.
- **Check direction** means your route kilometres have been decreasing. If the same location occurs several times, choose the kilometre for your part of the ride.
- A position older than 15 seconds or with reported accuracy worse than 50 m cannot give turn instructions. A track more than 5 km away is out of range.

**Stop GPS**, returning to the overview, closing the computer or hiding the app ends the session and discards the trail. Start GPS again to resume. A separate position update in the overview still sets your saved progress. The navigation view itself never changes it.

## Checks for a field ride

1. While stationary, start with a short, familiar route in flight mode. Compare a bend and a junction with the displayed distance and direction.
2. At a known detour, check the early warning, the marker for the track and the dashed return trail. Check that the trail shortens as you retrace it and disappears on rejoining.
3. Switch apps and return. Confirm that GPS stays paused until you restart it. Deny location access once and check that manual positioning is still available.
4. Repeat on a loop and on an out-and-back track. Confirm the selected route kilometre and the direction of the arrows, especially after a tight turn.

The release precaches `/tools/navigation/guide.js` alongside the other independent tools. The browser imports it on opening Navigation. The existing size report groups all `/tools/` files under Bag planner. Include the guide's own gzip bytes when assessing the full cost of the feature.
