# Claude tools

Small command line tools for working with [Claude Code](https://code.claude.com), in any project. They need zsh and Node 22.15 or later, and there's nothing to install.

Add this to `~/.zshrc`, after oh-my-zsh or whatever else sets up completion, with the path to your clone:

```
source <path to clone>/init.zsh
```

Anything in `bin/` is then a command, and anything in `zsh/` is loaded into the shell. A program in `bin/` called `git-something` also works as `git something`.

## Worktrees

For any repo where Claude Code keeps worktrees in `.claude/worktrees/<name>`, whatever their branches are called. The names complete with Tab.

- `cdw <name>` goes to a worktree, and `cdw` alone goes back to the main checkout.
- `cwr <name>` (Claude worktree resume) opens the latest Claude session from a worktree, whether it's still running or not.
- `git land <name>`, from the main checkout, merges a worktree into the current branch, then removes it and its branch. If the worktree's folder has gone, it looks for a branch called `worktree-<name>`, which is what Claude Code calls them. If a Claude session is still open in it, it offers to stop that first. It changes nothing if there's uncommitted work.

Land a worktree before deleting its session, because deleting a session (a second Ctrl+X in `claude agents`) can take the worktree and its branch with it.

## Plugin

This repo is also a Claude Code plugin, which adds `/resume-worktree <name>`: `cwr` from inside a session. The worktree's session takes over the terminal, and leaving it brings you back to the one you were in. The names complete with Tab, and with no name it lists the worktrees. It works in a terminal session, but not on Windows.

To install it, at Claude's prompt:

```
/plugin install resume-worktree --marketplace techanvil/claude-tools
```

For it to follow your clone instead, give the path to the clone in place of `techanvil/claude-tools`.

## Tests

`npm test` runs `git land`, its completion and `cwr` for real in throwaway repos, with a stand-in for the `claude` command. `claude plugin test .` runs the plugin's own tests.
