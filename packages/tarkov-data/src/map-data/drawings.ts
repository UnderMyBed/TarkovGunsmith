/** Two corners, each `[x, z]` in metres of the game. */
export type Area = readonly [readonly [number, number], readonly [number, number]];

export interface DrawingFloor {
  readonly name: string;
  /** The file's name in `apps/web/public/maps/`, or `null` when the floor has no drawing. */
  readonly image: string | null;
  readonly underground?: true;
  /** What is on this floor: from the first height up to the second, in any of the areas. */
  readonly extents: readonly {
    readonly height: readonly [number, number];
    /** Everywhere, when left out. */
    readonly within?: readonly Area[];
  }[];
}

export interface Alignment {
  /** Degrees the drawing is turned from the game's axes. */
  readonly rotation: number;
  /** What the drawing covers. */
  readonly bounds: Area;
  /** Width and height of the drawing in its own units. */
  readonly viewBox: readonly [number, number];
  /** Width and height of its images in pixels. */
  readonly width: number;
  readonly height: number;
  /** The image of the ground. */
  readonly ground: string;
  /** Every other floor. A spot in more than one is on the last. */
  readonly floors: readonly DrawingFloor[];
}

/** Shoreline's upper floors are the resort's. tarkov.dev gives them no area, so a hill would count. */
const RESORT: Area = [
  [-380, -190],
  [-120, -40],
];

/**
 * How each drawing lies over the game's coordinates, by map slug. Kept by hand from tarkov.dev's
 * `src/data/maps.json` (MIT, https://github.com/the-hideout/tarkov-dev): only what is used here.
 * The images are made by `apps/web/scripts/map-drawings.ts`.
 */
