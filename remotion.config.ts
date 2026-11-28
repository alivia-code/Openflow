import {Config} from '@remotion/cli/config';
import {editorialDurationSeconds} from './remotion/timing';

Config.setEntryPoint('remotion/index.ts');
Config.setCodec('h264');
Config.setPixelFormat('yuv420p');
Config.setColorSpace('bt709');
Config.setAudioCodec('aac');
Config.setEnforceAudioTrack(true);
Config.setConcurrency(2);

Config.overrideFfmpegCommand(({type, args}) => {
  const audioCodecIndex = args.indexOf('-c:a');
  if (type !== 'stitcher' || audioCodecIndex === -1) return args;

  // Pad and trim the silent AAC track to match the video after AAC priming.
  const outputArgs = [...args];
  outputArgs[audioCodecIndex + 1] = 'aac';
  outputArgs.splice(-1, 0, '-af', 'asetpts=PTS-STARTPTS,apad', '-t', String(editorialDurationSeconds));
  return outputArgs;
});
