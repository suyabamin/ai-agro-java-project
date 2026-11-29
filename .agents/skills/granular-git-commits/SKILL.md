---
name: granular-git-commits
description: Enforces small, independently complete, one-file Git commits throughout all implementation, refactoring, bug-fixing, testing, documentation and configuration tasks.
---

# Granular Git Commits

This repository enforces a mandatory **one independently complete file per commit** workflow for all implementation, refactoring, bug-fixing, testing, documentation, and configuration tasks.

## 1. Initial Git Safety Audit

Before making any modifications:
1. Run `git status --short` and record all pre-existing modified and untracked files.
2. Check `git branch --show-current` and `git log -n 5 --oneline`.
3. Never modify, stage, delete, reset, or stash pre-existing user changes unless explicitly part of the approved task (and even then, inspect the existing diff and preserve unrelated edits).

## 2. Core Rules

1. **One file per commit by default**: Every independently complete file change must be committed immediately.
2. **Never accumulate batches**: Do not bundle unrelated files or multiple components/classes into a single commit.
3. **Separate concerns**:
   - Commit test files separately from implementation files.
   - Commit documentation separately.
   - Commit configuration files separately.
   - Commit each backend class (model, DTO, service, controller, repository) separately when independently complete.
   - Commit each frontend helper, service, component, or page separately when independently complete.
4. **Coherent group exception**: If two or more files genuinely cannot compile or function independently without breaking the build (e.g., a circular interface/implementation change), stage only the minimal coherent group and document why a one-file commit was unsafe.
5. **Natural commit messages**: Use short, informal, descriptive commit messages (e.g., `add r2 namespace validation`, `wire profile image upload endpoint`). Avoid robotic or overly verbose AI-sounding messages.
6. **Preserve Git author & history**:
   - Never invent or change Git author identity.
   - Never use `git reset`, `git rebase`, `git commit --amend`, or force-push.
   - Never rewrite existing Git history.
   - Never push unless explicitly authorized.
7. **Secret & user-change protection**:
   - Never use `git add .`, `git add -A`, or `git commit -a`.
   - Never commit `.env`, service-account JSONs, API keys, tokens, or credentials.
   - Never stage unrelated user-owned changes.
   - Never modify `MEMORY.md` unless explicitly instructed.

## 3. Mandatory Per-File Commit Workflow

For every independently completed file:
1. Run the relevant targeted validation/test (compile or unit test) to confirm the change is valid.
2. Inspect `git status --short`.
3. Inspect `git diff -- <exact-file>` (or check the new file content).
4. Stage only that exact file:
   ```bash
   git add -- <exact-file>
   ```
5. Verify staged files:
   ```bash
   git diff --cached --name-only
   git diff --cached --stat
   ```
   Confirm **only** the intended file is staged and no secrets or unrelated files are included.
6. Commit with a short descriptive message:
   ```bash
   git commit -m "<short descriptive message>"
   ```
7. Record the commit hash (`git rev-parse --short HEAD`) and verify `git status --short` is clean of the committed file.
8. Proceed to the next file.

## 4. Failure Handling

- If a test fails before commit, fix the issue in the working tree before committing.
- If a pre-existing user-modified file conflicts with a required change, inspect its diff carefully; if isolation is impossible, stop and report the blocker.
- Never silently skip failing tests or commit broken states to work around a failure.
