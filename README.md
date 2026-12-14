# TurboWarp Plus Editor Auth

English | [日本語](README.ja.md)

TypeScript contracts for connecting TurboWarp Plus Editor to a Git proxy. A host implements `GitAuthProvider` and supplies the connection mode, trusted proxy origin and session lifecycle. `getState()` returns display data and `getSession()` supplies an ephemeral proxy Bearer credential and an expiration time in Unix milliseconds. A missing session is represented by `null`.

Desktop handles GitHub device authorization and the loopback proxy in its main process. Cloudflare uses a BFF for GitHub authorization and a Git-only proxy. Each host owns GitHub credentials and scopes its proxy sessions to the intended service, repository and operations. Keep the renderer's proxy credential in memory and pass it only to the selected proxy. Disconnect revokes the session on its issuer.

`createCloudflareGitAuth` binds a provider to two configured HTTPS origins, the selected GitHub repository and its requested read or write access. The host calls `connect()` after an explicit user action and supplies `openAuthorization` to open the validated GitHub URL. After GitHub redirects to the BFF, the host can poll `getState()` while the login is pending. The provider sends the login ticket to the BFF and exposes a separate short-lived proxy Bearer via `getSession()`. The host can retry `disconnect()` if revocation fails.

`createGitConnectionSettings` supplies the Git panel with display state and explicit connection actions. It accepts the Desktop `EditorPreload.localGit` bridge and the configured Cloudflare origins. Switching providers waits for the previous session to be revoked. The default repository authorization is read-only. An explicit push grant is tied to the selected repository and provider. A separate optional review grant, `connect(remote, write, review)`, lets the session submit pull request reviews through the proxy without push access; the view exposes `review`, and `getSession(remote, write, review)` returns `null` when a requested grant is missing. Cloudflare sends `review` in the `/start` body and Desktop passes it to `authorizeRepository`. After the proxy renames the repository (`POST /v1/github/<owner>/<repo>/name`), `renameRemote(from, to)` moves the connection to the new remote without a new login, because the proxy has already bound the session to the new name. It returns `false` when the connection was for another repository. `createGitAccountConnections` has the same `renameRemote`, which moves every account connection for `from`.

