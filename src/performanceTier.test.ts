import { describe, expect, it } from 'vitest'
import { getDeviceDefaultOverrides, getDevicePerformanceProfile } from './performanceTier'

const ANDROID = 'Mozilla/5.0 (Linux; Android 16; moto g37 power 5G) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'

describe('getDevicePerformanceProfile', () => {
  it('marks a 4 GB Android phone as mobile and weak (light defaults)', () => {
    // Moto G37 Power 5G: Dimensity 6400, Mali-G57, 4 GB RAM
    expect(getDevicePerformanceProfile({ userAgent: ANDROID, deviceMemory: 4, gpuRenderer: 'ANGLE (ARM, Mali-G57 MC2, OpenGL ES 3.2)' })).toEqual({ mobile: true, weakGpu: true })
  })

  it('keeps a strong Android phone with 8 GB on the normal effect defaults', () => {
    expect(getDevicePerformanceProfile({ userAgent: ANDROID, deviceMemory: 8, gpuRenderer: 'ANGLE (Qualcomm, Adreno (TM) 740, OpenGL ES 3.2)' })).toEqual({ mobile: true, weakGpu: false })
  })

  it('treats a hidden GPU name on a phone as weak, because the renderer cannot detect it', () => {
    expect(getDevicePerformanceProfile({ userAgent: ANDROID, deviceMemory: 8, gpuRenderer: undefined })).toEqual({ mobile: true, weakGpu: true })
    expect(getDevicePerformanceProfile({ userAgent: ANDROID, gpuRenderer: 'WebKit WebGL' })).toEqual({ mobile: true, weakGpu: true })
  })

  it('treats a 4 GB Android phone as weak even when the GPU name looks strong', () => {
    expect(getDevicePerformanceProfile({ userAgent: ANDROID, deviceMemory: 4, gpuRenderer: 'ANGLE (Qualcomm, Adreno (TM) 640, OpenGL ES 3.2)' })).toEqual({ mobile: true, weakGpu: true })
  })

  it('treats an iPhone as mobile but keeps the Apple GPU defaults', () => {
    expect(getDevicePerformanceProfile({ userAgent: IPHONE, gpuRenderer: 'Apple GPU' })).toEqual({ mobile: true, weakGpu: false })
  })

  it('leaves desktops alone, even without a GPU name', () => {
    expect(getDevicePerformanceProfile({ userAgent: WINDOWS, gpuRenderer: undefined })).toEqual({ mobile: false, weakGpu: false })
    expect(getDevicePerformanceProfile({ userAgent: WINDOWS, deviceMemory: 4, gpuRenderer: 'ANGLE (Intel, Intel(R) UHD Graphics 770, Direct3D11)' })).toEqual({ mobile: false, weakGpu: false })
  })
})

describe('getDeviceDefaultOverrides', () => {
  it('turns on the light defaults for a weak phone and keeps every feature as a setting', () => {
    expect(getDeviceDefaultOverrides({ mobile: true, weakGpu: true })).toEqual({
      preserveDrawingBuffer: false,
      frameLimit: 60,
      sunShadows: 'off',
      colorGrading: 'off',
      rendererWorldPerformance: 'low-energy',
      wavingGrass: false,
    })
  })

  it('only caps the frame rate and drops the screenshot buffer on a strong phone', () => {
    expect(getDeviceDefaultOverrides({ mobile: true, weakGpu: false })).toEqual({
      preserveDrawingBuffer: false,
      frameLimit: 60,
    })
  })

  it('changes nothing on desktop', () => {
    expect(getDeviceDefaultOverrides({ mobile: false, weakGpu: false })).toEqual({ preserveDrawingBuffer: true })
  })
})
