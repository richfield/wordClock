import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Container } from 'react-bootstrap';
import { ClockComponentProps } from '../types';
import { BROOM_LENGTH, BRUSH_LENGTH, DURATION, FLOOR, LEG_OFFSET, SHOULDER_DROP, TORSO, frameAt, handSegment, poseAt } from './choreography';
import { Point, CENTER, HOUR_LENGTH, MINUTE_LENGTH, handAngles, handPath, spiralPath } from './hands';
import { createFrameLimiter } from './frameLimiter';

const FACE_RADIUS = 192;
const PREPARE_AT_SECOND = 47;
const MAN_COLOR = '#26306a';
const HEAD_COLOR = '#a38a22';
const LEG_COLOR = '#1a2150';
const ARM_COLOR = '#222b5f';
const HAND_COLOR = '#b09526';
const BROOM_HANDLE = '#3a2f2a';
const BROOM_HEAD = '#4a3b2c';
const BRISTLES = '#141a40';
const FERRULE = '#6b7088';

interface Hands {
    hour: string,
    minute: string,
    angles: { hour: number, minute: number }
}

interface Drawing {
    key: number,
    hands: Hands,
    previous: Hands | null,
    run: number
}

const buildHands = (time: Date, minuteKey: number): Hands => {
    const angles = handAngles(time);
    return {
        hour: handPath(angles.hour, HOUR_LENGTH, 17, minuteKey),
        minute: handPath(angles.minute, MINUTE_LENGTH, 12, minuteKey + 7919),
        angles
    };
};

const HandShapes = ({ hands, color, mask }: { hands: Hands, color: string, mask?: string }) => (
    <g fill={color} mask={mask}>
        <path d={hands.hour} />
        <path d={hands.minute} />
    </g>
);

interface ManRefs {
    torso: React.RefObject<SVGGElement>,
    legs: React.RefObject<SVGPathElement>,
    working: React.RefObject<SVGPolylineElement>,
    resting: React.RefObject<SVGPolylineElement>,
    restHand: React.RefObject<SVGGElement>,
    workHand: React.RefObject<SVGGElement>,
    broom: React.RefObject<SVGGElement>,
    sweep: React.RefObject<SVGGElement>,
    paint: React.RefObject<SVGGElement>
}

// The C-shaped Lego hand, open towards +x
const Claw = () => <path d='M12.3 10.3 A16 16 0 1 1 12.3 -10.3' fill='none' stroke={HAND_COLOR} strokeWidth='11' strokeLinecap='round' />;

// A blurred Lego minifig behind the frosted screen. The torso is drawn around the hip, everything else in dial coordinates.
const Man = ({ refs }: { refs: ManRefs }) => (
    <g opacity='0.85'>
        <path ref={refs.legs} fill='none' stroke={LEG_COLOR} strokeWidth='50' strokeLinecap='butt' />
        <polyline ref={refs.resting} fill='none' stroke={ARM_COLOR} strokeWidth='32' strokeLinecap='round' strokeLinejoin='round' />
        <g ref={refs.restHand}><Claw /></g>
        <g ref={refs.torso}>
            <rect x='-52' y='-26' width='104' height='26' fill={LEG_COLOR} />
            <rect x='-52' y={-TORSO} width='104' height={TORSO - 26} fill={MAN_COLOR} />
            <rect x='-38' y={-TORSO - 70} width='76' height='70' rx='20' fill={HEAD_COLOR} />
            <rect x='-15' y={-TORSO - 82} width='30' height='14' rx='5' fill={HEAD_COLOR} />
        </g>
        <polyline ref={refs.working} fill='none' stroke={ARM_COLOR} strokeWidth='32' strokeLinecap='round' strokeLinejoin='round' />
        <g ref={refs.workHand}><Claw /></g>
        <g ref={refs.broom}>
            <g ref={refs.sweep}>
                <line x1={-BROOM_LENGTH} y1='0' x2='0' y2='0' stroke={BROOM_HANDLE} strokeWidth='9' strokeLinecap='round' />
                <rect x='-34' y='-30' width='34' height='60' rx='6' fill={BROOM_HEAD} />
            </g>
            <g ref={refs.paint}>
                <line x1={-BRUSH_LENGTH} y1='0' x2='-30' y2='0' stroke={BROOM_HANDLE} strokeWidth='7' strokeLinecap='round' />
                <rect x='-46' y='-8' width='18' height='16' fill={FERRULE} />
                <path d='M-30 -9 L8 -4 L16 0 L8 4 L-30 9 Z' fill={BRISTLES} />
            </g>
        </g>
    </g>
);
interface WipeProps {
    previous: Hands,
    hands: Hands,
    run: number,
    color: string
}

