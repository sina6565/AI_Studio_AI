import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import SoundTouchableOpacity from '../sound/SoundTouchableOpacity';
import SoundPressable from '../sound/SoundPressable';
import { sound } from '../sound/sounds';

jest.mock('../sound/sounds', () => ({
  sound: { play: jest.fn() },
}));

describe('sound-aware mobile controls', () => {
  beforeEach(() => jest.clearAllMocks());

  it('plays the shared click cue and preserves the TouchableOpacity handler', () => {
    const onPress = jest.fn();
    render(
      <SoundTouchableOpacity onPress={onPress}>
        <Text>Tap me</Text>
      </SoundTouchableOpacity>,
    );
    fireEvent.press(screen.getByText('Tap me'));
    expect(sound.play).toHaveBeenCalledWith('click');
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('plays the shared click cue and preserves the Pressable handler', () => {
    const onPress = jest.fn();
    render(
      <SoundPressable onPress={onPress}>
        <Text>Press me</Text>
      </SoundPressable>,
    );
    fireEvent.press(screen.getByText('Press me'));
    expect(sound.play).toHaveBeenCalledWith('click');
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
