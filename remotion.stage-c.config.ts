import './remotion.config';
import {Config} from '@remotion/cli/config';

// Preserve the narration length instead of applying the Stage A ten-second silence trim.
Config.overrideFfmpegCommand(({args}) => args);