/**
 * The man wipes the old hands away in a spiral with a cloth, then paints the new hands.
 * He stands still and reaches with a broom of fixed length.
 */
const Wipe = ({ previous, hands, run, color }: WipeProps) => {
    const [ complete, setComplete ] = useState(false);
    const wipeRef = useRef<SVGPathElement>(null);
    const hourRef = useRef<SVGLineElement>(null);
    const minuteRef = useRef<SVGLineElement>(null);
    const fadeRef = useRef<SVGGElement>(null);
    const torso = useRef<SVGGElement>(null);
    const legs = useRef<SVGPathElement>(null);
    const working = useRef<SVGPolylineElement>(null);
    const resting = useRef<SVGPolylineElement>(null);
    const restHand = useRef<SVGGElement>(null);
    const workHand = useRef<SVGGElement>(null);
    const broom = useRef<SVGGElement>(null);
    const sweep = useRef<SVGGElement>(null);
    const paint = useRef<SVGGElement>(null);

    useLayoutEffect(() => {
        const elements = [ wipeRef, hourRef, minuteRef, fadeRef, torso, legs, working, resting, restHand, workHand, broom, sweep, paint ].map(ref => ref.current);
        if (elements.some(element => element === null)) {
            return undefined;
        }
        const [ wipeEl, hourEl, minuteEl, fadeEl, torsoEl, legsEl, workingEl, restingEl, restHandEl, workHandEl, broomEl, sweepEl, paintEl ] = elements as SVGElement[];
        const hour = handSegment(hands.angles.hour, HOUR_LENGTH);
        const minute = handSegment(hands.angles.minute, MINUTE_LENGTH);

        const setArm = (el: SVGElement, arm: { shoulder: Point, elbow: Point, hand: Point }) =>
            el.setAttribute('points', [ arm.shoulder, arm.elbow, arm.hand ].map(p => `${p.x},${p.y}`).join(' '));
        const setLine = (line: SVGElement, from: { x: number, y: number }, to: { x: number, y: number }, amount: number) => {
            line.setAttribute('x1', String(from.x));
            line.setAttribute('y1', String(from.y));
            line.setAttribute('x2', String(from.x + (to.x - from.x) * amount));
            line.setAttribute('y2', String(from.y + (to.y - from.y) * amount));
        };

        let lastWipe = -1;
        let lastHour = -1;
        let lastMinute = -1;
        let lastTool = -1;
        const apply = (elapsed: number) => {
            const frame = frameAt(elapsed, hands.angles, previous.angles);
            const pose = poseAt(elapsed, frame);
            if (frame.wipe !== lastWipe) {
                wipeEl.setAttribute('d', frame.wipe > 0 ? spiralPath(frame.wipe, previous.angles) : '');
                lastWipe = frame.wipe;
            }
            if (frame.hour !== lastHour) {
                setLine(hourEl, hour.start, hour.tip, frame.hour);
                lastHour = frame.hour;
            }
            if (frame.minute !== lastMinute) {
                setLine(minuteEl, minute.start, minute.tip, frame.minute);
                lastMinute = frame.minute;
            }
            fadeEl.setAttribute('opacity', String(frame.opacity));
            torsoEl.setAttribute('transform', `translate(${pose.hip.x} ${pose.hip.y})`);
            const [ left, right ] = pose.feet;
            legsEl.setAttribute('d', `M${pose.hip.x - LEG_OFFSET} ${pose.hip.y} L${left.x} ${left.y} M${pose.hip.x + LEG_OFFSET} ${pose.hip.y} L${right.x} ${right.y}`);
            setArm(workingEl, pose.working);
            setArm(restingEl, pose.resting);
            restHandEl.setAttribute('transform', `translate(${pose.resting.hand.x} ${pose.resting.hand.y}) rotate(90)`);
            const { tip } = pose;
            const { shoulder, hand } = pose.working;
            const angle = Math.atan2(tip.y - shoulder.y, tip.x - shoulder.x) * 180 / Math.PI;
            workHandEl.setAttribute('transform', `translate(${hand.x} ${hand.y}) rotate(${angle})`);
            broomEl.setAttribute('transform', `translate(${hand.x + (tip.x - hand.x) * frame.engage} ${hand.y + (tip.y - hand.y) * frame.engage}) rotate(${angle})`);
            sweepEl.removeAttribute('transform');
            paintEl.removeAttribute('transform');
            if (frame.tool !== lastTool) {
                sweepEl.setAttribute('opacity', String(1 - frame.tool));
                paintEl.setAttribute('opacity', String(frame.tool));
                lastTool = frame.tool;
            }
        };

        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
            setComplete(true);
            return undefined;
        }

        const start = performance.now();
        const shouldRender = createFrameLimiter();
        let frame = 0;
        const tick = (now: number) => {
            const elapsed = Math.min(DURATION, now - start);
            if (elapsed >= DURATION) {
                setComplete(true);
                return;
            }
            if (shouldRender(elapsed)) {
                apply(elapsed);
            }
            frame = requestAnimationFrame(tick);
        };
        apply(0);
        frame = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frame);
    }, [ hands, previous ]);

    if (complete) {
        return <HandShapes hands={hands} color={color} />;
    }

    return (
        <g>
            <defs>
                <mask id={`schiphol-old-${run}`}>
                    <rect x='0' y='0' width='400' height='400' fill='white' />
                    <path ref={wipeRef} fill='none' stroke='black' strokeWidth='38' strokeLinecap='round' strokeLinejoin='round' />
                </mask>
                <mask id={`schiphol-new-hour-${run}`}>
                    <line ref={hourRef} stroke='white' strokeWidth='40' />
                </mask>
                <mask id={`schiphol-new-minute-${run}`}>
                    <line ref={minuteRef} stroke='white' strokeWidth='40' />
                </mask>
            </defs>
            <g clipPath='url(#schiphol-face)'>
                <g ref={fadeRef} filter='url(#schiphol-blur)' opacity='0' data-testid='schiphol-man'>
                    <Man refs={{ torso, legs, working, resting, restHand, workHand, broom, sweep, paint }} />
                </g>
            </g>
            <HandShapes hands={previous} color={color} mask={`url(#schiphol-old-${run})`} />
            <path d={hands.hour} fill={color} mask={`url(#schiphol-new-hour-${run})`} />
            <path d={hands.minute} fill={color} mask={`url(#schiphol-new-minute-${run})`} />
        </g>
    );
};

