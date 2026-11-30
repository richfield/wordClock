import { last } from 'ramda';
import React, { Component } from 'react';
import ReactGA from 'react-ga';

import { Timer } from '../../../types';
import {
  NB_COLUMN_CLOCKS,
  ANIMATION_TIME,
  CLOCK_PADDING,
  CLOCK_MAX_SIZE,
  GLOBAL_PADDING_CLOCK,
  GLOBAL_PADDING_MOBILE_CLOCK,
} from '../../config';

import './clockClock24.css';

import {
  startimeout,
  runSequences,
  getMaxAnimationTime,
  Timeout,
} from '../../utils';
import { run, resetTimer } from '../../utils/engine';
import { getTimeTimer } from '../../utils/timers';

import { Number } from './../Number/Number';
import { ClockComponentProps } from '../../../types';

const ONE_MILLI = 1000;
const ONE_MINUTES_IN_MILLI = 60 * ONE_MILLI;

/**
 * Get the remaining time before the time change
 * @return Remaining time
 */
const getRemainingTime = (): number => {
  const secondsInMilli = new Date().getSeconds() * ONE_MILLI;
  return ONE_MINUTES_IN_MILLI - secondsInMilli;
};

type ClockClock24State = {
  timer: Timer;
  animationTime: number;
  clockSize: number;
  clockPadding: number;
  isRunning: boolean;
};

const getClockSize = (): number => {
  const { clientWidth } = document.body;
  const paddingClock =
    clientWidth >= 1100 ? GLOBAL_PADDING_CLOCK : GLOBAL_PADDING_MOBILE_CLOCK;
  const screenClockSize: number =
    (document.body.clientWidth -
      2 * paddingClock -
      2 * CLOCK_PADDING * NB_COLUMN_CLOCKS) /
    NB_COLUMN_CLOCKS;
  return screenClockSize < CLOCK_MAX_SIZE ? screenClockSize : CLOCK_MAX_SIZE;
};


export default class ClockClock24 extends Component<
  ClockComponentProps,
  ClockClock24State
> {
  private timeout?: Timeout;
  private mounted = false;
  private readonly handleKeyDown = ({ keyCode }: KeyboardEvent) => {
    if (keyCode === 32) {
      this.startCycle();
    }
  };
  private readonly handleResize = () => {
    ReactGA.event({
      category: 'Window',
      action: 'Resize',
    });
    if (this.mounted) {
      this.setState({ clockSize: getClockSize() });
    }
  };
  state: ClockClock24State = {
    timer: getTimeTimer(),
    clockSize: getClockSize(),
    clockPadding: CLOCK_PADDING,
    animationTime: ANIMATION_TIME,
    isRunning: false,
  };

  componentDidMount(): void {
    this.mounted = true;
    this.startNextCycle(1000);
    document.addEventListener('keydown', this.handleKeyDown, false);
    document.body.style.backgroundColor = this.props.clockSettings.backgroundColor;
    window.addEventListener('resize', this.handleResize);
  }

  componentDidUpdate(previousProps: ClockComponentProps): void {
    if (previousProps.clockSettings.backgroundColor !== this.props.clockSettings.backgroundColor) {
      document.body.style.backgroundColor = this.props.clockSettings.backgroundColor;
    }
  }

  componentWillUnmount(): void {
    this.mounted = false;
    this.cancelTimeout();
    document.removeEventListener('keydown', this.handleKeyDown, false);
    window.removeEventListener('resize', this.handleResize);
  }

  startNextCycle(time: number) {
    this.timeout = startimeout(time);
    this.timeout.promise.then(() => {
      if (this.mounted) {
        this.startCycle();
      }
    }, () => undefined);
  }

  animateTimer(timer: Timer): Promise<unknown> {
    if (!this.mounted) {
      return Promise.reject();
    }
    const animationTime = getMaxAnimationTime(timer);

    this.setState({ timer });
    this.timeout = startimeout(animationTime);

    return this.timeout.promise;
  }

  startCycle(): void {
    if (!this.mounted || this.state.isRunning) {
      return;
    }

    const { animationTime } = this.state;

    this.cancelTimeout();
    this.setState({ isRunning: true });

    const sequences = run(this.state.timer, { animationTime });
    const sequencesPromise = sequences.map((timer: Timer) => () =>
      this.animateTimer(timer),
    );

    runSequences(sequencesPromise)
      .then(() => {
        if (!this.mounted) {
          return;
        }
        const lastTimer = last(sequences);
        if (!lastTimer) {
          return;
        }

        this.setState({ timer: resetTimer(lastTimer) });
        this.nextTime();
      })
      .then(() => {
        if (this.mounted) {
          this.setState({ isRunning: false });
        }
      })
      .catch(() => undefined);
  }

  nextTime(): void {
    this.startNextCycle(getRemainingTime());
  }

  cancelTimeout(): void {
    if (this.timeout) {
      this.timeout.cancel();
    }
  }

  clockclock24 = {
    display: 'flex',
    padding: 'var(--clock-padding)',
  };

  render() {
    const { timer, clockSize } = this.state;
    const { clockSettings: { sizeFactor, topDistance } } = this.props;
    const scale = sizeFactor/100;
    const clockClockStyle: React.CSSProperties = {
      paddingTop: topDistance,
      display: 'flex',
      transform: `scale(${scale})`,
      justifyContent: 'center'
    };

    return (
      <div style={clockClockStyle}>
        <div style={{ ...this.clockclock24, backgroundColor: this.props.clockSettings.backgroundColor }}>
          {timer.map((number, index) => (
            <Number key={index} numberLines={number} options={{ clockSize }} settings={this.props.clockSettings}/>
          ))}
        </div>
      </div>
    );
  }
}
