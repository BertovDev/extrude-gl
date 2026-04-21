# extrude-gl

This project was scaffolded with `create-mediapipe-webgpu-app` using the `hand-tracking` template.

## Scripts

```bash
bun install
bun dev
bun run build
bun preview
```

## What is included

- Vite + React + TypeScript
- MediaPipe Tasks Vision setup
- Shared webcam `HTMLVideoElement` and `THREE.VideoTexture`
- WebGPU-ready React Three Fiber canvas
- Cleanup for camera tracks, textures, RAF loops, and landmarker instances
- Fallback UI when WebGPU is unavailable
