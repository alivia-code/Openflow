import {AbsoluteFill, Easing, Html5Audio, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';

type Narration = {
  src: string;
  durationSeconds: number;
  captions: {text: string; startSeconds: number; endSeconds: number}[];
  cues: {headingSeconds: number; chartSeconds: number; barSeconds: number[]; takeawaySeconds: number};
};

export type EditorialChartProps = {
  kicker: string;
  title: string;
  description: string;
  takeaway: string;
  accent: string;
  /** Non-negative values, ordered as they should appear. */
  points: {label: string; value: number; display: string}[];
  narration?: Narration;
};

const ink = '#172820';
const secondary = '#486055';
const paper = '#f5f5ed';
const grid = '#d8e0d5';
const plotHeight = 420;

function reveal(progress: number, start: number, duration: number) {
  return interpolate(progress, [start, start + duration], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic),
  });
}

export function EditorialChart({
  kicker,
  title,
  description,
  takeaway,
  accent,
  points,
  narration,
}: EditorialChartProps) {
  const frame = useCurrentFrame();
  const {durationInFrames, fps} = useVideoConfig();
  const progress = frame / Math.max(1, durationInFrames - 1);
  const seconds = frame / fps;
  const cues = narration?.cues;
  const heading = cues ? reveal(seconds, cues.headingSeconds, 0.45) : reveal(progress, 0, 0.09);
  const chart = cues ? reveal(seconds, cues.chartSeconds, 0.3) : reveal(progress, 0.09, 0.1);
  const conclusion = cues ? reveal(seconds, cues.takeawaySeconds, 0.5) : reveal(progress, 0.66, 0.12);
  const scale = Math.max(1, ...points.map(({value}) => value)) * 1.15;
  const caption = narration?.captions.find(({startSeconds, endSeconds}) =>
    frame >= Math.ceil(startSeconds * fps) && frame < Math.ceil(endSeconds * fps));

  return (
    <AbsoluteFill
      style={{
        backgroundColor: paper,
        color: ink,
        fontFamily: 'Inter, sans-serif',
        padding: '156px 96px 0',
      }}
    >
      {narration && <Html5Audio src={staticFile(narration.src)} />}
      <header style={{opacity: heading, transform: `translateY(${28 * (1 - heading)}px)`}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 20, color: accent}}>
          <div style={{width: 56, height: 5, backgroundColor: accent}} />
          <div style={{fontSize: 26, fontWeight: 600, letterSpacing: 3, textTransform: 'uppercase'}}>
            {kicker}
          </div>
        </div>
        <h1 style={{
          margin: '42px 0 30px',
          maxWidth: 850,
          fontSize: 112,
          fontWeight: 800,
          letterSpacing: -7,
          lineHeight: 1.02,
        }}>
          {title}
        </h1>
        <div style={{fontSize: 38, lineHeight: 1.35, color: secondary}}>{description}</div>
      </header>

      <div style={{position: 'absolute', top: 800, left: 96, right: 96, opacity: chart}}>
        <div style={{position: 'relative', height: plotHeight}}>
          {[0, 0.25, 0.5, 0.75, 1].map((fraction) => (
            <div key={fraction} style={{
              position: 'absolute',
              bottom: fraction * plotHeight,
              width: '100%',
              height: fraction === 0 ? 2 : 1,
              backgroundColor: grid,
            }} />
          ))}
          <div style={{position: 'absolute', inset: 0, display: 'flex', gap: 20}}>
            {points.map(({label, value, display}, index) => {
              const start = 0.16 + (0.32 * index) / Math.max(1, points.length - 1);
              const barCue = cues?.barSeconds[index];
              const growth = barCue === undefined ? reveal(progress, start, 0.14) : reveal(seconds, barCue, 0.48);
              const labelOpacity = barCue === undefined ? reveal(progress, start + 0.06, 0.08) :
                reveal(seconds, barCue + 0.16, 0.22);
              const height = (value / scale) * plotHeight * growth;

              return (
                <div key={index} style={{position: 'relative', flex: 1, textAlign: 'center'}}>
                  <div style={{
                    position: 'absolute',
                    bottom: 0,
                    left: '18%',
                    width: '64%',
                    height,
                    borderRadius: '12px 12px 0 0',
                    backgroundColor: accent,
                    opacity: index === points.length - 1 ? 1 : 0.64,
                  }} />
                  <div style={{
                    position: 'absolute',
                    bottom: height + 16,
                    width: '100%',
                    fontSize: 31,
                    fontWeight: 800,
                    fontVariantNumeric: 'tabular-nums',
                    opacity: labelOpacity,
                  }}>
                    {display}
                  </div>
                  <div style={{
                    position: 'absolute',
                    top: '100%',
                    paddingTop: 20,
                    width: '100%',
                    fontSize: 27,
                    fontWeight: 600,
                    color: secondary,
                  }}>
                    {label}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div style={{
        position: 'absolute',
        top: 1410,
        left: 96,
        right: 96,
        borderLeft: `6px solid ${accent}`,
        paddingLeft: 30,
        fontSize: 46,
        fontWeight: 600,
        lineHeight: 1.25,
        opacity: conclusion,
        transform: `translateY(${20 * (1 - conclusion)}px)`,
      }}>
        {takeaway}
      </div>
      {caption && (
        <div style={{
          position: 'absolute',
          bottom: 148,
          left: 96,
          right: 96,
          padding: '24px 35px',
          backgroundColor: ink,
          color: paper,
          borderRadius: 20,
          textAlign: 'center',
          fontSize: 44,
          fontWeight: 600,
          lineHeight: 1.25,
        }}>
          {caption.text}
        </div>
      )}
    </AbsoluteFill>
  );
}
