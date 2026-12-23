import React from 'react';
import { Pressable as NativePressable, type PressableProps } from 'react-native';
import { sound } from './sounds';

/** App-wide press feedback for the few gesture surfaces that use Pressable. */
export default function SoundPressable({ onPress, ...props }: PressableProps) {
  return (
    <NativePressable
      {...props}
      onPress={(event) => {
        sound.play('click');
        onPress?.(event);
      }}
    />
  );
}
