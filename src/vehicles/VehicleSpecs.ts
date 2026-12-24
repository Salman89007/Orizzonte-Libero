import { VehicleId } from '../core/EventBus';

export interface PaintSwatch {
  name: string;
  hex: number;
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
}

export interface WheelMountSpec {
  name: 'FL' | 'FR' | 'RL' | 'RR';
  isFront: boolean;
  isLeft: boolean;
  /** Suspension hardpoint relative to chassis origin (x: right+, y: up+, z: forward-) */
  anchor: [number, number, number];
}

export interface VehicleSpec {
  id: VehicleId;
  displayName: string;
  brand: string;
  subtitle: string;
  year: number;
  engineLabel: string;
  drivetrainLabel: string;
  powerHp: number;
  torqueNm: number;
  massKg: number;
  dimensions: {
    length: number;
    width: number;
    height: number;
    wheelbase: number;
    trackFront: number;
    trackRear: number;
  };
  /** Physics collider half-extents & CoM height offset */
  chassisHalfExtents: [number, number, number];
  chassisColliderOffsetY: number;
  centerOfMassOffsetY: number;

  wheelRadius: number;
  wheelWidth: number;
  wheels: WheelMountSpec[];

  suspension: {
    restLength: number;
    maxTravel: number;
    stiffnessFront: number;
    stiffnessRear: number;
    dampingCompression: number;
    dampingRebound: number;
    antiRollFront: number;
    antiRollRear: number;
  };

  tires: {
    peakGripLongitudinal: number;
    peakGripLateral: number;
    corneringStiffness: number;
    rollingResistance: number;
  };

  powertrain: {
    maxEngineForce: number;
    maxBrakeForce: number;
    handbrakeForce: number;
    frontTorqueSplit: number; // 0..1
    idleRpm: number;
    redlineRpm: number;
    shiftUpRpm: number;
    shiftDownRpm: number;
    gearRatios: number[]; // gears 1..N
    reverseRatio: number;
    finalDrive: number;
    topSpeedKmh: number;
    dragCoefficient: number;
    frontalArea: number;
    fuelCapacityL: number;
    fuelConsumptionRate: number; // L per 100km baseline
  };

  steering: {
    maxSteerAngleRad: number;
    highSpeedSteerFactor: number; // fraction of max angle at high speed
    steerSpeed: number;
    returnSpeed: number;
  };

  cameras: {
    cockpitEye: [number, number, number];
    hoodEye: [number, number, number];
    chaseLookOffset: [number, number, number];
    defaultChaseDistance: number;
    defaultChaseHeight: number;
  };

  modelUrls: {
    lod0: string;
    lod1: string;
  };

  audioProfile: 'v8_na' | 'v6_tt';
  paints: PaintSwatch[];
}

