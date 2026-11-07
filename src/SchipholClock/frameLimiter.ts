const FRAME_INTERVAL = 1000 / 30;

export const createFrameLimiter = () => {
    let nextFrame = FRAME_INTERVAL;
    return (elapsed: number): boolean => {
        if (elapsed < nextFrame) {
            return false;
        }
        nextFrame = (Math.floor((elapsed + 1e-6) / FRAME_INTERVAL) + 1) * FRAME_INTERVAL;
        return true;
    };
};
