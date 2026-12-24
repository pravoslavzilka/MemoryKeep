import { useVideoPlayer, VideoView } from 'expo-video';
import { StyleSheet } from 'react-native';

export function VideoPlayer({ uri, width, height }: { uri: string; width: number; height: number }) {
  const player = useVideoPlayer({ uri }, (p) => {
    p.loop = false;
  });
  return (
    <VideoView
      player={player}
      style={[styles.video, { width, height }]}
      contentFit="contain"
      nativeControls
      allowsPictureInPicture={false}
    />
  );
}

const styles = StyleSheet.create({ video: { backgroundColor: '#000' } });
