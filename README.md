# AI-Driven End to End Test Automation

Automated tests for [Reverse Engineering AI Agent](https://github.com/anshitaBajpai/Reverse_Engineering_AIAgent),
a web app that reads a GitHub repository and answers questions about its code.

**Built with:** Playwright · JavaScript · Claude Code · GitHub Actions · LambdaTest HyperExecute · ALM Octane

## What it does

### 1. Tests the app on every change

End-to-end tests cover sign-in, accounts, adding repositories, asking the AI questions
and generating documents. The backend is faked, so the tests are fast (under a minute) and never flaky.

### 2. Writes new tests with AI

Every day, a GitHub Action checks whether the app's code changed. If it did, Claude Code writes
tests for the change and runs them:

- Tests pass → a **pull request** opens for review.
- Tests fail → an **issue** opens with the details.

Nothing is merged without a person approving it.

### 3. Checks the live app in one click

A test walks through the real deployed app: **sign in → add a repository → ask a question →
generate a document → remove the repository**. It runs on LambdaTest HyperExecute, saves a
screenshot of each step to a PDF, cleans up after itself and sends results to ALM Octane.

## Keeping the AI safe

- Claude can only write test files. It can't run commands or read secrets.
- The job that uses the AI token can't change the repo. The job that opens the pull request has no token.
- The AI's output is treated as untrusted text and never run as a command.

## Run it

You need Node.js 22+ and the app cloned next to this folder.

```bash
npm ci
npx playwright install chromium
npm test
```

| Command           | What it does                                                                     |
| ----------------- | -------------------------------------------------------------------------------- |
| `npm test`        | Run all tests                                                                    |
| `npm run test:ui` | Watch the tests run                                                              |
| `npm run pdf`     | Save screenshots as a PDF                                                        |
| `npm run auto`    | Let Claude write tests for app changes                                           |
| `npm run uat`     | Test the live app (needs `UAT_URL`, `UAT_USERNAME` and `UAT_PASSWORD` in `.env`) |

To test the live app on GitHub, go to **Actions → UAT tests → Run workflow**.
