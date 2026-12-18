---
title: Device
group: API
order: 12
---

Everything a world does on the GPU, it does through a WebGPU *device*: the handle that buffers and
shaders are made from. These three exports get one, and tell when there is none.

```ts
import { requestGPUDevice, WebGPUUnavailableError, World } from 'force-gpu'
import { WebGPURenderer } from 'three/webgpu'

try {
  const device = await requestGPUDevice()
  const world = new World({ device })
  const renderer = new WebGPURenderer({ device }) // the same device: drawing copies nothing
  // …
} catch (error) {
  if (error instanceof WebGPUUnavailableError) {
    showMessage('This page needs a browser with WebGPU.')
  } else throw error
}
```

## requestGPUDevice

```ts
requestGPUDevice(): Promise<GPUDevice>
```

Asks the browser for a GPU (an *adapter*) and a device on it, with the default limits and no
optional features. FORCE keeps each of its shaders within the 8 storage buffers a device has by
default ([decision 052](../decisions/052-room-to-spare-in-every-shader.md)), so it asks for no
higher limit.

Throws `WebGPUUnavailableError` when `navigator.gpu` is missing, because the browser has no WebGPU
or the page is not on HTTPS or localhost; or when the browser finds no GPU it can use.

## isWebGPUSupported

```ts
isWebGPUSupported(): boolean
```

Whether the browser has the WebGPU API at all: `navigator.gpu` exists. It does not ask for a GPU, so
`requestGPUDevice` can still fail where it says `true`.

## WebGPUUnavailableError

```ts
class WebGPUUnavailableError extends Error
```

The error of a page that cannot have a device. Its `name` is `'WebGPUUnavailableError'`, and its
message says why. `world.init` throws it too, for a world given no device.

## Sharing the device

A buffer belongs to the device that made it: give the world and the renderer the same device, and
the renderer draws from the world's buffers with no copy ([decision 010](../decisions/010-device-from-outside.md),
[decision 012](../decisions/012-renderers-read-the-gpu-buffer.md)). three.js takes it in
`new WebGPURenderer({ device })`, and never destroys a device it was given.

A world given no device requests its own in `init`: fine for a test, or a page that only
simulates. After `init`, `world.device` is that device, and a renderer made with it,
`new WebGPURenderer({ device: world.device })`, draws from the world's buffers all the same.

Who made a device destroys it. `world.destroy()` destroys the device FORCE requested itself, never
one it was given: that one is yours to destroy, after the world and the renderer are done with it.

A device can be lost, and what to do then is not settled yet: the simulation lives on the device,
and goes with it ([decision 010](../decisions/010-device-from-outside.md), still open).
