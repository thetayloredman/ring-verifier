{ pkgs, ... }:
{
  default = pkgs.mkShell {
    buildInputs = with pkgs; [
      nodejs
      pnpm

      nixfmt
      statix
    ];
  };
}
