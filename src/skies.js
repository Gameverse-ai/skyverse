// Sky presets in linear HDR: sun height, sky colours, clouds, haze, city lights and film grade.
// The sun's compass direction is chosen per course so the race opens into the light.
export const SKIES = {
  SUNSET: {
    sunEl: 0.2, // about 11.5 degrees: rim light and long shadows
    sunCol: [4.3, 2.05, 0.86],
    ambient: [0.32, 0.33, 0.60],
    hazeAway: [0.175, 0.15, 0.33],
    hazeSun: [0.74, 0.30, 0.20],
    haze: 0.00052,
    wet: 0.55,
    dust: 0.8,
    lit: 0.24,
    lamps: 0.75,
    night: 0,
    exposure: 1.0,
    warm: [1.05, 1.0, 0.92],
    cool: [0.90, 0.97, 1.12],
    sky: {
      top: [0.07, 0.13, 0.33], mid: [0.22, 0.245, 0.42], horizon: [0.50, 0.31, 0.28], glow: [1.45, 0.62, 0.22],
      cloudSun: [2.9, 1.35, 0.62], cloudAmb: [0.20, 0.20, 0.33], cloudBase: [0.14, 0.12, 0.20], cover: -0.045, cirrus: 0.85,
    },
  },
  NIGHT: {
    sunEl: 0.5,
    sunCol: [0.17, 0.23, 0.38],
    ambient: [0.040, 0.050, 0.092],
    hazeAway: [0.040, 0.046, 0.085],
    hazeSun: [0.075, 0.080, 0.125],
    haze: 0.0010,
    wet: 0.85,
    dust: 0.8,
    lit: 0.46,
    lamps: 1,
    night: 1,
    exposure: 1.5,
    warm: [1.03, 1.0, 0.95],
    cool: [0.84, 1.02, 1.08],
    sky: {
      top: [0.008, 0.014, 0.040], mid: [0.018, 0.026, 0.062], horizon: [0.075, 0.068, 0.098], glow: [0.09, 0.11, 0.17],
      cloudSun: [0.20, 0.25, 0.36], cloudAmb: [0.018, 0.024, 0.046], cloudBase: [0.062, 0.046, 0.050], cover: -0.065, cirrus: 0.4,
    },
  },
  DAY: {
    sunEl: 0.62,
    sunCol: [2.7, 2.45, 2.05],
    ambient: [0.40, 0.50, 0.68],
    hazeAway: [0.50, 0.62, 0.78],
    hazeSun: [0.80, 0.82, 0.82],
    haze: 0.0005,
    wet: 0.12,
    dust: 0.45,
    lit: 0.05,
    lamps: 0,
    night: 0,
    exposure: 0.82,
    warm: [1.03, 1.0, 0.95],
    cool: [0.92, 0.985, 1.08],
    sky: {
      top: [0.09, 0.24, 0.62], mid: [0.28, 0.50, 0.86], horizon: [0.72, 0.82, 0.92], glow: [0.8, 0.72, 0.58],
      cloudSun: [2.5, 2.35, 2.1], cloudAmb: [0.55, 0.64, 0.80], cloudBase: [0.36, 0.42, 0.52], cover: -0.04, cirrus: 0.45,
    },
  },
};

export const SKY_ORDER = ['SUNSET', 'NIGHT', 'DAY'];
