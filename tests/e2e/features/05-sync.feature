Feature: Syncing a project's skills
  As a developer, I want the skills that fit my stack proposed and installed in one step,
  so that setting up a project is quick.

  Scenario: SYN-01 The stack is detected and the skills are proposed, nothing written
    Given a TypeScript project with the downloaded skills "qa-core, dev-flow, qa-javascript-typescript"
    When the client calls the tool "sync_workspace_skills" in the project
    Then the answer proposes "qa-core, dev-flow, qa-javascript-typescript"
    And the project has no ".agents" folder

  Scenario: SYN-02 Confirmed, the proposed free skills are installed
    Given a TypeScript project with the downloaded skills "qa-core, dev-flow, qa-javascript-typescript"
    When the client calls the tool "sync_workspace_skills" in the project, confirmed
    Then the skills "qa-core, dev-flow, qa-javascript-typescript" are installed

  Scenario: SYN-03 A skill that cannot be installed is reported, the others still are
    Given a TypeScript project with the downloaded skills "dev-flow, qa-javascript-typescript"
    When the client calls the tool "sync_workspace_skills" in the project, confirmed
    Then the answer reports "qa-core" as not installed
    And the skills "dev-flow, qa-javascript-typescript" are installed
