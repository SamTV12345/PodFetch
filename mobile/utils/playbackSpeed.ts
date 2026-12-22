/** The web's speeds up to 2x, the fastest expo-audio plays. */
export const SPEED_STEPS = [0.5, 1, 1.1, 1.25, 1.5, 2]

/** The speed after this one; after the fastest comes the slowest. */
export const nextSpeed = (speed: number) => SPEED_STEPS[(SPEED_STEPS.indexOf(speed) + 1) % SPEED_STEPS.length] ?? 1
