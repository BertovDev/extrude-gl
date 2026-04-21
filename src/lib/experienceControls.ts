export type ExperienceControls = {
  activationSmoothing: number;
  blurMix: number;
  blurPx: number;
  contrastFloor: number;
  contrastRange: number;
  coverageFloor: number;
  coverageRange: number;
  depthCeil: number;
  depthFloor: number;
  extrudeStrength: number;
  foregroundBias: number;
  idleAmplitude: number;
  idleFrequencyX: number;
  idleFrequencyY: number;
  idleSpeed: number;
  inferenceIntervalMs: number;
  intensityFloor: number;
  intensityRange: number;
  nearIsBright: boolean;
  particleBrightness: number;
  particleColor: string;
  particleOpacity: number;
  particleScale: number;
};

export const DEFAULT_EXPERIENCE_CONTROLS: ExperienceControls = {
  activationSmoothing: 0.18,
  blurMix: 0.78,
  blurPx: 12,
  contrastFloor: 0.08,
  contrastRange: 0.22,
  coverageFloor: 0.012,
  coverageRange: 0.13,
  depthCeil: 0.88,
  depthFloor: 0.1,
  extrudeStrength: 0.36,
  foregroundBias: 0.95,
  idleAmplitude: 0.018,
  idleFrequencyX: 8,
  idleFrequencyY: 6,
  idleSpeed: 0.75,
  inferenceIntervalMs: 140,
  intensityFloor: 0.01,
  intensityRange: 0.18,
  nearIsBright: true,
  particleBrightness: 0.92,
  particleColor: "#27f0bd",
  particleOpacity: 0.92,
  particleScale: 0.28,
};
