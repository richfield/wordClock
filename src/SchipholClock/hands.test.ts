import { describe, expect, it } from 'vitest';
import { handAngles, handPath, spiralPath, spiralPoint, tipPoint, MINUTE_LENGTH } from './hands';

describe('spiralPath', () => {
    it('preserves the original sampled path at each stage of the wipe', () => {
        for (let i = 0; i <= 1000; i++) {
            const progress = i / 1000;
            const count = Math.max(1, Math.ceil(progress * 180));
            const expected = Array.from({ length: count + 1 }, (_, index) => {
                const current = Math.min(progress, index / 180);
                const previous = Math.min(progress, (index - 1) / 180);
                const startsSecondHand = index > 0 && previous <= 0.5 && current > 0.5;
                const { x, y } = spiralPoint(current);
                return `${index === 0 || startsSecondHand ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
            }).join(' ');
            expect(spiralPath(progress)).toBe(expected);
        }
    });

    it('uses one continuous wipe when the hands are close together', () => {
        const path = spiralPath(1, { hour: 350, minute: 2 });
        expect([ ...path.matchAll(/M /g) ]).toHaveLength(1);
    });

    it('starts and ends near the two hand tips without crossing the dial', () => {
        const points = [ ...spiralPath().matchAll(/[ML] ([\d.-]+) ([\d.-]+)/g) ].map(match => [ Number(match[ 1 ]), Number(match[ 2 ]) ]);
        expect(points[ 0 ][ 0 ]).toBeCloseTo(218, 0);
        expect(points[ 0 ][ 1 ]).toBeCloseTo(212, 0);
        const last = points[ points.length - 1 ];
        expect(Math.hypot(last[ 0 ] - 182, last[ 1 ] - 355)).toBeLessThan(30);
    });
});

describe('handAngles', () => {
    it('moves the hour hand along with the minutes', () => {
        expect(handAngles(new Date(2026, 0, 1, 3, 0))).toEqual({ hour: 90, minute: 0 });
        expect(handAngles(new Date(2026, 0, 1, 15, 30))).toEqual({ hour: 105, minute: 180 });
        expect(handAngles(new Date(2026, 0, 1, 0, 59))).toEqual({ hour: 29.5, minute: 354 });
    });
});

describe('handPath', () => {
    it('is the same for the same seed and differs between seeds', () => {
        expect(handPath(90, 150, 12, 5)).toBe(handPath(90, 150, 12, 5));
        expect(handPath(90, 150, 12, 5)).not.toBe(handPath(90, 150, 12, 6));
    });

    it('is a closed outline that points the right way', () => {
        const path = handPath(0, 150, 12, 1);
        expect(path.startsWith('M ')).toBe(true);
        expect(path.endsWith('Z')).toBe(true);
        const ys = [ ...path.matchAll(/[ML] [\d.-]+ ([\d.-]+)/g) ].map(match => Number(match[ 1 ]));
        expect(Math.min(...ys)).toBeLessThan(60);
    });
});

describe('arm-local wipe coverage', () => {
    it('keeps the wiping circles close to the hour and minute hands', () => {
        const samples = Array.from({ length: 4001 }, (_, index) => spiralPoint(index / 4000));
        for (let index = 0; index < samples.length; index++) {
            const progress = index / (samples.length - 1);
            const onHour = progress <= 0.5;
            const local = onHour ? progress * 2 : (progress - 0.5) * 2;
            const angle = onHour ? 0 : 180;
            const length = (onHour ? 105 : MINUTE_LENGTH) * local - 12 * (1 - local);
            const handPoint = tipPoint(angle, length);
            expect(Math.hypot(samples[ index ].x - handPoint.x, samples[ index ].y - handPoint.y)).toBeLessThanOrEqual(18.001);
        }
    });
});
