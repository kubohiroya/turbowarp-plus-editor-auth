export type GitConnectionMode = 'desktop' | 'cloudflare';
export {createGitAccountConnections} from './account-connections.js';
export type {DesktopGitAccounts, GitAccess, GitAccountRequest} from './account-connections.js';
export type {GitSignOutState, GitSignOutReceipt, SignOutStorage} from './signout.js';

export interface GitProxyConnection {
    readonly mode: GitConnectionMode;
    readonly proxyOrigin: string;
}

export interface GitAccount {
    readonly login: string;
    /** GitHub's durable user ID. Older single-account hosts may omit it; pair writes require it. */
    readonly id?: number;
}

export interface GitProxySession {
    readonly connection: GitProxyConnection;
    readonly account: GitAccount;
    readonly bearer: string;
    /** Present when the normal Git connection was explicitly bound to a repository ID. */
    readonly repositoryId?: number;
    /** Milliseconds since the Unix epoch. */
    readonly expiresAt: number;
}

export type GitAuthState =
    | {readonly status: 'disconnected' | 'connecting' | 'reauth-required'}
    | {readonly status: 'connected'; readonly account: GitAccount; readonly expiresAt: number};

export interface GitAuthProvider {
    readonly connection: GitProxyConnection;
    connect(signal?: AbortSignal): Promise<void>;
    getState(): Promise<GitAuthState>;
    getSession(): Promise<GitProxySession | null>;
    disconnect(): Promise<void>;
    getSignOutState?(): GitSignOutState;
}

import type {GitSignOutState} from './signout.js';

export {createCloudflareGitAuth, CloudflareGitAuthError} from './cloudflare.js';
export type {CloudflareGitAuthOptions} from './cloudflare.js';
export {createGitConnectionSettings} from './connection-settings.js';
export type {DesktopGitPreload, DesktopGitAuthMethod, DesktopGitAuthOptions} from './connection-settings.js';
export {createRepositoryCreationClient, RepositoryCreationError, repositoryCreationRules} from './repository-creation.js';
export {createCloudflareRepositoryCreationAuthorization} from './cloudflare-creation.js';
export type {CreatedRepository, CreationGrant, CreationOwner, CreationSession, RepositoryCreationClientOptions,
    RepositoryCreationDraft, RepositoryCreationErrorCode, RepositoryCreationInspection, RepositoryCreationIntent, RepositoryVisibility}
    from './repository-creation.js';
export {createRepositoryCreationHost} from './repository-creation-host.js';
export type {RepositoryCreationAttempt, RepositoryCreationCandidate, RepositoryCreationHostOptions}
    from './repository-creation-host.js';
