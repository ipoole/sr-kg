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
    dot: String.raw`digraph {
  "SR-1.3" [label="SR-1.3\nPrinciple of relativity"];
  "SR-1.2" [label="SR-1.2\nConstancy of the speed of light"];
  "SR-1.1" [label="SR-1.1\nInertial frames"];
  "SR-1.4" [label="SR-1.4\nSpacetime event"];
  "SR-1.5" [label="SR-1.5\nPrinciple of locality"];
  "SR-1.8" [label="SR-1.8\nLorentz transformations"];
  "SR-1.7" [label="SR-1.7\nSpacetime interval"];
  "SR-1.6" [label="SR-1.6\nMetric tensor"];
  "SR-1.11" [label="SR-1.11\nLight cone"];
  "SR-1.12" [label="SR-1.12\nMinkowski diagram"];
  "SR-1.9" [label="SR-1.9\nTime dilation"];
  "SR-1.10" [label="SR-1.10\nLength contraction"];
  "SR-2.1" [label="SR-2.1\nProper time"];
  "SR-2.2" [label="SR-2.2\nFour-vectors"];
  "SR-2.3" [label="SR-2.3\nPosition four-vector"];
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
  },
  // Domain snapshots with current display IDs and domain-local Foundations edges.
  {
    title: "SR-6.6 · Noether's theorem",
    anchor: "SR-6.6",
    dot: String.raw`digraph {
  "SR-1.3" [label="SR-1.3\nPrinciple of relativity"];
  "SR-1.2" [label="SR-1.2\nConstancy of the speed of light"];
  "SR-1.1" [label="SR-1.1\nInertial frames"];
  "SR-1.4" [label="SR-1.4\nSpacetime event"];
  "SR-4.8" [label="SR-4.8\nPrinciple of locality"];
  "SR-1.5" [label="SR-1.5\nLorentz transformations"];
  "SR-1.7" [label="SR-1.7\nSpacetime interval"];
  "SR-1.6" [label="SR-1.6\nMetric tensor"];
  "SR-3.1" [label="SR-3.1\nProper time"];
  "SR-3.2" [label="SR-3.2\nFour-vectors"];
  "SR-4.2" [label="SR-4.2\nAction principle"];
  "SR-4.1" [label="SR-4.1\nLagrangian"];
  "SR-4.3" [label="SR-4.3\nEuler–Lagrange equations"];
  "SR-6.6" [label="SR-6.6\nNoether's theorem"];
  "SR-4.6" [label="SR-4.6\nScalar field"];
  "SR-4.9" [label="SR-4.9\nField Lagrangian"];
  "SR-4.10" [label="SR-4.10\nField equations"];
  "SR-1.3" -> "SR-1.1";
  "SR-1.2" -> "SR-1.1";
  "SR-1.5" -> "SR-1.3";
  "SR-1.5" -> "SR-1.2";
  "SR-1.5" -> "SR-1.1";
  "SR-1.4" -> "SR-1.1";
  "SR-1.7" -> "SR-1.4";
  "SR-3.2" -> "SR-1.5";
  "SR-1.7" -> "SR-1.6";
  "SR-3.1" -> "SR-1.7";
  "SR-4.2" -> "SR-4.1";
  "SR-4.1" -> "SR-3.1";
  "SR-4.1" -> "SR-3.2";
  "SR-4.3" -> "SR-4.2";
  "SR-6.6" -> "SR-4.2";
  "SR-4.6" -> "SR-1.4";
  "SR-4.6" -> "SR-1.5";
  "SR-4.9" -> "SR-4.2";
  "SR-4.9" -> "SR-4.8";
  "SR-4.10" -> "SR-4.9";
  "SR-4.10" -> "SR-4.3";
  "SR-1.6" -> "SR-1.5";
  "SR-3.2" -> "SR-1.6";
  "SR-4.9" -> "SR-4.6";
  "SR-6.6" -> "SR-4.10";
}`,
    positions: {
      "SR-1.3": {x: 586, y: 3038},
      "SR-1.2": {x: 308, y: 3050},
      "SR-1.1": {x: 442, y: 3160},
      "SR-1.4": {x: 801, y: 3037},
      "SR-4.8": {x: 18, y: 1280},
      "SR-1.5": {x: 440, y: 2766},
      "SR-1.7": {x: 800, y: 2756},
      "SR-1.6": {x: 628, y: 2758},
      "SR-3.1": {x: 908, y: 1750},
      "SR-3.2": {x: 919, y: 1971},
      "SR-4.2": {x: -407, y: 1270},
      "SR-4.1": {x: -412, y: 1476},
      "SR-4.3": {x: -404, y: 1113},
      "SR-6.6": {x: 0, y: 0},
      "SR-4.6": {x: -176, y: 1460},
      "SR-4.9": {x: -29, y: 1115},
      "SR-4.10": {x: -201, y: 934}
    }
  },
  {
    title: "SR-6.12 · Radiation reaction",
    anchor: "SR-6.12",
    dot: String.raw`digraph {
  "SR-1.3" [label="SR-1.3\nPrinciple of relativity"];
  "SR-1.2" [label="SR-1.2\nConstancy of the speed of light"];
  "SR-1.1" [label="SR-1.1\nInertial frames"];
  "SR-1.4" [label="SR-1.4\nSpacetime event"];
  "SR-4.8" [label="SR-4.8\nPrinciple of locality"];
  "SR-1.5" [label="SR-1.5\nLorentz transformations"];
  "SR-1.7" [label="SR-1.7\nSpacetime interval"];
  "SR-1.6" [label="SR-1.6\nMetric tensor"];
  "SR-3.1" [label="SR-3.1\nProper time"];
  "SR-3.2" [label="SR-3.2\nFour-vectors"];
  "SR-3.3" [label="SR-3.3\nPosition four-vector"];
  "SR-3.4" [label="SR-3.4\nVelocity four-vector"];
  "SR-3.5" [label="SR-3.5\nMomentum four-vector"];
  "SR-4.2" [label="SR-4.2\nAction principle"];
  "SR-4.1" [label="SR-4.1\nLagrangian"];
  "SR-4.3" [label="SR-4.3\nEuler–Lagrange equations"];
  "SR-6.6" [label="SR-6.6\nNoether's theorem"];
  "SR-4.6" [label="SR-4.6\nScalar field"];
  "SR-4.7" [label="SR-4.7\nVector field"];
  "SR-4.9" [label="SR-4.9\nField Lagrangian"];
  "SR-4.10" [label="SR-4.10\nField equations"];
  "SR-5.1" [label="SR-5.1\nVector potential \(A_\mu\)"];
  "SR-5.2" [label="SR-5.2\nField tensor \(F_{\mu\nu}\)"];
  "SR-5.3" [label="SR-5.3\nElectric field"];
  "SR-5.4" [label="SR-5.4\nMagnetic field"];
  "SR-5.5" [label="SR-5.5\nElectromagnetic field"];
  "SR-5.7" [label="SR-5.7\nMaxwell's equations"];
  "SR-6.1" [label="SR-6.1\nGauge invariance"];
  "SR-5.6" [label="SR-5.6\nFour-current"];
  "SR-6.4" [label="SR-6.4\nMinimal coupling"];
  "SR-6.5" [label="SR-6.5\nLorentz force law"];
  "SR-6.7" [label="SR-6.7\nEnergy--momentum tensor"];
  "SR-5.9" [label="SR-5.9\nElectromagnetic waves"];
  "SR-5.8" [label="SR-5.8\nWave equation"];
  "SR-6.12" [label="SR-6.12\nRadiation reaction"];
  "SR-1.3" -> "SR-1.1";
  "SR-1.2" -> "SR-1.1";
  "SR-1.5" -> "SR-1.3";
  "SR-1.5" -> "SR-1.2";
  "SR-1.5" -> "SR-1.1";
  "SR-1.4" -> "SR-1.1";
  "SR-1.7" -> "SR-1.4";
  "SR-3.3" -> "SR-1.4";
  "SR-3.2" -> "SR-1.5";
  "SR-1.7" -> "SR-1.6";
  "SR-3.1" -> "SR-1.7";
  "SR-3.3" -> "SR-3.2";
  "SR-3.3" -> "SR-1.5";
  "SR-3.4" -> "SR-3.1";
  "SR-3.4" -> "SR-3.3";
  "SR-3.5" -> "SR-3.4";
  "SR-4.2" -> "SR-4.1";
  "SR-4.1" -> "SR-3.1";
  "SR-4.1" -> "SR-3.2";
  "SR-4.3" -> "SR-4.2";
  "SR-6.6" -> "SR-4.2";
  "SR-6.7" -> "SR-6.6";
  "SR-4.6" -> "SR-1.4";
  "SR-4.6" -> "SR-1.5";
  "SR-4.7" -> "SR-3.2";
  "SR-4.9" -> "SR-4.2";
  "SR-4.9" -> "SR-4.8";
  "SR-4.10" -> "SR-4.9";
  "SR-4.10" -> "SR-4.3";
  "SR-5.2" -> "SR-5.1";
  "SR-5.5" -> "SR-5.2";
  "SR-5.3" -> "SR-1.1";
  "SR-5.5" -> "SR-5.3";
  "SR-5.5" -> "SR-5.4";
  "SR-5.7" -> "SR-5.5";
  "SR-5.7" -> "SR-4.9";
  "SR-6.1" -> "SR-5.2";
  "SR-5.7" -> "SR-5.6";
  "SR-6.4" -> "SR-5.1";
  "SR-6.4" -> "SR-6.1";
  "SR-6.5" -> "SR-3.4";
  "SR-6.5" -> "SR-3.5";
  "SR-6.5" -> "SR-4.3";
  "SR-6.5" -> "SR-5.2";
  "SR-6.5" -> "SR-6.4";
  "SR-5.9" -> "SR-5.8";
  "SR-6.12" -> "SR-6.5";
  "SR-6.12" -> "SR-6.7";
  "SR-6.12" -> "SR-5.9";
  "SR-3.5" -> "SR-1.6";
  "SR-5.2" -> "SR-1.6";
  "SR-5.8" -> "SR-5.7";
  "SR-5.5" -> "SR-1.5";
  "SR-1.6" -> "SR-1.5";
  "SR-3.2" -> "SR-1.6";
  "SR-4.9" -> "SR-4.6";
  "SR-5.1" -> "SR-4.7";
  "SR-5.3" -> "SR-5.2";
  "SR-5.4" -> "SR-5.2";
  "SR-6.6" -> "SR-4.10";
  "SR-5.6" -> "SR-3.2";
  "SR-5.7" -> "SR-4.10";
  "SR-5.7" -> "SR-5.2";
}`,
    positions: {
      "SR-1.3": {x: 795, y: 3599},
      "SR-1.2": {x: 518, y: 3611},
      "SR-1.1": {x: 651, y: 3721},
      "SR-1.4": {x: 1011, y: 3598},
      "SR-4.8": {x: 228, y: 1841},
      "SR-1.5": {x: 650, y: 3327},
      "SR-1.7": {x: 1010, y: 3317},
      "SR-1.6": {x: 838, y: 3320},
      "SR-3.1": {x: 1118, y: 2311},
      "SR-3.2": {x: 1128, y: 2532},
      "SR-3.3": {x: 1285, y: 2448},
      "SR-3.4": {x: 1285, y: 2211},
      "SR-3.5": {x: 1118, y: 2021},
      "SR-4.2": {x: -197, y: 1831},
      "SR-4.1": {x: -202, y: 2037},
      "SR-4.3": {x: -194, y: 1674},
      "SR-6.6": {x: 210, y: 561},
      "SR-4.6": {x: 34, y: 2022},
      "SR-4.7": {x: 176, y: 2016},
      "SR-4.9": {x: 181, y: 1676},
      "SR-4.10": {x: 9, y: 1495},
      "SR-5.1": {x: 952, y: 1255},
      "SR-5.2": {x: 952, y: 1070},
      "SR-5.3": {x: 799, y: 903},
      "SR-5.4": {x: 1115, y: 883},
      "SR-5.5": {x: 952, y: 700},
      "SR-5.7": {x: 800, y: 521},
      "SR-6.1": {x: -108, y: 561},
      "SR-5.6": {x: 796, y: 742},
      "SR-6.4": {x: -3, y: 378},
      "SR-6.5": {x: -3, y: 188},
      "SR-6.7": {x: 211, y: 374},
      "SR-5.9": {x: 1132, y: 529},
      "SR-5.8": {x: 956, y: 525},
      "SR-6.12": {x: 0, y: 0}
    }
  },
  {
    title: "GR-5.6 · Einstein field equations",
    anchor: "GR-5.6",
    dot: String.raw`digraph {
  "GR-1.1" [label="GR-1.1\nEquivalence principle"];
  "GR-1.2" [label="GR-1.2\nLocal inertial frame"];
  "GR-1.6" [label="GR-1.6\nSpacetime metric"];
  "GR-1.7" [label="GR-1.7\nInverse metric"];
  "GR-1.8" [label="GR-1.8\nVolume element"];
  "GR-3.1" [label="GR-3.1\nConnection"];
  "GR-3.3" [label="GR-3.3\nCovariant derivative"];
  "GR-3.10" [label="GR-3.10\nFour-velocity in curved spacetime"];
  "GR-4.1" [label="GR-4.1\nRiemann curvature tensor"];
  "GR-4.2" [label="GR-4.2\nRicci tensor"];
  "GR-4.3" [label="GR-4.3\nRicci scalar"];
  "GR-4.4" [label="GR-4.4\nEinstein tensor"];
  "GR-5.1" [label="GR-5.1\nStress-energy tensor in GR"];
  "GR-5.2" [label="GR-5.2\nPerfect fluid"];
  "GR-5.4" [label="GR-5.4\nCovariant conservation"];
  "GR-5.6" [label="GR-5.6\nEinstein field equations"];
  "GR-4.7" [label="GR-4.7\nEinstein-Hilbert action"];
  "GR-1.2" -> "GR-1.1";
  "GR-1.6" -> "GR-1.2";
  "GR-1.7" -> "GR-1.6";
  "GR-1.8" -> "GR-1.6";
  "GR-3.3" -> "GR-3.1";
  "GR-4.1" -> "GR-3.1";
  "GR-4.1" -> "GR-3.3";
  "GR-4.2" -> "GR-4.1";
  "GR-4.3" -> "GR-4.2";
  "GR-4.3" -> "GR-1.7";
  "GR-4.4" -> "GR-4.2";
  "GR-4.4" -> "GR-4.3";
  "GR-4.4" -> "GR-1.6";
  "GR-5.2" -> "GR-3.10";
  "GR-5.4" -> "GR-5.1";
  "GR-5.4" -> "GR-3.3";
  "GR-5.6" -> "GR-4.4";
  "GR-5.6" -> "GR-5.1";
  "GR-5.6" -> "GR-5.4";
  "GR-5.6" -> "GR-4.7";
  "GR-4.7" -> "GR-4.3";
  "GR-4.7" -> "GR-1.8";
  "GR-5.2" -> "GR-5.1";
  "GR-5.4" -> "GR-5.2";
}`,
    positions: {
      "GR-1.1": {x: -1670, y: 2444},
      "GR-1.2": {x: -1573, y: 2298},
      "GR-1.6": {x: -1444, y: 1832},
      "GR-1.7": {x: -1275, y: 2224},
      "GR-1.8": {x: -1437, y: 2021},
      "GR-3.1": {x: -99, y: 1694},
      "GR-3.3": {x: 58, y: 1550},
      "GR-3.10": {x: 189, y: 1510},
      "GR-4.1": {x: -1708, y: 1121},
      "GR-4.2": {x: -1848, y: 911},
      "GR-4.3": {x: -1725, y: 724},
      "GR-4.4": {x: -1806, y: 529},
      "GR-5.1": {x: 5, y: 567},
      "GR-5.2": {x: -133, y: 424},
      "GR-5.4": {x: -189, y: 185},
      "GR-5.6": {x: 0, y: 0},
      "GR-4.7": {x: -1631, y: 529}
    }
  },
  {
    title: "GR-7.7 · Perihelion precession",
    anchor: "GR-7.7",
    dot: String.raw`digraph {
  "GR-1.1" [label="GR-1.1\nEquivalence principle"];
  "GR-1.2" [label="GR-1.2\nLocal inertial frame"];
  "GR-1.6" [label="GR-1.6\nSpacetime metric"];
  "GR-1.7" [label="GR-1.7\nInverse metric"];
  "GR-1.8" [label="GR-1.8\nVolume element"];
  "GR-2.1" [label="GR-2.1\nLine element"];
  "GR-2.2" [label="GR-2.2\nProper time in curved spacetime"];
  "GR-3.1" [label="GR-3.1\nConnection"];
  "GR-3.5" [label="GR-3.5\nChristoffel symbols"];
  "GR-3.3" [label="GR-3.3\nCovariant derivative"];
  "GR-3.4" [label="GR-3.4\nMetric compatibility"];
  "GR-3.2" [label="GR-3.2\nTorsion-free connection"];
  "GR-3.9" [label="GR-3.9\nGeodesic action"];
  "GR-3.10" [label="GR-3.10\nFour-velocity in curved spacetime"];
  "GR-4.1" [label="GR-4.1\nRiemann curvature tensor"];
  "GR-4.2" [label="GR-4.2\nRicci tensor"];
  "GR-4.3" [label="GR-4.3\nRicci scalar"];
  "GR-4.4" [label="GR-4.4\nEinstein tensor"];
  "GR-5.1" [label="GR-5.1\nStress-energy tensor in GR"];
  "GR-5.2" [label="GR-5.2\nPerfect fluid"];
  "GR-5.4" [label="GR-5.4\nCovariant conservation"];
  "GR-5.6" [label="GR-5.6\nEinstein field equations"];
  "GR-4.7" [label="GR-4.7\nEinstein-Hilbert action"];
  "GR-5.10" [label="GR-5.10\nVacuum field equations"];
  "GR-7.7" [label="GR-7.7\nPerihelion precession"];
  "GR-7.1" [label="GR-7.1\nSchwarzschild metric"];
  "GR-7.6" [label="GR-7.6\nEffective potential for orbits"];
  "GR-1.2" -> "GR-1.1";
  "GR-1.6" -> "GR-1.2";
  "GR-1.7" -> "GR-1.6";
  "GR-1.8" -> "GR-1.6";
  "GR-2.1" -> "GR-1.6";
  "GR-2.2" -> "GR-2.1";
  "GR-3.5" -> "GR-3.1";
  "GR-3.5" -> "GR-1.6";
  "GR-3.5" -> "GR-3.4";
  "GR-3.5" -> "GR-3.2";
  "GR-3.3" -> "GR-3.1";
  "GR-3.4" -> "GR-3.3";
  "GR-3.4" -> "GR-1.6";
  "GR-3.2" -> "GR-3.1";
  "GR-3.9" -> "GR-2.2";
  "GR-3.9" -> "GR-3.5";
  "GR-4.1" -> "GR-3.1";
  "GR-4.1" -> "GR-3.3";
  "GR-4.2" -> "GR-4.1";
  "GR-4.3" -> "GR-4.2";
  "GR-4.3" -> "GR-1.7";
  "GR-4.4" -> "GR-4.2";
  "GR-4.4" -> "GR-4.3";
  "GR-4.4" -> "GR-1.6";
  "GR-5.2" -> "GR-3.10";
  "GR-5.4" -> "GR-5.1";
  "GR-5.4" -> "GR-3.3";
  "GR-5.6" -> "GR-4.4";
  "GR-5.6" -> "GR-5.1";
  "GR-5.6" -> "GR-5.4";
  "GR-5.6" -> "GR-4.7";
  "GR-4.7" -> "GR-4.3";
  "GR-4.7" -> "GR-1.8";
  "GR-5.10" -> "GR-5.6";
  "GR-7.7" -> "GR-7.6";
  "GR-7.1" -> "GR-5.10";
  "GR-7.6" -> "GR-7.1";
  "GR-7.6" -> "GR-3.9";
  "GR-5.2" -> "GR-5.1";
  "GR-5.4" -> "GR-5.2";
}`,
    positions: {
      "GR-1.1": {x: -322, y: 3326},
      "GR-1.2": {x: -225, y: 3181},
      "GR-1.6": {x: -96, y: 2714},
      "GR-1.7": {x: 74, y: 3106},
      "GR-1.8": {x: -89, y: 2903},
      "GR-2.1": {x: 545, y: 3001},
      "GR-2.2": {x: 454, y: 2696},
      "GR-3.1": {x: 1249, y: 2576},
      "GR-3.5": {x: 1087, y: 2346},
      "GR-3.3": {x: 1406, y: 2432},
      "GR-3.4": {x: 1262, y: 2386},
      "GR-3.2": {x: 1084, y: 2528},
      "GR-3.9": {x: 1086, y: 2065},
      "GR-3.10": {x: 1537, y: 2392},
      "GR-4.1": {x: -360, y: 2003},
      "GR-4.2": {x: -500, y: 1794},
      "GR-4.3": {x: -377, y: 1607},
      "GR-4.4": {x: -458, y: 1411},
      "GR-5.1": {x: 1353, y: 1450},
      "GR-5.2": {x: 1216, y: 1307},
      "GR-5.4": {x: 1159, y: 1068},
      "GR-5.6": {x: 1348, y: 882},
      "GR-4.7": {x: -283, y: 1411},
      "GR-5.10": {x: 1521, y: 881},
      "GR-7.7": {x: 0, y: 0},
      "GR-7.1": {x: -304, y: 399},
      "GR-7.6": {x: -1, y: 183}
    }
  }
];

if (typeof module !== "undefined") module.exports = layoutExamples;