export const VEHICLE_SPECS: Record<VehicleId, VehicleSpec> = {
  escalade: {
    id: 'escalade',
    displayName: 'Cadillac Escalade',
    brand: 'CADILLAC',
    subtitle: '2025 Sport Platinum — 6.2L V8',
    year: 2025,
    engineLabel: '6.2L Naturally Aspirated V8',
    drivetrainLabel: 'Full-Time AWD · 10-Speed Auto',
    powerHp: 420,
    torqueNm: 624,
    massKg: 2720,
    dimensions: {
      length: 5.382,
      width: 2.059,
      height: 1.948,
      wheelbase: 3.071,
      trackFront: 1.76,
      trackRear: 1.76,
    },
    chassisHalfExtents: [0.99, 0.56, 2.58],
    chassisColliderOffsetY: 0.92,
    centerOfMassOffsetY: 0.68,

    wheelRadius: 0.425,
    wheelWidth: 0.285,
    wheels: [
      { name: 'FL', isFront: true, isLeft: true, anchor: [-0.88, 0.75, -1.56] },
      { name: 'FR', isFront: true, isLeft: false, anchor: [0.88, 0.75, -1.56] },
      { name: 'RL', isFront: false, isLeft: true, anchor: [-0.88, 0.75, 1.51] },
      { name: 'RR', isFront: false, isLeft: false, anchor: [0.88, 0.75, 1.51] },
    ],

    // Air Ride Adaptive Suspension: equilibrium compression = 0.135m (suspLen = 0.325m -> wheelCenter.y = 0.425m exact!)
    suspension: {
      restLength: 0.46,
      maxTravel: 0.24,
      stiffnessFront: 49500,
      stiffnessRear: 49500,
      dampingCompression: 5200,
      dampingRebound: 6800,
      antiRollFront: 14000,
      antiRollRear: 13000,
    },

    tires: {
      peakGripLongitudinal: 1.02,
      peakGripLateral: 0.98,
      corneringStiffness: 7.4,
      rollingResistance: 0.015,
    },

    powertrain: {
      maxEngineForce: 15800,
      maxBrakeForce: 26500,
      handbrakeForce: 21000,
      frontTorqueSplit: 0.38,
      idleRpm: 680,
      redlineRpm: 6200,
      shiftUpRpm: 5650,
      shiftDownRpm: 2100,
      gearRatios: [4.70, 2.99, 2.15, 1.77, 1.52, 1.28, 1.00, 0.85, 0.69, 0.64],
      reverseRatio: 4.87,
      finalDrive: 3.23,
      topSpeedKmh: 210,
      dragCoefficient: 0.36,
      frontalArea: 3.35,
      fuelCapacityL: 91,
      fuelConsumptionRate: 14.8,
    },

    steering: {
      maxSteerAngleRad: 0.56, // ~32 deg — wider full-size turning circle
      highSpeedSteerFactor: 0.26,
      steerSpeed: 2.8,
      returnSpeed: 4.6,
    },

    cameras: {
      cockpitEye: [-0.46, 1.48, 0.06],
      hoodEye: [0.0, 1.44, -1.25],
      chaseLookOffset: [0, 1.35, -0.4],
      defaultChaseDistance: 7.6,
      defaultChaseHeight: 2.75,
    },

    modelUrls: {
      lod0: './assets/vehicles/escalade_lod0.glb',
      lod1: './assets/vehicles/escalade_lod1.glb',
    },

    audioProfile: 'v8_na',
    paints: [
      { name: 'Black Raven', hex: 0x0e1014, metalness: 0.82, roughness: 0.16, clearcoat: 1.0, clearcoatRoughness: 0.06 },
      { name: 'Argent Silver Metallic', hex: 0xb4bbc4, metalness: 0.88, roughness: 0.22, clearcoat: 1.0, clearcoatRoughness: 0.07 },
      { name: 'Crystal White Tricoat', hex: 0xe6e8eb, metalness: 0.35, roughness: 0.18, clearcoat: 1.0, clearcoatRoughness: 0.05 },
      { name: 'Deep Sea Metallic', hex: 0x162b42, metalness: 0.85, roughness: 0.20, clearcoat: 1.0, clearcoatRoughness: 0.06 },
      { name: 'Galactic Gray Metallic', hex: 0x3b424c, metalness: 0.86, roughness: 0.20, clearcoat: 1.0, clearcoatRoughness: 0.06 },
    ],
  },

  lx600: {
    id: 'lx600',
    displayName: 'Lexus LX 600',
    brand: 'LEXUS',
    subtitle: 'Ultra Luxury — 3.5L Twin-Turbo V6',
    year: 2025,
    engineLabel: '3.5L Twin-Turbo V6',
    drivetrainLabel: 'Full-Time 4WD · 10-Speed Direct-Shift',
    powerHp: 409,
    torqueNm: 650,
    massKg: 2580,
    dimensions: {
      length: 5.10,
      width: 1.99,
      height: 1.895,
      wheelbase: 2.85,
      trackFront: 1.69,
      trackRear: 1.69,
    },
    chassisHalfExtents: [0.95, 0.54, 2.45],
    chassisColliderOffsetY: 0.90,
    centerOfMassOffsetY: 0.65,

    wheelRadius: 0.405,
    wheelWidth: 0.265,
    wheels: [
      { name: 'FL', isFront: true, isLeft: true, anchor: [-0.845, 0.725, -1.43] },
      { name: 'FR', isFront: true, isLeft: false, anchor: [0.845, 0.725, -1.43] },
      { name: 'RL', isFront: false, isLeft: true, anchor: [-0.845, 0.725, 1.42] },
      { name: 'RR', isFront: false, isLeft: false, anchor: [0.845, 0.725, 1.42] },
    ],

    // Hydraulic AHC suspension: equilibrium compression = 0.120m (suspLen = 0.320m -> wheelCenter.y = 0.405m exact!)
    suspension: {
      restLength: 0.44,
      maxTravel: 0.22,
      stiffnessFront: 52800,
      stiffnessRear: 52800,
      dampingCompression: 5600,
      dampingRebound: 7200,
      antiRollFront: 16500,
      antiRollRear: 15500,
    },

    tires: {
      peakGripLongitudinal: 1.06,
      peakGripLateral: 1.04,
      corneringStiffness: 8.4,
      rollingResistance: 0.014,
    },

    powertrain: {
      maxEngineForce: 16400,
      maxBrakeForce: 27800,
      handbrakeForce: 22500,
      frontTorqueSplit: 0.45,
      idleRpm: 720,
      redlineRpm: 6000,
      shiftUpRpm: 5500,
      shiftDownRpm: 1950,
      gearRatios: [4.92, 3.26, 2.35, 1.94, 1.53, 1.19, 1.00, 0.80, 0.66, 0.59],
      reverseRatio: 4.92,
      finalDrive: 3.31,
      topSpeedKmh: 210,
      dragCoefficient: 0.35,
      frontalArea: 3.18,
      fuelCapacityL: 80,
      fuelConsumptionRate: 13.1,
    },

    steering: {
      maxSteerAngleRad: 0.62, // ~35.5 deg — noticeably tighter turning radius than Escalade
      highSpeedSteerFactor: 0.30,
      steerSpeed: 3.3,
      returnSpeed: 5.2,
    },

    cameras: {
      cockpitEye: [-0.43, 1.44, 0.08],
      hoodEye: [0.0, 1.40, -1.15],
      chaseLookOffset: [0, 1.30, -0.3],
      defaultChaseDistance: 7.2,
      defaultChaseHeight: 2.55,
    },

    modelUrls: {
      lod0: './assets/vehicles/lx600_lod0.glb',
      lod1: './assets/vehicles/lx600_lod1.glb',
    },

    audioProfile: 'v6_tt',
    paints: [
      { name: 'Caviar Black', hex: 0x0e1014, metalness: 0.84, roughness: 0.14, clearcoat: 1.0, clearcoatRoughness: 0.04 },
      { name: 'Manganese Luster', hex: 0x3f454e, metalness: 0.90, roughness: 0.17, clearcoat: 1.0, clearcoatRoughness: 0.05 },
      { name: 'Eminent White Pearl', hex: 0xebeae6, metalness: 0.40, roughness: 0.16, clearcoat: 1.0, clearcoatRoughness: 0.05 },
      { name: 'Nori Green Pearl', hex: 0x24332a, metalness: 0.82, roughness: 0.20, clearcoat: 1.0, clearcoatRoughness: 0.06 },
      { name: 'Atomic Silver', hex: 0x9aa2ab, metalness: 0.92, roughness: 0.21, clearcoat: 1.0, clearcoatRoughness: 0.06 },
    ],
  },
};
