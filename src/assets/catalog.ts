import assetsJson from './assets.json';
import { AnimationEntry, AssetEntry } from './AssetLoader';

export interface AssetCatalog {
  credits: string;
  packsFound: string[];
  missingSuggestedDownloads: Array<{
    item: string;
    reason: string;
    suggestion: string;
  }>;
  vehicles: AssetEntry[];
  buildings: {
    small: AssetEntry[];
    medium: AssetEntry[];
    skyscraper: AssetEntry[];
  };
  roads: AssetEntry[];
  props: {
    lamps: AssetEntry[];
    street: AssetEntry[];
    rooftop: AssetEntry[];
    containers: AssetEntry[];
  };
  trees: AssetEntry[];
  characters: {
    models: AssetEntry[];
    animations: AnimationEntry[];
    skins: string[];
  };
}

export const ASSETS = assetsJson as unknown as AssetCatalog;

export function findAsset(list: AssetEntry[], id: string): AssetEntry {
  const found = list.find((a) => a.id === id);
  if (!found) throw new Error(`Asset "${id}" not found in assets.json`);
  return found;
}
