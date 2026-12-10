const layoutExamples = [
  {title: "Branching example", dot: `digraph {
  A -> B -> D;
  A -> C -> D;
  B -> E;
  C -> F;
  E -> F;
}`},
  {
    title: "PhysicsKG · Special relativity",
    anchor: "SR-1.9",
    dot: `digraph {
  "SR-1.3" [label="SR-1.3 Principle of relativity"];
  "SR-1.2" [label="SR-1.2 Constancy of the speed of light"];
  "SR-1.1" [label="SR-1.1 Inertial frames"];
  "SR-1.4" [label="SR-1.4 Spacetime event"];
  "SR-1.5" [label="SR-1.5 Principle of locality"];
  "SR-1.8" [label="SR-1.8 Lorentz transformations"];
  "SR-1.7" [label="SR-1.7 Spacetime interval"];
  "SR-1.6" [label="SR-1.6 Metric tensor"];
  "SR-1.11" [label="SR-1.11 Light cone"];
  "SR-1.12" [label="SR-1.12 Minkowski diagram"];
  "SR-1.9" [label="SR-1.9 Time dilation"];
  "SR-1.10" [label="SR-1.10 Length contraction"];
  "SR-2.1" [label="SR-2.1 Proper time"];
  "SR-2.2" [label="SR-2.2 Four-vectors"];
  "SR-2.3" [label="SR-2.3 Position four-vector"];
  "SR-1.3" -> "SR-1.1";
  "SR-1.2" -> "SR-1.1";
  "SR-1.8" -> "SR-1.3";
  "SR-1.8" -> "SR-1.2";
  "SR-1.8" -> "SR-1.1";
  "SR-1.4" -> "SR-1.1";
  "SR-1.5" -> "SR-1.4";
  "SR-1.5" -> "SR-1.2";
  "SR-1.7" -> "SR-1.4";
  "SR-2.3" -> "SR-1.4";
  "SR-2.2" -> "SR-1.8";
  "SR-1.7" -> "SR-1.6";
  "SR-1.11" -> "SR-1.7";
  "SR-1.12" -> "SR-1.4";
  "SR-2.1" -> "SR-1.7";
  "SR-1.9" -> "SR-1.8";
  "SR-1.10" -> "SR-1.8";
  "SR-2.3" -> "SR-2.2";
  "SR-2.3" -> "SR-1.8";
  "SR-1.12" -> "SR-1.8";
  "SR-1.6" -> "SR-1.8";
  "SR-1.9" -> "SR-1.7";
  "SR-2.2" -> "SR-1.6";
}`,
    positions: {
      "SR-1.3": {x: 310, y: 447},
      "SR-1.2": {x: 149, y: 447},
      "SR-1.1": {x: 230, y: 585},
      "SR-1.4": {x: -106, y: 428},
      "SR-1.5": {x: 78, y: 175},
      "SR-1.8": {x: 246, y: 172},
      "SR-1.7": {x: 329, y: 285},
      "SR-1.6": {x: 391, y: 585},
      "SR-1.11": {x: 442, y: 146},
      "SR-1.12": {x: 33, y: 321},
      "SR-1.9": {x: 0, y: 0},
      "SR-1.10": {x: 430, y: -1},
      "SR-2.1": {x: 526, y: -528},
      "SR-2.2": {x: 494, y: -355},
      "SR-2.3": {x: 630, y: -402}
    }
  }
];
