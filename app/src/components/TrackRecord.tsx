import { midSentence } from '../../../game/format';
import { QUARTER_METRIC, metricText, type QuarterForecast } from '../../../game/forecasts';
import { ROLE_INFO } from '../../../game/execs';

/** Each exec's forecast for the quarter against what happened: whom to trust. */
export function TrackRecord({ forecasts }: { forecasts: QuarterForecast[] }) {
  return (
    <section className="panel track" aria-label="Forecasts against what happened" data-testid="track-record">
      {forecasts.map((f) => (
        <div className="impact-row" key={f.role} data-testid="forecast-row">
          <span>
            <strong>{f.name}</strong>
            <div className="small muted">
              {ROLE_INFO[f.role].title}: {midSentence(QUARTER_METRIC[f.role].label)} {metricText(f.metric, f.lo)} to {metricText(f.metric, f.hi)}
            </div>
          </span>
          <strong className={`nowrap ${f.hit ? 'gain' : 'loss'}`}>
            {f.metric === 'charges' && f.actual < 0 ? `${metricText(f.metric, -f.actual)} gain,` : metricText(f.metric, f.actual)} {f.hit ? 'in range' : 'missed'}
          </strong>
        </div>
      ))}
    </section>
  );
}
