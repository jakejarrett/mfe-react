import { z } from 'zod';
import type { BusPermissions } from '@mfe/platform-contracts';

const remoteSchema = z
  .object({
    id: z.string().min(1),
    federationName: z.string().min(1),
    manifestUrl: z.string().url(),
    version: z.string().min(1),
    enabled: z.boolean(),
    requiredPlatformApi: z.number().int().positive(),
    shadowDom: z.boolean(),
    permissions: z.object({
      publish: z.array(z.string()),
      subscribe: z.array(z.string()),
    }),
  })
  .strict();

const catalogSchema = z
  .object({
    platformApiVersion: z.string().min(1),
    remotes: z.array(remoteSchema),
  })
  .strict();

export interface RemoteCatalogEntry {
  readonly id: string;
  readonly federationName: string;
  readonly manifestUrl: string;
  readonly version: string;
  readonly enabled: boolean;
  readonly requiredPlatformApi: number;
  readonly shadowDom: boolean;
  readonly permissions: BusPermissions;
}

export interface EnvironmentCatalog {
  readonly platformApiVersion: string;
  readonly remotes: readonly RemoteCatalogEntry[];
}

export async function loadCatalog(signal?: AbortSignal): Promise<EnvironmentCatalog> {
  const response = await fetch('/remotes.json', { signal, cache: 'no-store' });
  if (!response.ok) throw new Error(`Catalog request failed with ${response.status}`);
  return catalogSchema.parse(await response.json());
}
