// Spot presets. Every number here is editable in the admin page.
//
//  facing   compass direction the beach looks out to sea (used for onshore/offshore wind)
//  window   swell exposure by direction: [[degrees the swell comes FROM, 0..1 factor], ...]
//  gain     overall size calibration for the spot (1 = neutral). Nudge this if the frame
//           reads consistently bigger/smaller than what you see in the water.
//  tideBest preferred tide band in feet above MLLW
//  tideStation  NOAA CO-OPS station id for tide predictions
//  buoy     NOAA NDBC buoy id for the "live buoy" readout

const SOUTH_BAY_WINDOW = [[160, 0.15], [180, 0.35], [200, 0.6], [220, 0.7], [245, 0.85], [265, 1], [285, 1], [295, 0.8], [305, 0.5], [315, 0.25]];

export const SPOT_PRESETS = [
  {
    id: 'el-porto',
    name: 'EL PORTO',
    lat: 33.9013,
    lon: -118.4229,
    facing: 252,
    gain: 1.1,
    tideBest: [1, 4.5],
    window: SOUTH_BAY_WINDOW,
    tideStation: '9410840',
    buoy: '46221',
  },
  {
    id: 'manhattan-pier',
    name: 'MANHATTAN BCH',
    lat: 33.884,
    lon: -118.4135,
    facing: 250,
    gain: 1.0,
    tideBest: [1, 4.5],
    window: SOUTH_BAY_WINDOW,
    tideStation: '9410840',
    buoy: '46221',
  },
  {
    id: 'rat-beach',
    name: 'RAT BEACH',
    lat: 33.804,
    lon: -118.3945,
    facing: 265,
    gain: 0.85,
    tideBest: [0.5, 4],
    window: [[195, 0.1], [215, 0.25], [235, 0.5], [255, 0.8], [270, 1], [290, 1], [300, 0.75], [310, 0.45], [320, 0.2]],
    tideStation: '9410840',
    buoy: '46221',
  },
  {
    id: 'seal-beach-jetty',
    name: 'SEAL BCH JETTY',
    lat: 33.741,
    lon: -118.115,
    facing: 205,
    gain: 0.85,
    tideBest: [1, 4.5],
    window: [[150, 0.5], [165, 0.85], [180, 1], [195, 1], [210, 0.8], [225, 0.6], [245, 0.45], [265, 0.35], [285, 0.2], [300, 0.1]],
    tideStation: '9410660',
    buoy: '46222',
  },
  {
    id: 'hermosa-pier',
    name: 'HERMOSA PIER',
    lat: 33.8617,
    lon: -118.4052,
    facing: 245,
    gain: 0.9,
    tideBest: [1, 4.5],
    window: SOUTH_BAY_WINDOW,
    tideStation: '9410840',
    buoy: '46221',
  },
  {
    id: 'venice-breakwater',
    name: 'VENICE BRKWTR',
    lat: 33.985,
    lon: -118.475,
    facing: 235,
    gain: 0.85,
    tideBest: [1, 4.5],
    window: SOUTH_BAY_WINDOW,
    tideStation: '9410840',
    buoy: '46221',
  },
  {
    id: 'malibu-first-point',
    name: 'MALIBU 1ST PT',
    lat: 34.035,
    lon: -118.679,
    facing: 180,
    gain: 0.9,
    tideBest: [0.5, 3.5],
    window: [[150, 0.6], [170, 1], [190, 1], [205, 0.9], [220, 0.7], [240, 0.45], [260, 0.25], [280, 0.1]],
    tideStation: '9410840',
    buoy: '46221',
  },
  {
    id: 'huntington-pier',
    name: 'HUNTINGTON PIER',
    lat: 33.6553,
    lon: -118.004,
    facing: 215,
    gain: 1.0,
    tideBest: [1, 4.5],
    window: [[150, 0.6], [170, 0.9], [185, 1], [200, 1], [215, 0.85], [240, 0.7], [260, 0.65], [280, 0.5], [295, 0.3]],
    tideStation: '9410660',
    buoy: '46253',
  },
  {
    id: 'lower-trestles',
    name: 'LOWER TRESTLES',
    lat: 33.382,
    lon: -117.589,
    facing: 225,
    gain: 1.05,
    tideBest: [0.5, 4],
    window: [[150, 0.5], [170, 0.9], [185, 1], [205, 1], [220, 0.9], [240, 0.6], [265, 0.4], [285, 0.3], [300, 0.15]],
    tideStation: '9410230',
    buoy: '46277',
  },
];

export const DEFAULT_SPOT_IDS = ['el-porto', 'manhattan-pier', 'rat-beach', 'seal-beach-jetty'];
