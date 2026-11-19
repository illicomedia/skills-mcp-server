Feature: Installing a skill
  As a developer, I want my agent to install a skill only when I agree,
  so that my project changes only on purpose.

  Scenario: INS-01 Without confirmation, install is a preview that writes nothing
    Given a project with the downloaded skill "qa-core"
    When the client calls the tool "install_skill" for "qa-core" in the project
    Then the answer says "PREVIEW ONLY"
    And the project has no ".agents" folder

  Scenario: INS-02 With confirmation, a free skill is installed as downloaded
    Given a project with the downloaded skill "qa-core"
    When the client calls the tool "install_skill" for "qa-core" in the project, confirmed
    Then ".agents/skills/qa-core/SKILL.md" is the downloaded SKILL.md, byte for byte
    And ".agents/skills/qa-core/LICENSE" is the downloaded LICENSE, byte for byte

  Scenario: INS-03 The project's own LICENSE never becomes a skill's LICENSE (B8)
    Given a project with its own LICENSE "Example Project terms"
    And the downloaded skill "qa-core" without its LICENSE
    When the client calls the tool "install_skill" for "qa-core" in the project, confirmed
    Then ".agents/skills/qa-core/LICENSE" does not contain "Example Project terms"
    And ".agents/skills/qa-core/LICENSE" starts with "MIT License"

  Scenario: INS-04 A LICENSE under another tier's folder is not used (B9)
    Given a project with the downloaded skill "qa-core" without its LICENSE
    And a file "skills/pro/LICENSE" with "Commercial terms of the pro tier"
    When the client calls the tool "install_skill" for "qa-core" in the project, confirmed
    Then ".agents/skills/qa-core/LICENSE" does not contain "Commercial terms"

  Scenario: INS-05 A paid skill without a license is not installed
    Given a project with the downloaded skill "qa-security"
    When the client calls the tool "install_skill" for "qa-security" in the project, confirmed
    Then the answer says "Authentication required"
    And the project has no ".agents" folder
