# Claude tools

Small command line tools for working with [Claude Code](https://code.claude.com), in any project. They need zsh and Node 22.15 or later, and there's nothing to install.

Add this to `~/.zshrc`, after oh-my-zsh or whatever else sets up completion, with the path to your clone:

```
source <path to clone>/init.zsh
```

Anything in `bin/` is then a command, and anything in `zsh/` is loaded into the shell. A program in `bin/` called `git-something` also works as `git something`.

## Worktrees

For any repo where Claude Code keeps worktrees in `.claude/worktrees/<name>`, on branches called `worktree-<name>`. The names complete with Tab.

- `cdw <name>` goes to a worktree, and `cdw` alone goes back to the main checkout.
- `cwr <name>` (Claude worktree resume) opens the latest Claude session from a worktree, whether it's still running or not.
- `git land <name>`, from the main checkout, merges a worktree into the current branch, then removes it and its branch. If a Claude session is still open in it, it offers to stop that first. It changes nothing if there's uncommitted work.

Land a worktree before deleting its session, because deleting a session (a second Ctrl+X in `claude agents`) can take the worktree and its branch with it.

## Tests

`npm test` runs `git land` and `cwr` for real in throwaway repos, with a stand-in for the `claude` command.
