import {
  exportDatabaseJSON,
  importDatabaseJSON,
  resetDemoData,
  seedDatabaseIfEmpty,
} from '../../db/seed';
import type { ISettingsRepo } from '../interfaces';

export class DexieSettingsRepo implements ISettingsRepo {
  async initializeWorkspace(): Promise<void> {
    return seedDatabaseIfEmpty();
  }

  async exportJSON(): Promise<string> {
    return exportDatabaseJSON();
  }

  async importJSON(rawJson: string): Promise<void> {
    return importDatabaseJSON(rawJson);
  }

  async resetDemoData(): Promise<void> {
    return resetDemoData();
  }
}
