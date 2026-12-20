import { ScenarioChanges, ScenarioSnapshot } from './scenario.model';

export interface ScenarioRow {
  id: string;
  name: string;
  baseSource: 'saved-recipe' | 'builder';
  baseRecipeId: string | null;
  animalGroupId?: string;
  baseHash?: string | null;
  changes: ScenarioChanges;
  baseLines?: { feedId: string; kgAsFed: number }[];
  snapshot: ScenarioSnapshot;
  savedAt: Date | null;
  /** null until the server recompute compares snapshot vs current truth. */
  diverged: boolean | null;
}

export interface SaveScenarioInput {
  farmId: string;
  scenarioId: string;
  name: string;
  baseSource: 'saved-recipe' | 'builder';
  baseRecipeId?: string;
  baseLines?: { feedId: string; kgAsFed: number }[];
  animalGroupId?: string;
  changes: ScenarioChanges;
}

export interface SaveScenarioResult {
  scenarioId: string;
  snapshot: ScenarioSnapshot;
  serverTime: string;
}
