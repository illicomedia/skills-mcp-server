Feature: Hostile input and the file system
  As a developer, I want a prompt-injected agent unable to read or write outside my project,
  so that the server is never the way in.

  Scenario: SEC-01 A system folder is refused as a project
    When the client calls the tool "quick_check" with {"project_path": "/etc"}
    Then the answer is an error that says "system directory"

  Scenario: SEC-02 An install never writes through a symlink that leaves the project
    Given a project with the downloaded skill "qa-core"
    And ".agents" is a symlink to a folder outside the project
    When the client calls the tool "install_skill" for "qa-core" in the project, confirmed
    Then the answer is an error that says "Security restriction"
    And the outside folder is empty

  Scenario: SEC-03 Unknown parameters are refused
    Given an initialized session
    When the client calls the tool "get_version" with {"extra": true}
    Then the answer is the JSON-RPC error -32602

  Scenario: SEC-04 A traversal skill id never reads outside the catalog
    Given an empty project
    When the client calls the tool "get_skill_rules" for "../../etc/passwd" in the project
    Then the answer is an error that says "Unknown skill"