Desktop sign-in is not limited to the GitHub App device flow. `getDesktopAuthMethods(remote)` lists the methods the Desktop preload offers for a GitHub remote: `github-app`, `fine-grained-pat` and `git-credential-helper`. The last two are offered only when the preload implements `connectPersonalAccessToken` or `connectGitCredential`. Pass the choice as the fourth argument of `connect(remote, write, review, auth)`: `{method: 'github-app'}` (the default), `{method: 'fine-grained-pat', remember}` (a fine-grained personal access token; `remember` keeps it) or `{method: 'git-credential-helper', login}` (the credential from the user's Git credential helper for `login`). When the preload provides `restore()`, `canRestoreDesktop` is `true` and `restoreDesktop(remote, write, review)` reconnects with the connection saved earlier; it fails with `NO_SAVED_CONNECTION` when there is none. `createGitAccountConnections` forwards `restoreDesktop` and `getDesktopAuthMethods`, and uses the `primary` settings for the PAT and credential-helper methods and for restoring.

`createCloudflareGitAuth` also takes `repositoryId`, which binds the session to a GitHub repository ID (required for the first push to a repository that was just created; a session for another ID is rejected). `getSignOutState()` reports the result of the last disconnect: `session` is `pending` or `revoked`, and `github` is `unconfirmed`, `pending`, `token-revoked` or `authorization-revoked`. Errors are `CloudflareGitAuthError` with a `code` of `INVALID_CONFIGURATION`, `INVALID_RESPONSE`, `REQUEST_FAILED`, `FORBIDDEN`, `RATE_LIMITED` or `REVOCATION_PENDING` (the BFF accepted the disconnect but GitHub's revocation is still pending).

Run `npm ci` and `npm run build` with Node.js 26 to produce the Vite library entry and TypeScript declarations. [Contract and integration scope](https://github.com/kubohiroya/turbowarp-plus-editor/issues/315).

## Multiple accounts for pair work

`createGitAccountConnections` builds an independent connection per account from Desktop's `DesktopGitAccounts` or from a configured Cloudflare authorization. Adding and disconnecting apply only to that connection. `bind(id)` pins the connection an operation uses, so a later selection in the UI cannot redirect a running operation to another account. The pair Cloudflare authorization asks GitHub for an account choice and leaves the behavior of existing single connections unchanged. Credentials are never passed to the timeline. [Editor #883](https://github.com/kubohiroya/turbowarp-plus-editor/issues/883)

## Contract for creating a new repository

`createRepositoryCreationClient` validates a creation-only `CreationGrant` received from the host's account authorization, fetches the creation targets and returns a `CreationSession`. The host keeps the OAuth token. `scope` is `repository-creation`, and the Bearer carries a `create.` prefix that distinguishes it from a normal Git session. The client sends the Bearer only to `/v1/github-create/` on the configured origin. The host also checks the scope, revocation, account, target and visibility permission every time.

The creation API matches the account and visibility, then creates an empty repository. After the result is confirmed, the client obtains a normal Git session limited to that repository ID for the initial commit push.

`createRepositoryCreationHost` records the operation ID, target, visibility, initial file digest and confirmed Topics before creating. If the response is interrupted it returns `unknown`. A repository whose creation time and emptiness could be verified is treated as a candidate: it is taken over only after the user confirms the repository ID and the host confirms the same ID again. Setting Topics checks the recorded operation ID against the repository ID. The created repository ID is kept even when setting Topics fails. Persistent storage, host authentication and the GitHub relay routes are connected in the host's own implementation phase. [Tracking issue for creation](https://github.com/kubohiroya/turbowarp-plus-editor/issues/525)

According to GitHub's public documentation, the permission for creating a repository is the dedicated **Repository creation (write)** or **Administration (write)**. A GitHub App gets access to repositories it created through the dedicated permission. The API that sets Topics requires Administration (write). Creation, the initial push and Topics are checked as separate permissions, and the support for each authentication method is confirmed in an approved verification environment. [GitHub App permissions](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/choosing-permissions-for-a-github-app) · [Create a repository for the authenticated user](https://docs.github.com/en/rest/repos/repos#create-a-repository-for-the-authenticated-user) · [Create an organization repository](https://docs.github.com/en/rest/repos/repos#create-an-organization-repository) · [Replace all repository topics](https://docs.github.com/en/rest/repos/repos#replace-all-repository-topics)

## Immutable user ID

`GitAccount.id` is GitHub's numeric user ID. The type leaves it optional for compatibility with older single connections, but connections that `createGitAccountConnections` issues for pair work require a positive safe integer ID. A matching login name alone never merges, promotes or reuses a connection. A rename under the same ID is treated as the same person, and a session being acquired that changes to a different ID is rejected. The sign-out display record also keeps the confirmed ID.

The Cloudflare BFF must check the ID from `GET /user` when OAuth completes and on refresh, and return it as the session's `account.id`. When an old BFF does not return the ID, pair authorization is put into a state that needs reconfirmation, and the sender is never guessed from the login name.

## Sign-out of pair connections

`createGitAccountConnections` exposes the stop result for each account as `signOut`. A stop request is applied without waiting for the serialized authentication commands, and it also makes a session being acquired and queued commands unusable. `subscribe` notifies display changes, and `disconnectAll` and `dispose` try to stop every connection even if some of them fail. Reconnecting after `dispose` is rejected.

When revocation fails, the connection stays stopped and can be retried. In the browser, only the connection identifier, public login name, time and confirmation state are stored, up to 100 entries, under `tw-plus-pair-signouts-v1`. `signOutStorage` replaces the storage. Because credentials are not persisted, an unconfirmed record left after a restart is never used to restore a connection or to run the revocation API automatically. `recorded` tells whether the result was saved on the device, and `retryable` tells whether a retry is possible on the current screen.

A `204` or `401` from a legacy BFF confirms only that the proxy session is no longer usable, and the GitHub-side revocation is `unconfirmed`. If a future compatible BFF returns `202`, it is kept as proxy stopped and GitHub revocation pending. Only a `204` with `X-GitHub-Revocation: token` or `authorization` marks the matching scope as confirmed. The BFF must expose this header to the browser and return only the scope it has confirmed. For the current Desktop and the legacy BFF, the user confirms the GitHub-side revocation on the official authorization page. Ending the browser's GitHub session is not treated as performed or confirmed automatically.

## Connecting the shared account screen

`createGitAccountConnections` accepts an existing `createGitConnectionSettings` as `primary`. The independent GitHub App slots and Desktop's existing PAT, Git credential helper and restore of a saved connection are handled in the same list and the same sign-out path. Starting a second `primary` connection at the same time is rejected, so a new operation cannot replace the old connection before it ends. New UI and Git operations share this pool.

## Release

`.github/workflows/release.yml` publishes to npm. Push a `v<version>` tag that names the
`package.json` version on a `main` commit: the workflow runs the tests, packs the archive, attaches it
to the GitHub Release, publishes it to npm and points `latest` and `next` at it. It authenticates with
npm Trusted Publishing (OIDC), not a token, and publishes with provenance. The npm settings name this
workflow file, so rename both together.
