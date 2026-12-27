{
  "version": "1.5.0",
  "startPoint": { "x": 20, "y": 12, "headingDeg": 0, "locked": false },
  "lines": [
    {
      "id": "run-1",
      "kind": "atomic",
      "name": "Run One",
      "color": "#ffc516",
      "locked": false,
      "endPoint": { "x": 60, "y": 12 },
      "controlPoints": [],
      "heading": { "type": "tangential", "reverse": false },
      "waitBeforeMs": 0,
      "waitAfterMs": 0,
      "waitBeforeName": "",
      "waitAfterName": ""
    },
    {
      "id": "run-2",
      "kind": "atomic",
      "name": "Run Two",
      "color": "#4ade80",
      "locked": false,
      "endPoint": { "x": 100, "y": 14 },
      "controlPoints": [{ "x": 80, "y": 18 }],
      "heading": { "type": "tangential", "reverse": false },
      "waitBeforeMs": 0,
      "waitAfterMs": 0,
      "waitBeforeName": "",
      "waitAfterName": ""
    }
  ],
  "shapes": [],
  "sequence": [
    { "kind": "path", "lineId": "run-1" },
    { "kind": "wait", "id": "pause", "name": "Pause", "durationMs": 500, "locked": false },
    { "kind": "path", "lineId": "run-2" }
  ],
  "fieldPoints": [],
  "settings": { "fieldMap": "biobuzz.webp", "rWidth": 18, "rHeight": 18 }
}
