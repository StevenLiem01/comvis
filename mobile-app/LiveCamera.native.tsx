import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Camera, useCameraDevice, useCameraPermission, useFrameOutput } from 'react-native-vision-camera';
import { scheduleOnRN } from 'react-native-worklets';
import { useSharedValue } from 'react-native-reanimated';
import type { LiveCameraFrame } from './liveCameraTypes';

type Props = {
  active: boolean;
  onCameraFrame: (frame: LiveCameraFrame) => void;
  onReady: () => void;
  onError: (message: string) => void;
};

export default function LiveCamera({ active, onCameraFrame, onReady, onError }: Props) {
  const device = useCameraDevice('back');
  const { hasPermission, requestPermission } = useCameraPermission();
  const lastFrameAt = useSharedValue(0);

  const frameOutput = useFrameOutput({
    targetResolution: { width: 640, height: 480 },
    pixelFormat: 'rgb',
    enablePhysicalBufferRotation: true,
    // enablePreviewSizedOutputBuffers: true,
    dropFramesWhileBusy: true,
    onFrame(frame) {
      'worklet';
      const now = Date.now();
      if (now - lastFrameAt.value < 700) {
        frame.dispose();
        return;
      }

      lastFrameAt.value = now;
      try {
        if (
          !frame.hasPixelBuffer
          || (frame.pixelFormat !== 'rgb-rgba-8-bit' && frame.pixelFormat !== 'rgb-bgra-8-bit')
        ) {
          scheduleOnRN(onError, `Format frame kamera tidak didukung: ${frame.pixelFormat}`);
          return;
        }

        const source = new Uint8Array(frame.getPixelBuffer());
        const copiedBuffer = new Uint8Array(source.length);
        copiedBuffer.set(source);
        if (frame.pixelFormat === 'rgb-rgba-8-bit') {
          for (let row = 0; row < frame.height; row += 1) {
            const rowOffset = row * frame.bytesPerRow;
            for (let column = 0; column < frame.width; column += 1) {
              const pixelOffset = rowOffset + column * 4;
              const red = copiedBuffer[pixelOffset];
              copiedBuffer[pixelOffset] = copiedBuffer[pixelOffset + 2];
              copiedBuffer[pixelOffset + 2] = red;
            }
          }
        }
        scheduleOnRN(onCameraFrame, {
          data: copiedBuffer.buffer,
          width: frame.width,
          height: frame.height,
          bytesPerRow: frame.bytesPerRow,
          pixelFormat: 'rgb-bgra-8-bit',
        });
      } catch (error) {
        scheduleOnRN(onError, error instanceof Error ? error.message : 'Gagal membaca frame kamera.');
      } finally {
        frame.dispose();
      }
    },
  });

  if (!hasPermission) {
    return (
      <View style={styles.permissionBox}>
        <Text style={styles.message}>Izinkan akses kamera untuk mendeteksi botol secara langsung.</Text>
        <TouchableOpacity style={styles.button} onPress={() => void requestPermission()}>
          <Text style={styles.buttonText}>Aktifkan Kamera</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!device) {
    return (
      <View style={styles.permissionBox}>
        <Text style={styles.message}>Kamera belakang tidak tersedia pada perangkat ini.</Text>
      </View>
    );
  }

  return (
    <Camera
      style={styles.camera}
      device={device}
      outputs={[frameOutput]}
      isActive={active}
      onPreviewStarted={onReady}
      onError={(error) => onError(error.message)}
      resizeMode="cover"
    />
  );
}

const styles = StyleSheet.create({
  camera: { flex: 1 },
  permissionBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: '#F1F5F9' },
  message: { color: '#475569', textAlign: 'center', fontSize: 14, marginBottom: 8 },
  button: { backgroundColor: '#0F172A', padding: 12, borderRadius: 10, alignItems: 'center', marginTop: 4 },
  buttonText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
