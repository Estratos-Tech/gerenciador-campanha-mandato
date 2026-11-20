{
  pkgs,
  lib,
  config,
  inputs,
  ...
}:

{
  packages = with pkgs; [
    git
    openssl
    actionlint
    podman
    docker-compose
  ];

  languages = {
    javascript = {
      enable = true;
      package = pkgs.nodejs_22;
      npm.enable = true;
      lsp.enable = true;
      corepack.enable = true;
    };
    typescript = {
      enable = true;
      lsp.enable = true;
    };
  };

}
