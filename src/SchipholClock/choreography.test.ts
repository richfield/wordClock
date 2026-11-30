import { describe, expect, it } from 'vitest';
import { BRUSH_LENGTH, ARM_LENGTH, DURATION, TIME_SCALE, FLOOR, frameAt, handSegment, poseAt } from './choreography';
import { HOUR_LENGTH, spiralPoint } from './hands';

const angles = { hour: 90, minute: 180 };
const distance = (a: { x: number, y: number }, b: { x: number, y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('frameAt', () => {
    it('starts with the old hands in place and ends with the new hands painted', () => {
        expect(frameAt(0, angles)).toMatchObject({ wipe: 0, hour: 0, minute: 0, opacity: 0, engage: 0 });
        expect(frameAt(DURATION, angles)).toMatchObject({ wipe: 1, hour: 1, minute: 1, opacity: 0, engage: 0 });
    });

    it('follows the spiral while wiping', () => {
        const middle = frameAt(2600 * TIME_SCALE, angles);
        expect(middle.wipe).toBeGreaterThan(-50);
        expect(middle.wipe).toBeLessThan(1);
        expect(distance(middle.hand, spiralPoint(middle.wipe, angles))).toBeLessThan(1e-6);
    });

    it('paints the hour hand before the minute hand, ending at the tip', () => {
        const hourDone = frameAt(5500 * TIME_SCALE, angles);
        expect(hourDone.hour).toBe(1);
        expect(hourDone.minute).toBe(0);
        expect(distance(hourDone.hand, handSegment(90, HOUR_LENGTH).tip)).toBeLessThan(1e-6);
        expect(frameAt(6300 * TIME_SCALE, angles).minute).toBe(1);
    });

    it('is fully at work while wiping', () => {
        expect(frameAt(2500 * TIME_SCALE, angles)).toMatchObject({ opacity: 1, engage: 1 });
    });
});

describe('poseAt', () => {
    const cases = [ { hour: 90, minute: 180 }, { hour: 0, minute: 0 }, { hour: 300, minute: 270 }, { hour: 180, minute: 355 }, { hour: 30, minute: 90 } ];

    it('keeps the tip of the broom on the cloth and the brush the whole time it works', () => {
        cases.forEach(testAngles => {
            for (let elapsed = 0; elapsed <= DURATION; elapsed += 50) {
                const frame = frameAt(elapsed, testAngles);
                if (frame.engage === 1) {
                    expect(distance(poseAt(elapsed, frame).tip, frame.hand)).toBeLessThan(1e-6);
                }
            }
        });
    });

    it('keeps the resting arm the same length', () => {
        for (let elapsed = 0; elapsed <= DURATION; elapsed += 100) {
            const pose = poseAt(elapsed, frameAt(elapsed, angles));
            expect(distance(pose.resting.shoulder, pose.resting.hand)).toBeCloseTo(ARM_LENGTH, 4);
        }
    });
    it('carries the tool with him when he arrives and leaves', () => {
        cases.forEach(testAngles => {
            [ 0, DURATION ].forEach(elapsed => {
                const pose = poseAt(elapsed, frameAt(elapsed, testAngles));
                expect(distance(pose.tip, pose.working.hand)).toBeLessThanOrEqual(BRUSH_LENGTH + 1e-6);
                expect(pose.tip.y).toBeLessThanOrEqual(FLOOR);
            });
            const leaving = frameAt(DURATION, testAngles);
            expect(leaving.tool).toBe(1);
            expect(leaving.engage).toBe(0);
            expect(poseAt(DURATION, leaving).hip.x).toBeLessThan(-400);
        });
    });

    it('keeps the feet on the floor while working', () => {
        const pose = poseAt(DURATION / 2, frameAt(DURATION / 2, angles));
        pose.feet.forEach(foot => expect(foot.y).toBeLessThanOrEqual(FLOOR));
    });

    it('puts the broom away before fetching the paintbrush', () => {
        const puttingAway = 3800 * TIME_SCALE;
        const fetching = 4500 * TIME_SCALE;
        const away = poseAt(puttingAway, frameAt(puttingAway, angles));
        const returned = poseAt(fetching, frameAt(fetching, angles));
        expect(away.hip.x).toBeLessThan(-200);
        expect(frameAt(puttingAway, angles).tool).toBe(0);
        expect(poseAt(3900 * TIME_SCALE, frameAt(3900 * TIME_SCALE, angles)).tip.x).toBeLessThan(-390);
        expect(returned.hip.x).toBeGreaterThan(-200);
        expect(frameAt(fetching, angles).tool).toBeGreaterThan(0.5);
    });

    it('stands still while wiping: the broom does the reaching', () => {
        const first = poseAt(1900 * TIME_SCALE, frameAt(1900 * TIME_SCALE, angles)).hip.x;
        for (let elapsed = 1900 * TIME_SCALE; elapsed <= 3000 * TIME_SCALE; elapsed += 100) {
            expect(poseAt(elapsed, frameAt(elapsed, angles)).hip.x).toBeCloseTo(first, 1);
        }
    });
});

