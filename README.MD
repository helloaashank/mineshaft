# Mineshaft

Mineshaft is a 3D voxel sandbox and mining adventure in the browser. It is a single-player game packaged as one static web app.

For building the project yourself and contributing, see [CONTRIBUTING.md](./CONTRIBUTING.md). For the tech stack, see [TECH.md](./TECH.md).

### Build and run

```bash
pnpm i
pnpm build
pnpm preview
```

`pnpm build` writes a self-contained static site into `dist/` with relative asset paths (`./`). Serve the `dist/` folder with any static file server, for example `pnpm preview` (http-server on port 8080). The build needs no `server.js`, Node backend, proxy or Docker to play single-player or to host it on a portal or iframe.

### Portal build

`dist/` is ready to upload as a static ZIP to CrazyGames, Playgama and itch.io. The CrazyGames v3 and Playgama Bridge SDK scripts load from their CDNs; the app calls their loading, gameplay and ad hooks when they are present and continues to work when they are missing.

### Credits

Third-party credits and licenses are listed in [CREDITS.md](./CREDITS.md) and [THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md).
