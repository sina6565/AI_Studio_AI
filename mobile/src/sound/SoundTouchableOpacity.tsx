import React from 'react';
import {
  TouchableOpacity as NativeTouchableOpacity,
  type TouchableOpacityProps,
} from 'react-native';
import { sound } from './sounds';

/** App-wide touch feedback. The sound engine throttles repeated taps per cue. */
export default function SoundTouchableOpacity({ onPress, ...props }: TouchableOpacityProps) {
  return (
    <NativeTouchableOpacity
      {...props}
      onPress={(event) => {
        sound.play('click');
        onPress?.(event);
      }}
    />
  );
}
