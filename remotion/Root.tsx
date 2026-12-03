import {Composition} from 'remotion';
import {EditorialChart, type EditorialChartProps} from './compositions/EditorialChart';
import {editorialDurationSeconds} from './timing';
import {StudioEditorial} from './compositions/StudioEditorial';

const fps = 30;

const demo: EditorialChartProps = {
  kicker: 'Money explained',
  title: 'How interest compounds',
  description: 'Start with $100 at 10% annual interest.',
  takeaway: 'Each year, you earn interest on a larger balance.',
  accent: '#006652',
  points: [
    {label: 'Start', value: 100, display: '$100.00'},
    {label: 'Year 1', value: 110, display: '$110.00'},
    {label: 'Year 2', value: 121, display: '$121.00'},
    {label: 'Year 3', value: 133.1, display: '$133.10'},
  ],
};

export function Root() {
  return (
    <>
      <Composition id="StudioEditorial" component={StudioEditorial} defaultProps={{segments: []}}
        width={1080} height={1920} fps={fps} durationInFrames={60 * fps}
        calculateMetadata={({ props }) => ({ durationInFrames: props.segments.reduce((sum, segment) => sum + segment.durationFrames, 0) || 60 * fps })} />
      <Composition
        id="EditorialTest"
        component={EditorialChart}
        defaultProps={demo}
        width={1080}
        height={1920}
        fps={fps}
        durationInFrames={editorialDurationSeconds * fps}
      />
      <Composition
        id="EditorialNarrated"
        component={EditorialChart}
        defaultProps={demo}
        width={1080}
        height={1920}
        fps={fps}
        durationInFrames={editorialDurationSeconds * fps}
        calculateMetadata={({props}) => ({
          durationInFrames: props.narration ? Math.ceil((props.narration.durationSeconds + 0.4) * fps) :
            editorialDurationSeconds * fps,
        })}
      />
    </>
  );
}
