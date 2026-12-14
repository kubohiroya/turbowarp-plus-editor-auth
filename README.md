# TurboWarp Plus Editor Auth

[日本語](README.ja.md)

TypeScript contracts for connecting TurboWarp Plus Editor to a Git proxy. A host implements `GitAuthProvider` and supplies the connection mode, trusted proxy origin and session lifecycle. `getState()` returns display data and `getSession()` supplies an ephemeral proxy Bearer credential and an expiration time in Unix milliseconds. A missing session is represented by `null`.

Desktop handles GitHub device authorization and the loopback proxy in its main process. Cloudflare uses a BFF for GitHub authorization and a Git-only proxy. Each host owns GitHub credentials and scopes its proxy sessions to the intended service, repository and operations. Keep the renderer's proxy credential in memory and pass it only to the selected proxy. Disconnect revokes the session on its issuer.

`createCloudflareGitAuth` binds a provider to two configured HTTPS origins, the selected GitHub repository and its requested read or write access. The host calls `connect()` after an explicit user action and supplies `openAuthorization` to open the validated GitHub URL. After GitHub redirects to the BFF, the host can poll `getState()` while the login is pending. The provider sends the login ticket to the BFF and exposes a separate short-lived proxy Bearer via `getSession()`. The host can retry `disconnect()` if revocation fails.

`createGitConnectionSettings` supplies the Git panel with display state and explicit connection actions. It accepts the Desktop `EditorPreload.localGit` bridge and the configured Cloudflare origins. Switching providers waits for the previous session to be revoked. The default repository authorization is read-only. An explicit push grant is tied to the selected repository and provider. A separate optional review grant, `connect(remote, write, review)`, lets the session submit pull request reviews through the proxy without push access; the view exposes `review`, and `getSession(remote, write, review)` returns `null` when a requested grant is missing. Cloudflare sends `review` in the `/start` body and Desktop passes it to `authorizeRepository`. After the proxy renames the repository (`POST /v1/github/<owner>/<repo>/name`), `renameRemote(from, to)` moves the connection to the new remote without a new login, because the proxy has already bound the session to the new name. It returns `false` when the connection was for another repository. `createGitAccountConnections` has the same `renameRemote`, which moves every account connection for `from`.

Desktop sign-in is not limited to the GitHub App device flow. `getDesktopAuthMethods(remote)` lists the methods the Desktop preload offers for a GitHub remote: `github-app`, `fine-grained-pat` and `git-credential-helper`. The last two are offered only when the preload implements `connectPersonalAccessToken` or `connectGitCredential`. Pass the choice as the fourth argument of `connect(remote, write, review, auth)`: `{method: 'github-app'}` (the default), `{method: 'fine-grained-pat', remember}` (a fine-grained personal access token; `remember` keeps it) or `{method: 'git-credential-helper', login}` (the credential from the user's Git credential helper for `login`). When the preload provides `restore()`, `canRestoreDesktop` is `true` and `restoreDesktop(remote, write, review)` reconnects with the connection saved earlier; it fails with `NO_SAVED_CONNECTION` when there is none. `createGitAccountConnections` forwards `restoreDesktop` and `getDesktopAuthMethods`, and uses the `primary` settings for the PAT and credential-helper methods and for restoring.

`createCloudflareGitAuth` also takes `repositoryId`, which binds the session to a GitHub repository ID (required for the first push to a repository that was just created; a session for another ID is rejected). `getSignOutState()` reports the result of the last disconnect: `session` is `pending` or `revoked`, and `github` is `unconfirmed`, `pending`, `token-revoked` or `authorization-revoked`. Errors are `CloudflareGitAuthError` with a `code` of `INVALID_CONFIGURATION`, `INVALID_RESPONSE`, `REQUEST_FAILED`, `FORBIDDEN`, `RATE_LIMITED` or `REVOCATION_PENDING` (the BFF accepted the disconnect but GitHub's revocation is still pending).

Run `npm ci` and `npm run build` with Node.js 26 to produce the Vite library entry and TypeScript declarations. [Contract and integration scope](https://github.com/kubohiroya/turbowarp-plus-editor/issues/315).

## Release

`.github/workflows/release.yml` publishes to npm. Push a `v<version>` tag that names the
`package.json` version on a `main` commit: the workflow runs the tests, packs the archive, attaches it
to the GitHub Release, publishes it to npm and points `latest` and `next` at it. It authenticates with
npm Trusted Publishing (OIDC), not a token, and publishes with provenance. The npm settings name this
workflow file, so rename both together.
