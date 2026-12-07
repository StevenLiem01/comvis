export type LiveCameraFrame = {
  data: ArrayBuffer;
  width: number;
  height: number;
  bytesPerRow: number;
  pixelFormat: string;
};
