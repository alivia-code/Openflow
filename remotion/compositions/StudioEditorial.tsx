import { AbsoluteFill, Audio, interpolate, Sequence, staticFile, useCurrentFrame } from "remotion";
import type { StoryboardScene } from "../../src/shared/storyboard";

export type StudioSegment = {
  component: StoryboardScene["component"];
  props: StoryboardScene["props"];
  durationFrames: number;
  audio: string;
  cueFrame: number;
  cueDurationFrames: number;
  captions: { text: string; from: number; to: number }[];
};
export type StudioEditorialProps = { segments: StudioSegment[] };

function Segment({ segment, position }: { segment: StudioSegment; position: number }) {
  const frame = useCurrentFrame();
  const fade = interpolate(frame, [0, 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const duration = segment.cueDurationFrames;
  const motion = (delay: number) => interpolate(frame, [segment.cueFrame + delay, segment.cueFrame + delay + duration],
    [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const caption = segment.captions.find(item => frame >= item.from && frame < item.to);
  const chart = segment.component === "ChartScene";
  return <AbsoluteFill style={{ background: "#F2F1EB", color: "#1C1F1D", fontFamily: "Arial, sans-serif",
    display: "flex", justifyContent: "center", padding: "120px", overflow: "hidden" }}>
    <Audio src={staticFile(segment.audio)} />
    <div style={{ position: "absolute", inset: "105px 120px auto", display: "flex", justifyContent: "space-between", fontSize: 34, letterSpacing: 4 }}>
      <span>OPENFLOW</span><span style={{ color: "#46604b" }}>{String(position + 1).padStart(2, "0")}</span>
    </div>
    <div style={{ opacity: fade, transform: `translateY(${(1 - fade) * 55}px)`, overflowWrap: "anywhere" }}>
      <div style={{ height: 9, width: 110, marginBottom: 50, background: "#E6C5AE" }} />
      <h1 style={{ margin: 0, fontSize: segment.props.heading.length > 62 ? 94 : 116, lineHeight: .98, letterSpacing: -6 }}>{segment.props.heading}</h1>
      {chart && <div style={{ height: 390, display: "flex", alignItems: "end", justifyContent: "space-between", gap: 24, marginTop: 80 }}>
        {segment.props.values.map((value, index) => {
          const progress = motion(index * 4);
          return <div key={index} style={{ flex: 1, height: Math.max(8, 100 * value / Math.max(...segment.props.values)) + "%", position: "relative" }}>
            <div style={{ position: "absolute", inset: 0, transformOrigin: "bottom", transform: `scaleY(${progress})`,
              borderRadius: "10px 10px 0 0", background: index % 2 ? "#708A71" : "#A9BCA3" }} />
            <strong style={{ position: "absolute", inset: "-68px 0 auto", textAlign: "center", opacity: progress, fontSize: 37 }}>{value}</strong>
          </div>;
        })}
      </div>}
      {segment.props.onScreenText && <p style={{ fontSize: 58, margin: "58px 0 0", opacity: chart ? 1 : motion(0), color: "#40564a" }}>{segment.props.onScreenText}</p>}
    </div>
    {caption && <div style={{ position: "absolute", bottom: 130, left: 88, right: 88, textAlign: "center", padding: "20px 27px",
      background: "#1C1F1D", color: "#F2F1EB", borderRadius: 10, fontWeight: 600, fontSize: 52, lineHeight: 1.16, overflowWrap: "anywhere" }}>{caption.text}</div>}
  </AbsoluteFill>;
}

export function StudioEditorial({ segments }: StudioEditorialProps) {
  let start = 0;
  return <>{segments.map((segment, index) => {
    const from = start;
    start += segment.durationFrames;
    return <Sequence key={index} from={from} durationInFrames={segment.durationFrames}>
      <Segment segment={segment} position={index} />
    </Sequence>;
  })}</>;
}
