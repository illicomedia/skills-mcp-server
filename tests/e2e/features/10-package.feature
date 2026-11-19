Feature: The published package
  As a user, I want a small, inert package,
  so that installing it runs nothing and carries nothing I do not need.

  Scenario: PKG-01 The package installs into an empty folder and its bin starts the server
    Given the packed package installed with npm into an empty folder
    Then the bin "fredo-qa-mcp-server" answers an MCP session

  Scenario: PKG-02 The published package.json has no scripts and no dev dependencies
    Given the packed package
    Then its package.json has no "scripts", "devDependencies" or "packageManager"
    And it has no dependencies

  Scenario: PKG-03 The package ships the build, the docs and the license, and nothing else
    Given the packed package
    Then its files are only "dist", "README.md", "CHANGELOG.md", "LICENSE" and "package.json"
