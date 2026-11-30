export const CENTER = 200;
export const HOUR_LENGTH = 105;
export const MINUTE_LENGTH = 155;
const SEGMENTS = 8;

export interface Point {
    x: number,
    y: number
}

// Small deterministic generator so a minute always gets the same "hand drawn" hands
const seededRandom = (seed: number) => {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6D2B79F5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};

export const handAngles = (time: Date): { hour: number, minute: number } => ({
    hour: (time.getHours() % 12) * 30 + time.getMinutes() * 0.5,
    minute: time.getMinutes() * 6
});

/**
 * Point at the given distance from the middle, in the direction of angle (degrees clockwise from 12 o'clock).
 */
export const tipPoint = (angle: number, length: number): Point => {
    const radians = angle * Math.PI / 180;
    return { x: CENTER + length * Math.sin(radians), y: CENTER - length * Math.cos(radians) };
};

const WIPE_RADIUS = 18;
const WIPE_LOOPS = 5;
const SPIRAL_STEPS = 180;

/**
 * Where the cloth is when wiping one hand. Small loops follow the hand instead of
 * moving over unrelated parts of the dial.
 */
const angularDistance = (a: number, b: number): number => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

const handsAreClose = (angles: { hour: number, minute: number }): boolean =>
    angularDistance(angles.hour, angles.minute) <= 15;

const handWipePoint = (progress: number, angle: number, length: number): Point => {
    const travel = Math.min(1, Math.max(0, progress));
    const along = handSegmentPoint(angle, -12 + (length + 12) * travel);
    const radians = angle * Math.PI / 180;
    const loop = travel * WIPE_LOOPS * 2 * Math.PI;
    return {
        x: along.x + (Math.cos(radians) * Math.cos(loop) + Math.sin(radians) * Math.sin(loop)) * WIPE_RADIUS,
        y: along.y + (Math.sin(radians) * Math.cos(loop) - Math.cos(radians) * Math.sin(loop)) * WIPE_RADIUS
    };
};

export const spiralPoint = (progress: number, angles: { hour: number, minute: number } = { hour: 0, minute: 180 }): Point => {
    if (handsAreClose(angles)) {
        const delta = ((angles.minute - angles.hour + 540) % 360) - 180;
        const averageAngle = angles.hour + delta / 2;
        return handWipePoint(progress, averageAngle, MINUTE_LENGTH);
    }
    const firstHand = progress <= 0.5;
    const localProgress = firstHand ? progress * 2 : (progress - 0.5) * 2;
    return handWipePoint(localProgress, firstHand ? angles.hour : angles.minute, firstHand ? HOUR_LENGTH : MINUTE_LENGTH);
};

const handSegmentPoint = (angle: number, length: number): Point => tipPoint(angle, length);

/**
 * The part of the spiral the cloth has covered so far.
 */
const pointCommand = (progress: number, angles: { hour: number, minute: number }, command: string): string => {
    const { x, y } = spiralPoint(progress, angles);
    return `${command} ${x.toFixed(1)} ${y.toFixed(1)}`;
};

export const spiralPath = (
    progress = 1,
    angles: { hour: number, minute: number } = { hour: 0, minute: 180 },
    steps = SPIRAL_STEPS
): string => {
    const count = Math.max(1, Math.ceil(progress * steps));
    return Array.from({ length: count + 1 }, (_, index) => {
        const current = Math.min(progress, index / steps);
        const previous = Math.min(progress, (index - 1) / steps);
        const startsSecondHand = !handsAreClose(angles) && index > 0 && previous <= 0.5 && current > 0.5;
        return pointCommand(current, angles, index === 0 || startsSecondHand ? 'M' : 'L');
    }).join(' ');
};

/**
 * Outline of a slightly wobbly, tapered hand pointing at angle (degrees clockwise from 12 o'clock).
 */
export const handPath = (angle: number, length: number, width: number, seed: number): string => {
    const random = seededRandom(seed);
    const radians = (angle + (random() - 0.5) * 3) * Math.PI / 180;
    const dx = Math.sin(radians);
    const dy = -Math.cos(radians);
    const px = Math.cos(radians);
    const py = Math.sin(radians);
    const tail = length * 0.14;

    const side = (sign: 1 | -1) => Array.from({ length: SEGMENTS + 1 }, (_, index) => {
        const progress = index / SEGMENTS;
        const along = -tail + progress * (length + tail);
        const half = (width / 2) * (1 - 0.4 * progress) * (0.82 + random() * 0.36);
        return [ CENTER + dx * along + px * half * sign, CENTER + dy * along + py * half * sign ];
    });

    const points = [ ...side(1), ...side(-1).reverse() ];
    return points
        .map(([ x, y ], index) => `${index === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`)
        .join(' ') + ' Z';
};
