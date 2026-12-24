import { useEffect } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { sound, type AmbientTrack } from './sounds';

/** Keep the focused mobile destination's score active and mark each entry. */
export default function useScreenAmbience(track: AmbientTrack): void {
  const focused = useIsFocused();

  useEffect(() => {
    if (!focused) return;
    sound.setAmbience(track);
    sound.play('transition');
  }, [focused, track]);
}
