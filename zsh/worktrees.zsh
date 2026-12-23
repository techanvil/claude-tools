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

# Completes `git land <name>`. Git's completion finds this by its name.
_git_land() {
  # By branch, because one can outlive its folder and still need landing.
  __gitcomp_nl "$(git for-each-ref --format='%(refname:lstrip=2)' 'refs/heads/worktree-*' | sed 's/^worktree-//')"
}
