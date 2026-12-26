import type { Scene, PerspectiveCamera, WebGLRenderer } from 'three'

export const HZ = 240
export const DT = 1 / HZ
export const TABLE = { width: 1.525, length: 2.74, height: 0.76, netHeight: 0.1525, ballRadius: 0.02 } as const
export type Side = 0 | 1
export interface Vec3 { x: number; y: number; z: number }
export interface Quat extends Vec3 { w: number }
export interface InputCommand {
  moveX: number; moveZ: number; aimX: number; aimZ: number
  power: number; spin: number; swing: boolean; serve: boolean
}
export interface BallState { position: Vec3; velocity: Vec3; spin: Vec3 }
export interface PlayerState { position: Vec3; paddle: Vec3; rotation: Quat }
export type Phase = 'ready' | 'rally' | 'point' | 'game' | 'match'
export interface Snapshot {
  tick: number; ball: BallState; players: [PlayerState, PlayerState]
  score: [number, number]; games: [number, number]; server: Side; phase: Phase
}
export interface StudioEvent {
  tick: number; kind: 'paddle' | 'table' | 'net' | 'floor' | 'serve' | 'point' | 'let' | 'game' | 'match'
  side: Side; position: Vec3; speed: number
}
export interface StudioContext {
  scene: Scene; camera: PerspectiveCamera; renderer: WebGLRenderer
  canvas: HTMLCanvasElement; root: HTMLElement
}
export interface StudioModule {
  input?(command: InputCommand, state: Snapshot): void
  event?(event: StudioEvent, state: Snapshot): void
  frame?(state: Snapshot, dt: number, alpha: number): void
  resize?(width: number, height: number, pixelRatio: number): void
  dispose?(): void
}
export type CreateModule = (ctx: StudioContext) => StudioModule