const WALK_BY_DURATION = 20000;

const WalkBy = (): JSX.Element => {
    const bucket = useRef<SVGGElement>(null);
    const backBucket = useRef<SVGGElement>(null);
    const torso = useRef<SVGGElement>(null);
    const legs = useRef<SVGPathElement>(null);
    const working = useRef<SVGPolylineElement>(null);
    const resting = useRef<SVGPolylineElement>(null);
    const restHand = useRef<SVGGElement>(null);
    const workHand = useRef<SVGGElement>(null);
    const broom = useRef<SVGGElement>(null);
    const sweep = useRef<SVGGElement>(null);
    const paint = useRef<SVGGElement>(null);

    useLayoutEffect(() => {
        const refs = [ torso, legs, working, resting, restHand, workHand, broom, sweep, paint ];
        if (refs.some(ref => ref.current === null)) {
            return undefined;
        }
        const [ torsoEl, legsEl, workingEl, restingEl, restHandEl, workHandEl, broomEl, sweepEl, paintEl ] = refs.map(ref => ref.current) as SVGElement[];
        broomEl.setAttribute('opacity', '0');
        sweepEl.setAttribute('opacity', '0');
        paintEl.setAttribute('opacity', '0');
        const setArm = (el: SVGElement, arm: { shoulder: Point, elbow: Point, hand: Point }) =>
            el.setAttribute('points', [ arm.shoulder, arm.elbow, arm.hand ].map(p => `${p.x},${p.y}`).join(' '));
        const start = performance.now();
        const shouldRender = createFrameLimiter();
        let raf = 0;
        const tick = (now: number) => {
            const elapsed = Math.min(WALK_BY_DURATION, now - start);
            const outward = elapsed <= WALK_BY_DURATION / 2;
            const phase = outward ? elapsed / (WALK_BY_DURATION / 2) : (elapsed - WALK_BY_DURATION / 2) / (WALK_BY_DURATION / 2);
            const ease = (value: number) => (1 - Math.cos(Math.PI * value)) / 2;
            const stand = outward ? -500 + 1000 * ease(phase) : 500 - 1000 * ease(phase);
            if (shouldRender(elapsed)) {
                const frame = {
                    hand: { x: stand, y: FLOOR - 100 }, wipe: 0, hour: 0, minute: 0,
                    opacity: 1, engage: 0, tool: 0, stand, pace: 0.8
                };
                const pose = poseAt(elapsed, frame);
                torsoEl.setAttribute('transform', `translate(${pose.hip.x} ${pose.hip.y}) scale(${outward ? 0.72 : -0.72} 1)`);
                const stride = Math.sin(elapsed / 135 * (outward ? 1 : -1));
                const [ left, right ] = pose.feet;
                legsEl.setAttribute('d', `M${pose.hip.x} ${pose.hip.y} L${pose.hip.x + stride * 32} ${left.y} M${pose.hip.x} ${pose.hip.y} L${pose.hip.x - stride * 32} ${right.y}`);
                const facing = outward ? 1 : -1;
                const sideArm = (offset: number, swing: number) => ({
                    shoulder: { x: pose.hip.x + facing * offset, y: pose.hip.y - SHOULDER_DROP },
                    elbow: { x: pose.hip.x + facing * (offset + 18 - swing * 18), y: pose.hip.y - 25 },
                    hand: { x: pose.hip.x + facing * (offset + 8 - swing * 42), y: pose.hip.y + 25 }
                });
                const workingArm = sideArm(24, stride);
                const resting = sideArm(8, -stride);
                setArm(workingEl, workingArm);
                setArm(restingEl, resting);
                restHandEl.setAttribute('transform', `translate(${resting.hand.x} ${resting.hand.y}) rotate(${outward ? 90 : -90})`);
                workHandEl.setAttribute('transform', `translate(${workingArm.hand.x} ${workingArm.hand.y}) rotate(${outward ? 90 : -90})`);
                const bucketTransform = `translate(${workingArm.hand.x + (outward ? -4 : 4)} ${workingArm.hand.y + 12}) scale(${outward ? 1 : -1} 1)`;
                bucket.current?.setAttribute('transform', bucketTransform);
                bucket.current?.setAttribute('opacity', outward ? '1' : '0');
                backBucket.current?.setAttribute('transform', bucketTransform);
                backBucket.current?.setAttribute('opacity', outward ? '0' : '1');
            }
            if (elapsed < WALK_BY_DURATION) {
                raf = requestAnimationFrame(tick);
            }
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, []);

    return (
        <g clipPath='url(#schiphol-face)' filter='url(#schiphol-blur)'>
            <g ref={backBucket}>
                <path d='M-27 2 Q-21 50 0 56 Q21 50 27 2 Z' fill='#b9c0c8' stroke='#68717c' strokeWidth='4' />
                <path d='M-23 3 Q0 -28 23 3' fill='none' stroke='#68717c' strokeWidth='5' />
                <ellipse cx='0' cy='2' rx='27' ry='8' fill='#30343a' />
            </g>
            <Man refs={{ torso, legs, working, resting, restHand, workHand, broom, sweep, paint }} />
            <g ref={bucket}>
                <path d='M-27 2 Q-21 50 0 56 Q21 50 27 2 Z' fill='#b9c0c8' stroke='#68717c' strokeWidth='4' />
                <path d='M-23 3 Q0 -28 23 3' fill='none' stroke='#68717c' strokeWidth='5' />
                <ellipse cx='0' cy='2' rx='27' ry='8' fill='#30343a' />
                <path d='M-15 16 Q0 24 15 16' fill='none' stroke='#e1e5e9' strokeWidth='3' opacity='0.8' />
            </g>
        </g>
    );
};

// Thin second hand with a counterweight; it steps forward each second and does not animate the wrap from 59 to 0
const SecondHand = ({ seconds, color }: { seconds: number, color: string }) => (
    <g
        style={{
            transform: `rotate(${seconds * 6}deg)`,
            transformOrigin: '50% 50%',
            transformBox: 'view-box',
            transition: seconds === 0 ? 'none' : 'transform 0.3s ease-out'
        }}
    >
        <line x1={CENTER} y1={CENTER + 40} x2={CENTER} y2={CENTER - 170} stroke={color} strokeWidth='3' />
        <circle cx={CENTER} cy={CENTER - 135} r='7' fill={color} />
    </g>
);
/**
 * Inspired by Maarten Baas' "Schiphol Clock": every minute a man behind the screen
 * wipes the old hands away and paints the new ones.
 */
const SchipholClock = (props: ClockComponentProps): JSX.Element => {
    const { time, clockSettings } = props;
    const { backgroundColor, foreGroundColor, shadeColor, topDistance, sizeFactor, showSeconds } = clockSettings;
    const currentMinuteKey = Math.floor(time.getTime() / 60000);
    const targetMinuteKey = currentMinuteKey + (time.getSeconds() >= PREPARE_AT_SECOND ? 1 : 0);
    const targetTime = new Date(targetMinuteKey * 60000);
    const drawing = useRef<Drawing | null>(null);

    if (drawing.current === null) {
        drawing.current = { key: currentMinuteKey, hands: buildHands(time, currentMinuteKey), previous: null, run: 0 };
    } else if (drawing.current.key !== targetMinuteKey) {
        drawing.current = {
            key: targetMinuteKey,
            hands: buildHands(targetTime, targetMinuteKey),
            previous: drawing.current.hands,
            run: drawing.current.run + 1
        };
    }
    const { hands, previous, run } = drawing.current;

    useEffect(() => {
        document.body.style.backgroundColor = backgroundColor;
    }, [ backgroundColor ]);

    return (
        <Container fluid style={{ paddingTop: topDistance, textAlign: 'center' }}>
            <svg
                viewBox='0 0 400 400'
                role='img'
                aria-label={`Klok: ${time.getHours()} uur ${time.getMinutes()} minuten`}
                style={{ width: `${sizeFactor}vmin`, maxWidth: '100%', height: 'auto' }}
            >
                <defs>
                    <clipPath id='schiphol-face'>
                        <circle cx={CENTER} cy={CENTER} r={FACE_RADIUS} />
                    </clipPath>
                    <filter id='schiphol-blur' filterUnits='userSpaceOnUse' x='-16' y='-16' width='432' height='432'>
                        <feGaussianBlur stdDeviation='5' />
                    </filter>
                </defs>
                <circle cx={CENTER} cy={CENTER} r={FACE_RADIUS} fill={shadeColor} />
                {time.getSeconds() >= 20 && time.getSeconds() < 40 && <WalkBy key={currentMinuteKey} />}
                {Array.from({ length: 60 }, (_, index) => {
                    const isHour = index % 5 === 0;
                    return (
                        <line
                            key={index}
                            x1={CENTER}
                            y1={CENTER - FACE_RADIUS + 6}
                            x2={CENTER}
                            y2={CENTER - FACE_RADIUS + (isHour ? 30 : 15)}
                            stroke={foreGroundColor}
                            strokeWidth={isHour ? 6 : 2}
                            transform={`rotate(${index * 6} ${CENTER} ${CENTER})`}
                        />
                    );
                })}
                {previous ? (
                    <Wipe key={run} previous={previous} hands={hands} run={run} color={foreGroundColor} />
                ) : (
                    <HandShapes hands={hands} color={foreGroundColor} />
                )}
                {showSeconds && <SecondHand seconds={time.getSeconds()} color={foreGroundColor} />}
                <circle cx={CENTER} cy={CENTER} r='9' fill={foreGroundColor} />
            </svg>
        </Container>
    );
};

export default SchipholClock;
