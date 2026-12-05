# Arnod

[![MIT license](https://img.shields.io/github/license/juliencorre/Arnod)](LICENSE)
[![Latest release](https://img.shields.io/github/v/release/juliencorre/Arnod?include_prereleases)](https://github.com/juliencorre/Arnod/releases)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen)](CONTRIBUTING.md)

**Test your APIs with no account, no cloud, and files that Git understands.**

Arnod is a free, open source desktop API testing application, meant as a replacement for SoapUI
and Bruno. Today it covers REST; SOAP, databases, messages and UI steps are planned, all inside a
single test.

> The application, its code comments and its documentation are written in **French**. Issues,
> pull requests and discussions in English are welcome.

| Light theme                                      | Dark theme                                           |
| ------------------------------------------------ | ---------------------------------------------------- |
| ![Arnod, light theme](docs/screenshot-linux.png) | ![Arnod, dark theme](docs/screenshot-linux-dark.png) |

## Why Arnod?

- **Your tests are open files.** A project is an [OpenCollection](https://spec.opencollection.com)
  1.0.0 collection, also readable by Bruno: no proprietary format, no account, nothing in the
  cloud. Secrets go to the system keychain, never into the project.
- **From contract to test.** An OpenAPI contract creates the requests of its operations and checks
  every response against it.
- **Tests, not just requests.** Chain steps as a list or a diagram (conditions, loops, scripts),
  with datasets, templates and before/after hooks.
- **One engine, in the app and on the command line**: `arnod run` replays your tests in CI with
  JUnit, Allure and HTML reports.
- **Team work through Git**, built in.
- **Light and safe**: Tauri app (installer under 15 MB), installs without administrator rights,
  TLS verification can never be turned off.

## Install

Download the Windows installer or the Linux AppImage from the
[latest release](https://github.com/juliencorre/Arnod/releases/latest). Details (in French) in the
[README](README.md#installation).

## Build from source

Requirements: Node.js 22.23.4+ and Rust stable 1.90+ (on Linux, the system packages listed in the
[README](README.md#prérequis)).

```sh
npm ci
npm run tauri dev     # run the app
npm run check         # everything the CI checks, before each commit
```

## Roadmap

- **Shipped**: projects and workspaces, OpenAPI contracts, REST requests and assertions, runs,
  Bruno import, search, command line, Git sync, diagram tests, scripts, datasets, templates, signed
  updates.
- **In progress**: MVP quality and alignment with the design mockups.
- **Planned**: SOAP (WSDL), mocks, database, message and UI steps, Postman import, code signing.

## Contributing

Code (Rust, Vue), tests, docs, translations and feedback are all welcome. Start with
[CONTRIBUTING.md](CONTRIBUTING.md) (French, English accepted) and the
[`good first issue`](https://github.com/juliencorre/Arnod/labels/good%20first%20issue) label. See
the [code of conduct](CODE_OF_CONDUCT.md) and report vulnerabilities as described in
[SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
