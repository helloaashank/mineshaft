import { detectGpuRenderer, isWeakMobileGpu } from 'minecraft-renderer/src/graphicsBackend/gpuTier'

export interface PerformanceDeviceInfo {
  userAgent: string
  platform?: string
  maxTouchPoints?: number
  /** `navigator.deviceMemory` in GB (Chromium only, reports at most 8) */
  deviceMemory?: number
  /** unmasked WebGL renderer string, when the browser tells it */
  gpuRenderer?: string
}

export interface DevicePerformanceProfile {
  /** Android or iOS phone / tablet: gets the phone defaults (60 FPS cap, no screenshot buffer) */
  mobile: boolean
  /** slow phone GPU, hidden GPU name on a phone, or a phone with 4 GB RAM or less: gets the light effect defaults */
  weakGpu: boolean
}

const isAndroid = ({ userAgent }: PerformanceDeviceInfo) => /Android/i.test(userAgent)

const isIos = ({ userAgent, platform, maxTouchPoints = 0 }: PerformanceDeviceInfo) => {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true
  // iPadOS 13+ reports itself as a Mac
  return platform === 'MacIntel' && maxTouchPoints > 1
}

/**
 * Browsers that hide the GPU name return a generic string ("WebKit WebGL", "Mozilla", ...).
 * Any real GPU name (Mali, Adreno, Apple, Intel, ANGLE, ...) matches.
 */
const isGpuNameHidden = (renderer: string | undefined) => {
  if (!renderer) return true
  return !/mali|adreno|powervr|immortalis|apple|nvidia|geforce|radeon|intel|amd|swiftshader|llvmpipe|angle|videocore|opengl|metal|d3d/i.test(renderer)
}

export const getDevicePerformanceProfile = (device: PerformanceDeviceInfo): DevicePerformanceProfile => {
  const mobile = isAndroid(device) || isIos(device)
  const deviceMemory = device.deviceMemory ?? 0
  const lowMemory = mobile && deviceMemory > 0 && deviceMemory <= 4
  const knownWeak = isWeakMobileGpu(device.gpuRenderer)
  // Without a usable GPU name the renderer cannot pick its weak-GPU defaults, so phones fall back to them.
  const weakGpu = knownWeak || (mobile && (isGpuNameHidden(device.gpuRenderer) || lowMemory))
  return { mobile, weakGpu }
}

/**
 * Default values that differ by device. They are spread into the app defaults, so a player who changed a setting keeps it.
 * Every value is still a normal setting in the Settings screen.
 */
export const getDeviceDefaultOverrides = ({ mobile, weakGpu }: DevicePerformanceProfile) => ({
  /** phone GPUs: do not keep the last frame for F2 screenshots (a copy per frame); F2 needs a keyboard anyway */
  preserveDrawingBuffer: !mobile,
  /** 120 Hz phone screens: cap at 60 FPS so frame pacing stays even and the phone stays cool */
  ...(mobile ? { frameLimit: 60 as number | false } : {}),
  ...(weakGpu ? {
    /** sun shadows and colour grading are the most expensive effects per frame */
    sunShadows: 'off' as 'off' | 'normal' | 'soft',
    colorGrading: 'off' as 'off' | 'warm' | 'cinematic' | 'vivid',
    /** one mesher worker: less CPU and memory contention on a phone */
    rendererWorldPerformance: 'low-energy' as 'low-energy' | 'normal' | 'maximum',
    wavingGrass: false,
  } : {}),
})

export const currentPerformanceDeviceInfo = (): PerformanceDeviceInfo => ({
  userAgent: navigator.userAgent,
  platform: navigator.platform,
  maxTouchPoints: navigator.maxTouchPoints,
  deviceMemory: (navigator as { deviceMemory?: number }).deviceMemory,
  gpuRenderer: detectGpuRenderer()
})
