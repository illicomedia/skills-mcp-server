Feature: Pruning skills a project does not use
  As a developer, I want skills for stacks my project does not use moved aside,
  so that my agent is not given irrelevant rules.

  Scenario: PRU-01 The preview lists what would move, and moves nothing
    Given a Go project with the installed skills "qa-core, qa-go, qa-python"
    When the client calls the tool "prune_skills" in the project
    Then the answer proposes to archive "qa-python"
    And the skills "qa-core, qa-go, qa-python" are installed

  Scenario: PRU-02 Confirmed, unused skills move to the archive, kept ones stay
    Given a Go project with the installed skills "qa-core, qa-go, qa-python"
    When the client calls the tool "prune_skills" in the project, confirmed
    Then "qa-python" is in ".agents/.archive"
    And the skills "qa-core, qa-go" are installed
