# Puts bin/ on the PATH and loads everything in zsh/. Source it from ~/.zshrc, after completion has been set up.
typeset -U path # So that a shell inside a shell doesn't add it again.
path=(${0:A:h}/bin $path)
() { local file; for file in $@; do source $file; done } ${0:A:h}/zsh/*.zsh(N)