export const DRAWINGS: Readonly<Record<string, Alignment>> = {
  customs: {
    rotation: 180,
    bounds: [
      [698, -307],
      [-372, 237],
    ],
    viewBox: [1062.4827, 535.17401],
    width: 2200,
    height: 1108,
    ground: "customs-0.webp",
    floors: [
      {
        name: "2nd Floor",
        image: "customs-1.webp",
        extents: [
          {
            height: [2.7, 6.5],
            within: [
              [
                [243, 190],
                [165, 125],
              ],
              [
                [116, -83],
                [72, -170],
              ],
              [
                [356, -30],
                [341, -84],
              ],
              [
                [334, -52],
                [321, -59],
              ],
              [
                [589, 10],
                [577, -1],
              ],
              [
                [580, -104],
                [532, -134],
              ],
              [
                [625, -120],
                [599, -139],
              ],
            ],
          },
          {
            height: [5.7, 1000],
            within: [
              [
                [580, -104],
                [532, -134],
              ],
              [
                [-199, -90],
                [-223, -131],
              ],
              [
                [239, 3],
                [169, -160],
              ],
              [
                [336, -56],
                [316, -95],
              ],
              [
                [584, -46],
                [556, -92],
              ],
              [
                [93, 0],
                [65, -22],
              ],
            ],
          },
          {
            height: [14, 15],
            within: [
              [
                [497, -44],
                [450, -90],
              ],
            ],
          },
          {
            height: [3.9, 7.6],
            within: [
              [
                [73, 57],
                [22, -38],
              ],
            ],
          },
          {
            height: [4.4, 6.5],
            within: [
              [
                [119, -57],
                [100, -42],
              ],
            ],
          },
          {
            height: [4.6, 7.9],
            within: [
              [
                [279, -79],
                [246, -1.4],
              ],
            ],
          },
        ],
      },
      {
        name: "3rd Floor",
        image: "customs-2.webp",
        extents: [
          {
            height: [5.7, 1000],
            within: [
              [
                [243, 190],
                [165, 125],
              ],
            ],
          },
          {
            height: [7.7, 11.3],
            within: [
              [
                [73, -73],
                [22, -38],
              ],
            ],
          },
          {
            height: [6.7, 11.6],
            within: [
              [
                [126, -64],
                [88, -35],
              ],
            ],
          },
          {
            height: [8.0, 11.1],
            within: [
              [
                [279, -79],
                [246, -1.4],
              ],
            ],
          },
        ],
      },
      {
        name: "4th Floor",
        image: null,
        extents: [
          {
            height: [11.2, 54.7],
            within: [
              [
                [279, -79],
                [246, -1.4],
              ],
            ],
          },
        ],
      },
      {
        name: "Underground",
        image: "customs-4.webp",
        underground: true,
        extents: [
          {
            height: [-1000, 0.5],
            within: [
              [
                [635, -137],
                [620, -125],
              ],
              [
                [473, -122],
                [458, -110],
              ],
              [
                [314, -173],
                [308, -184],
              ],
              [
                [349, -88],
                [323, -32],
              ],
              [
                [219, -158],
                [193, -137],
              ],
              [
                [122, -61],
                [88, -40],
              ],
            ],
          },
        ],
      },
    ],
  },
  factory: {
    rotation: 90,
    bounds: [
      [77, -64.5],
      [-65.5, 67.4],
    ],
    viewBox: [130.81831, 141.23242],
    width: 2038,
    height: 2200,
    ground: "factory-0.webp",
    floors: [
      { name: "2nd Floor", image: "factory-1.webp", extents: [{ height: [3, 6] }] },
      { name: "3rd Floor", image: "factory-2.webp", extents: [{ height: [6, 10000] }] },
      {
        name: "Tunnels",
        image: "factory-3.webp",
        underground: true,
        extents: [{ height: [-10000, -1] }],
      },
    ],
  },
  "ground-zero": {
    rotation: 180,
    bounds: [
      [249, -124],
      [-99, 364],
    ],
    viewBox: [348.92543, 488.44792],
    width: 1572,
    height: 2200,
    ground: "ground-zero-0.webp",
    floors: [
      {
        name: "2nd Floor",
        image: "ground-zero-1.webp",
        extents: [
          { height: [28, 32.3] },
          {
            height: [26, 31],
            within: [
              [
                [98, 216],
                [91, 228],
              ],
            ],
          },
        ],
      },
      { name: "3rd Floor", image: "ground-zero-2.webp", extents: [{ height: [32.3, 1000] }] },
      {
        name: "Garage",
        image: "ground-zero-3.webp",
        underground: true,
        extents: [
          {
            height: [-1000, 21],
            within: [
              [
                [117, -100],
                [43, 190],
              ],
              [
                [143, 49],
                [117, 80],
              ],
            ],
          },
        ],
      },
    ],
  },
  interchange: {
    rotation: 180,
    bounds: [
      [598, -442],
      [-433, 426],
    ],
    viewBox: [1127.6852, 947.02582],
    width: 2200,
    height: 1848,
    ground: "interchange-0.webp",
    floors: [
      {
        name: "2nd Floor",
        image: "interchange-1.webp",
        extents: [
          {
            height: [25, 34],
            within: [
              [
                [120, 218],
                [-222, -327],
              ],
            ],
          },
        ],
      },
      {
        name: "3rd Floor",
        image: "interchange-2.webp",
        extents: [
          {
            height: [34, 1000],
            within: [
              [
                [120, 218],
                [-222, -327],
              ],
            ],
          },
        ],
      },
    ],
  },
  lighthouse: {
    rotation: 180,
    bounds: [
      [515, -998],
      [-545, 725],
    ],
    viewBox: [1059.3752, 1722.9499],
    width: 1353,
    height: 2200,
    ground: "lighthouse-0.webp",
    floors: [],
  },
  reserve: {
    rotation: 180,
    bounds: [
      [289, -274],
      [-303, 272],
    ],
    viewBox: [827.28742, 761.16437],
    width: 2200,
    height: 2024,
    ground: "reserve-0.webp",
    floors: [
      {
        name: "2nd Floor",
        image: null,
        extents: [
          {
            height: [22.1, 25.7],
            within: [
              [
                [1, 164],
                [-17, 199],
              ],
            ],
          },
          {
            height: [-3.5, -0.64],
            within: [
              [
                [-77, 26],
                [-177, 106],
              ],
              [
                [62, 59],
                [51, 108],
              ],
            ],
          },
          {
            height: [-3.5, -0.64],
            within: [
              [
                [-104, -37],
                [-177, 5],
              ],
            ],
          },
          {
            height: [-3.9, -0.6],
            within: [
              [
                [-47, -47],
                [-85, -18],
              ],
            ],
          },
          {
            height: [-4.3, -2.2],
            within: [
              [
                [-19.91, -13],
                [-78, 39],
              ],
            ],
          },
          {
            height: [-3.8, -1.1],
            within: [
              [
                [99, -50],
                [-2, 7],
              ],
            ],
          },
          {
            height: [-1.9, 11.3],
            within: [
              [
                [191, -175],
                [137, -120],
              ],
            ],
          },
          {
            height: [1, 8],
            within: [
              [
                [-109, -156],
                [-119, -147],
              ],
              [
                [289, -92],
                [299, -82],
              ],
              [
                [3, -210],
                [-7, -200],
              ],
              [
                [195, -260],
                [185, -250],
              ],
              [
                [276, 17],
                [266, 27],
              ],
            ],
          },
          {
            height: [-4.1, -1.2],
            within: [
              [
                [-128, -139],
                [-146, -120],
              ],
            ],
          },
        ],
      },
      {
        name: "3rd Floor",
        image: null,
        extents: [
          {
            height: [25.7, 29.3],
            within: [
              [
                [1, 164],
                [-17, 199],
              ],
            ],
          },
          {
            height: [-0.64, 2.23],
            within: [
              [
                [-77, 26],
                [-177, 106],
              ],
            ],
          },
          {
            height: [-0.64, 2.23],
            within: [
              [
                [-104, -37],
                [-177, 5],
              ],
            ],
          },
          {
            height: [-0.6, 10],
            within: [
              [
                [-47, -47],
                [-85, -18],
              ],
            ],
          },
          {
            height: [-2.2, 2.14],
            within: [
              [
                [-19.91, -13],
                [-78, 39],
              ],
            ],
          },
          {
            height: [-1.1, 1.6],
            within: [
              [
                [99, -50],
                [-2, 7],
              ],
            ],
          },
        ],
      },
      {
        name: "4th Floor",
        image: null,
        extents: [
          {
            height: [29.3, 36],
            within: [
              [
                [1, 164],
                [-17, 199],
              ],
            ],
          },
          {
            height: [2.23, 5],
            within: [
              [
                [-77, 26],
                [-177, 106],
              ],
            ],
          },
          {
            height: [2.15, 6.6],
            within: [
              [
                [-19.91, -13],
                [-78, 39],
              ],
            ],
          },
          {
            height: [1.6, 4.7],
            within: [
              [
                [99, -50],
                [-2, 7],
              ],
            ],
          },
        ],
      },
      {
        name: "5th Floor",
        image: null,
        extents: [
          {
            height: [5, 9.5],
            within: [
              [
                [-77, 26],
                [-177, 106],
              ],
            ],
          },
        ],
      },
      {
        name: "Bunkers",
        image: "reserve-5.webp",
        underground: true,
        extents: [
          {
            height: [-10000, -7.27],
            within: [
              [
                [128, -208],
                [18, -33],
              ],
              [
                [-46, -42],
                [-176, 127],
              ],
            ],
          },
          {
            height: [-10000, -12],
            within: [
              [
                [-40, 124],
                [-124, 189],
              ],
            ],
          },
          {
            height: [-10000, 18],
            within: [
              [
                [23, 173],
                [-65, 189],
              ],
            ],
          },
          {
            height: [-7.27, -3.2],
            within: [
              [
                [74, -196],
                [19, -149],
              ],
            ],
          },
          {
            height: [-11, -4.6],
            within: [
              [
                [-246, -79],
                [-274, -53],
              ],
              [
                [238, -26],
                [126, 45],
              ],
            ],
          },
        ],
      },
    ],
  },
  shoreline: {
    rotation: 180,
    bounds: [
      [504, -415],
      [-1056, 618],
    ],
    viewBox: [1559.5717, 1032.4935],
    width: 2200,
    height: 1456,
    ground: "shoreline-0.webp",
    floors: [
      {
        name: "2nd Floor",
        image: "shoreline-1.webp",
        extents: [{ height: [-1, 2], within: [RESORT] }],
      },
      {
        name: "3rd Floor",
        image: "shoreline-2.webp",
        extents: [{ height: [2, 1000], within: [RESORT] }],
      },
      {
        name: "Underground",
        image: "shoreline-3.webp",
        underground: true,
        extents: [
          {
            height: [-1000, -5],
            within: [
              [
                [-137, -68],
                [-237, -104],
              ],
              [
                [-234, -134],
                [-268, -163],
              ],
            ],
          },
        ],
      },
    ],
  },
  "streets-of-tarkov": {
    rotation: 180,
    bounds: [
      [323, -295],
      [-280, 532],
    ],
    viewBox: [605.32395, 831.57753],
    width: 1601,
    height: 2200,
    ground: "streets-of-tarkov-0.webp",
    floors: [
      {
        name: "2nd Floor",
        image: "streets-of-tarkov-1.webp",
        extents: [
          { height: [10, 15] },
          {
            height: [5, 10],
            within: [
              [
                [-190, 222],
                [-162, 237.5],
              ],
            ],
          },
        ],
      },
      { name: "3rd Floor", image: "streets-of-tarkov-2.webp", extents: [{ height: [15, 20] }] },
      { name: "4th Floor", image: "streets-of-tarkov-3.webp", extents: [{ height: [20, 25] }] },
      { name: "5th Floor", image: "streets-of-tarkov-4.webp", extents: [{ height: [25, 10000] }] },
      {
        name: "Underground",
        image: "streets-of-tarkov-5.webp",
        underground: true,
        extents: [
          { height: [-10000, -6] },
          {
            height: [-10000, 0],
            within: [
              [
                [-13, -16],
                [28, 33],
              ],
            ],
          },
          {
            height: [-10000, 2],
            within: [
              [
                [151, 344],
                [275, 418],
              ],
            ],
          },
        ],
      },
    ],
  },
  terminal: {
    rotation: 180,
    bounds: [
      [463, -580],
      [-433, 475],
    ],
    viewBox: [887.70096, 1043.9554],
    width: 1871,
    height: 2200,
    ground: "terminal-0.webp",
    floors: [],
  },
  woods: {
    rotation: 180,
    bounds: [
      [646, -914],
      [-761, 442],
    ],
    viewBox: [1472.7926, 1420.5995],
    width: 2200,
    height: 2122,
    ground: "woods-0.webp",
    floors: [],
  },
};
