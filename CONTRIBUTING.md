# Contributing

First off, thank you so much for taking the time to contribute. All contributions are more than welcome!

## How can I contribute?

If you have an awesome new feature that you want to implement or you found a bug that you would like to fix, here are some instructions to guide you through the process:

- **Create an issue** to explain and discuss the details
- **Fork the repo**
- **Clone the repo** and set it up (check out the [manual installation](https://github.com/[TODO update repo ULR]/node-express-boilerplate#manual-installation) section in README.md)
- **Implement** the necessary changes
- **Create tests** to keep the code coverage high
- **Send a pull request**

## Guidelines

### Git commit messages

- Limit the subject line to 72 characters
- Capitalize the first letter of the subject line
- Use the present tense ("Add feature" instead of "Added feature")
- Separate the subject from the body with a blank line
- Reference issues and pull requests in the body

### Coding style guide

We are using [Biome](https://biomejs.dev) for linting (`npm run lint`, fix with `npm run lint:fix`). Its rules, and plugins for the Prisma boundary and `return await` in `try`, live in `biome.json` and `biome/`.

Please make sure that the code you are pushing conforms to the style guides mentioned above.

### Packages and build

- `packages/core` and `packages/api` are used through their built `dist` folders, not their sources. Build in this order: core, then api, then `apps/api` (`npm run build:api` does it; the admin app needs core only).
- The packages are compiled with `tsc -b` (root `tsconfig.json` is the solution file; each package has a `tsconfig.build.json`). Relative imports in `packages/core/src`, `packages/api/src` and `apps/api/src` carry the `.js` extension, which Node's ES modules require, and type-only imports use `import type`; Biome checks both.
- How the parts fit together: `docs/architecture.md`.
