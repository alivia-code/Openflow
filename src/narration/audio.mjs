import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {dirname, join} from 'node:path';
import {subprocessEnv} from '../infrastructure/subprocess-env.mjs';

const require = createRequire(import.meta.url);
const cli = join(dirname(require.resolve('@remotion/cli/package.json')), 'remotion-cli.js');

function pcmFromWave(wave) {
  if (wave.toString('ascii', 0, 4) !== 'RIFF' || wave.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('FFmpeg returned invalid PCM audio.');
  }
  for (let offset = 12; offset + 8 <= wave.length;) {
    const size = wave.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (wave.toString('ascii', offset, offset + 4) === 'data') {
      const pcm = wave.subarray(start, start + size);
      if (pcm.length % 2 === 0) return pcm;
      break;
    }
    offset = start + size + (size % 2);
  }
  throw new Error('FFmpeg returned incomplete PCM audio.');
}

export function inspectAudio(path) {
  const env = subprocessEnv();
  const {streams, format} = JSON.parse(execFileSync(process.execPath, [cli, 'ffprobe',
    '-v', 'error', '-select_streams', 'a:0',
    '-show_entries', 'stream=codec_name,sample_rate,channels:format=duration', '-of', 'json', path],
  {encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env}));
  const stream = streams?.[0];
  const durationSeconds = Number(format?.duration);
  if (stream?.codec_name !== 'mp3' || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new Error('Expected a playable MP3 with a positive duration.');
  }

  const wave = execFileSync(process.execPath, [cli, 'ffmpeg', '-v', 'error', '-xerror',
    '-i', path, '-map', '0:a:0', '-c:a', 'pcm_s16le', '-f', 'wav', '-'],
  {windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 32 * 1024 * 1024, env});
  const pcm = pcmFromWave(wave);
  let peak = 0;
  let sumSquares = 0;
  let clippedSamples = 0;
  for (let offset = 0; offset < pcm.length; offset += 2) {
    const amplitude = Math.abs(pcm.readInt16LE(offset));
    peak = Math.max(peak, amplitude);
    sumSquares += amplitude ** 2;
    if (amplitude >= 32767) clippedSamples++;
  }
  if (peak === 0) throw new Error('Decoded narration is silent.');

  const dbfs = (amplitude) => Math.round(200 * Math.log10(amplitude / 32768)) / 10;
  return {
    durationSeconds,
    decodedDurationSeconds: pcm.length / (2 * Number(stream.sample_rate) * stream.channels),
    codec: stream.codec_name,
    sampleRate: Number(stream.sample_rate),
    channels: stream.channels,
    peakDbfs: dbfs(peak),
    rmsDbfs: dbfs(Math.sqrt(sumSquares / (pcm.length / 2))),
    clippedSamples,
  };
}
