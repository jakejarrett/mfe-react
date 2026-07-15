import type { ReactNode } from 'react';
import { type MountContext, type RemoteLifecycle } from '@mfe/platform-contracts';
export interface ReactRemoteOptions {
    readonly claim: {
        readonly instanceId: string;
        readonly zoneId: string;
        readonly priority?: number;
    };
    readonly css: string;
    readonly render: (context: MountContext) => ReactNode;
    readonly fallback?: ReactNode;
    readonly onError?: (error: unknown) => void;
}
export declare function createReactRemoteLifecycle(options: ReactRemoteOptions): RemoteLifecycle;
