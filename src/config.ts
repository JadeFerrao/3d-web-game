/**
 * Central tunable configuration for the 3D web-slinger game.
 * Constants are grouped by system so movement, web-swinging, camera,
 * world, traffic, and UI can be tuned from one file.
 */

export const CONFIG = {
  physics: {
    fixedTimeStep: 1 / 60,
    maxSubSteps: 6,
    gravity: -28.0, // Snappier than -9.81 for heroic superhero feel
  },

  player: {
    capsuleHalfHeight: 0.55,
    capsuleRadius: 0.35,
    totalHeight: 1.8, // 2 * (0.55 + 0.35) = 1.8m
    mass: 75,

    walkSpeed: 11,
    sprintSpeed: 27,
    groundAcceleration: 101.0,
    groundDeceleration: 86.0,
    airAcceleration: 24.0,
    airMaxSpeed: 22.0,
    airDrag: 0.055,

    jumpSpeed: 22.0,
    coyoteTime: 0.12, // Grace period after leaving a ledge
    jumpBufferTime: 0.12, // Grace period if Space pressed just before landing
    fallGravityMultiplier: 1.32, // Slightly faster fall for crisp jump arcs

    groundCheckDistance: 0.14,
    maxSlopeAngleDeg: 50,
    turnSpeed: 14.0, // Radians/sec character visual facing interpolation
  },

  swing: {
    maxAnchorDistance: 185,
    minAnchorHeightAboveGround: 10,
    minRopeLength: 8,
    reelInSpeed: 14,
    pumpForce: 17,
    maxSpeed: 54,
    airDrag: 0.04,
    ropeSegments: 20,
  },

  camera: {
    baseFov: 57,
    maxFov: 75,
    fovSpeedThreshold: 10.0,
    fovMaxSpeed: 52.0,
    fovSmoothSpeed: 7.5,

    distance: 3.55,
    swingExtraDistance: 0.85, // Pull camera slightly wider during fast swings
    shoulderOffsetX: 0.65,
    pivotHeight: 1.28,
    minPitchDeg: -65,
    maxPitchDeg: 75,
    mouseSensitivity: 0.0022,

    positionFollowSpeed: 32.0,
    swingBankAngleDeg: 5, // Subtle camera roll while carving turns in a swing
    collisionRadius: 0.25,
    collisionPadding: 0.2,
    nearClip: 0.15,
    farClip: 1400,
  },

  world: {
    blockSize: 72, // 4 x 18m Kenney tiles per city block
    streetWidth: 18, // Exact 18m Kenney road tile width
    groundTopY: 0.36, // Top surface of 18m-scaled road tiles (0.02 * 18)
    gridHalfExtent: 2, // 6x6 blocks (~540m x 540m)
    groundSize: 11000,
    sunColor: 0xffefd1,
    sunDirection: [-84, 113, -48] as const,
  },

  traffic: {
    vehicleCount: 96,
    pedestrianCount: 204,
    minSpeed: 8.5,
    maxSpeed: 15.0,
    pedestrianMinSpeed: 1.5,
    pedestrianMaxSpeed: 2.3,
  },

  postProcessing: {
    bloomEnabledByDefault: false, // Optional setting (toggle with B)
    bloomStrength: 0.35,
    bloomRadius: 0.45,
    bloomThreshold: 0.85,
  },

  debug: {
    showStatsOnStart: false,
  },
} as const;
