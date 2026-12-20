declare module 'virtual:game-assets' {
  export interface SheetCrop {
    size: number;
    left: number;
    top: number;
    width: number;
    height: number;
    columns: number;
    frames: number;
  }
  export interface PackedFile {
    path: string;
    offset: number;
    length: number;
    type: string;
    sheet?: SheetCrop;
  }
  export interface AssetPack {
    url: string;
    files: PackedFile[];
  }
  export const art: AssetPack;
  export const effects: AssetPack;
}
