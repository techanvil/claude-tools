# For getting about the repo's worktrees in zsh. See the README.

# cdw <name>: go to a worktree in .claude/worktrees/. cdw alone: back to the main checkout.
cdw() {
  local main
  main=$(git worktree list --porcelain | sed -n '1s/^worktree //p')
  [[ -n $main ]] && cd "$main${1:+/.claude/worktrees/$1}"
}

_worktree_names() {
  git worktree list --porcelain 2>/dev/null | sed -n 's|^worktree .*/\.claude/worktrees/||p'
}

_cdw() {
  (( CURRENT == 2 )) && compadd -- ${(f)"$(_worktree_names)"}
}
compdef _cdw cdw cwr

_landable() {
  {
    _worktree_names
    # Leaving out any that are checked out, as those go by their folder.
    git for-each-ref --format='%(if)%(worktreepath)%(then)%(else)%(refname:lstrip=2)%(end)' 'refs/heads/worktree-*' | sed -n 's/^worktree-//p'
  } | sort -u
}

# Completes `git land <name>`. Git's completion finds this by its name.
_git_land() {
  # By folder, whatever its branch is called, and by branch, because one can outlive its folder and still need landing.
  __gitcomp_nl "$(_landable)"
}
