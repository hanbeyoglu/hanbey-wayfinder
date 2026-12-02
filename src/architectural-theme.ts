import type { MapWallType } from './types';
import type { FacilityThemeColors } from './facility-geometry';

/** Architectural renderer ölçü ve malzeme varsayılanları — sihirli sayılar dağılmasın. */
export interface ArchitecturalTheme {
  floorPlateThickness: number;
  floorPlateY: number;
  unitFloorThickness: number;
  unitFloorY: number;
  unitWallHeight: number;
  unitWallThickness: number;
  surfaceThickness: number;
  surfaceY: number;
  wallTopColor: string;
  wallSideColor: string;
  selectedWallTopColor: string;
  selectedWallSideColor: string;
  structuralWallHeight: number;
  partitionWallHeight: number;
  railingWallHeight: number;
  structuralWallColor: string;
  partitionWallColor: string;
  railingWallColor: string;
  /** Cam korkuluk — parapet / cam / küpeşte. */
  railingParapetHeight: number;
  railingGlassColor: string;
  railingGlassOpacity: number;
  railingHandrailColor: string;
  railingHandrailHeight: number;
  /** Void shaft alt tonu (delik kapatmayan derinlik yüzeyi). */
  voidShaftColor: string;
  /** Sentetik void backdrop — nötr alt-kat hissi. */
  voidBackdropColor: string;
  voidBackdropOpacity: number;
  /** Aktif floor plate üstüne göre backdrop düşüşü. */
  voidBackdropDepth: number;
  unitFloorRoughness: number;
  wallRoughness: number;
  plateRoughness: number;
  cameraFov: number;
  cameraDirection: readonly [number, number, number];
  labelBaseElevation: number;
  ambientIntensity: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  sunIntensity: number;
  sunPosition: readonly [number, number, number];
  toneMappingExposure: number;
  shadowMapSize: number;
  /** Tesis düşük poligon renkleri — serialize edilebilir. */
  facilities: FacilityThemeColors;
}

export const DEFAULT_FACILITY_THEME: FacilityThemeColors = {
  elevator: { doorColor: '#8e99a5', frameColor: '#c4c0b8' },
  stairs: { stepColor: '#d0cbc2', riserColor: '#aaa69f', railingColor: '#73787d', guardStyle:'open-railing' },
  escalator: { stepColor: '#8b939c', panelColor: '#d0d6da', accentColor: '#3a8fa8', handrailColor: '#5a6068' },
  serviceRoomColor: '#b5bac1',
  informationDeskColor: '#d2cdc2'
};

export const DEFAULT_ARCHITECTURAL_THEME: ArchitecturalTheme = {
  floorPlateThickness: 0.18,
  floorPlateY: -0.18,
  unitFloorThickness: 0.06,
  unitFloorY: 0.02,
  unitWallHeight: 1.0,
  unitWallThickness: 0.14,
  surfaceThickness: 0.03,
  surfaceY: 0.01,
  wallTopColor: '#f3efe8',
  wallSideColor: '#e0d9cf',
  selectedWallTopColor: '#f8d8cc',
  selectedWallSideColor: '#efb9a6',
  structuralWallHeight: 1.35,
  partitionWallHeight: 1.0,
  railingWallHeight: 0.42,
  structuralWallColor: '#d8d2c8',
  partitionWallColor: '#e8e2d8',
  railingWallColor: '#b8b3ab',
  railingParapetHeight: 0.1,
  railingGlassColor: '#d8e4ec',
  railingGlassOpacity: 0.28,
  railingHandrailColor: '#8a9096',
  railingHandrailHeight: 0.035,
  voidShaftColor: '#6e736f',
  voidBackdropColor: '#9a968e',
  voidBackdropOpacity: 0.92,
  voidBackdropDepth: 1.35,
  unitFloorRoughness: 0.88,
  wallRoughness: 0.92,
  plateRoughness: 0.96,
  cameraFov: 34,
  cameraDirection: [0.92, 0.48, 0.88],
  labelBaseElevation: 1.15,
  ambientIntensity: 0.42,
  hemiSkyColor: '#f5f2ea',
  hemiGroundColor: '#c9c4ba',
  hemiIntensity: 0.55,
  sunIntensity: 1.15,
  sunPosition: [28, 42, 18],
  toneMappingExposure: 1.05,
  shadowMapSize: 1024,
  facilities: DEFAULT_FACILITY_THEME
};

export function resolveArchitecturalTheme(partial: Partial<ArchitecturalTheme> = {}): ArchitecturalTheme {
  return {
    ...DEFAULT_ARCHITECTURAL_THEME,
    ...partial,
    facilities: {
      ...DEFAULT_FACILITY_THEME,
      ...partial.facilities,
      elevator: { ...DEFAULT_FACILITY_THEME.elevator, ...partial.facilities?.elevator },
      stairs: { ...DEFAULT_FACILITY_THEME.stairs, ...partial.facilities?.stairs },
      escalator: { ...DEFAULT_FACILITY_THEME.escalator, ...partial.facilities?.escalator }
    }
  };
}

export function wallDefaultsForType(type: MapWallType, theme: ArchitecturalTheme): { height: number; color: string } {
  if (type === 'railing') return { height: theme.railingWallHeight, color: theme.railingWallColor };
  if (type === 'partition') return { height: theme.partitionWallHeight, color: theme.partitionWallColor };
  if (type === 'structural') return { height: theme.structuralWallHeight, color: theme.structuralWallColor };
  return { height: theme.unitWallHeight, color: theme.wallSideColor };
}
